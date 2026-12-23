import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Paintbrush,
  RefreshCw,
  SwitchCamera,
} from 'lucide-react'
import {
  classifyCubeFromRgbSamples,
  classifyLivePreviewCell,
  medianRgbFrames,
  sampleRobustCellRgb,
  type RGB,
} from '../cube/colorClassifier'
import {
  COLOR_INFO,
  DEFAULT_FACE_COLORS,
  FACE_OFFSET,
  type Color,
  type Face,
} from '../cube/types'
import {
  mapReticleCellsToVideoPixels,
  unmirrorFaceGrid,
  type BoxRect,
} from '../utils/cameraGeometry'

interface ScanStepSpec {
  face: Face
  centerColor: Color
  faceLabel: string
  topEdgeColor: Color
  topEdgeHint: string
  tiltPrompt: string
}

/**
 * Guided 6-face scan sequence designed so each move between faces is a single
 * clear physical turn, and the top-edge anchor prevents orientation mistakes.
 */
const SCAN_SEQUENCE: readonly ScanStepSpec[] = [
  {
    face: 'F',
    centerColor: 'G',
    faceLabel: 'Green Side (Front)',
    topEdgeColor: 'Y',
    topEdgeHint: 'YELLOW side on TOP',
    tiltPrompt: 'Hold your cube with the GREEN center facing the camera and the YELLOW center on TOP.',
  },
  {
    face: 'R',
    centerColor: 'O',
    faceLabel: 'Orange Side (Right)',
    topEdgeColor: 'Y',
    topEdgeHint: 'YELLOW side on TOP',
    tiltPrompt: 'Keep Yellow on TOP and spin the cube LEFT so the ORANGE center faces the camera.',
  },
  {
    face: 'B',
    centerColor: 'B',
    faceLabel: 'Blue Side (Back)',
    topEdgeColor: 'Y',
    topEdgeHint: 'YELLOW side on TOP',
    tiltPrompt: 'Keep Yellow on TOP and spin the cube LEFT again so the BLUE center faces the camera.',
  },
  {
    face: 'L',
    centerColor: 'R',
    faceLabel: 'Red Side (Left)',
    topEdgeColor: 'Y',
    topEdgeHint: 'YELLOW side on TOP',
    tiltPrompt: 'Keep Yellow on TOP and spin the cube LEFT once more so the RED center faces the camera.',
  },
  {
    face: 'U',
    centerColor: 'Y',
    faceLabel: 'Yellow Side (Top)',
    topEdgeColor: 'B',
    topEdgeHint: 'BLUE at TOP edge · GREEN at BOTTOM edge',
    tiltPrompt: 'Face GREEN toward the camera again — now TILT the TOP (YELLOW) toward the camera!',
  },
  {
    face: 'D',
    centerColor: 'W',
    faceLabel: 'White Side (Bottom)',
    topEdgeColor: 'G',
    topEdgeHint: 'GREEN at TOP edge · BLUE at BOTTOM edge',
    tiltPrompt: 'Tilt back to GREEN — now TILT the BOTTOM (WHITE) toward the camera!',
  },
]

type GridSizePreset = 'small' | 'medium' | 'large'
type FacingPref = 'environment' | 'user'

const GRID_SIZE_LABEL: Record<GridSizePreset, string> = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
}

interface CameraScannerProps {
  onComplete: (stickers: Color[], lowConfidenceIndices: number[]) => void
  onSwitchToManual: () => void
  onBack: () => void
}

const EMPTY_PREVIEW: (Color | null)[] = [null, null, null, null, null, null, null, null, null]

export const CameraScanner: React.FC<CameraScannerProps> = ({
  onComplete,
  onSwitchToManual,
  onBack,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const cellRefs = useRef<(HTMLDivElement | null)[]>([])
  const frameHistoryRef = useRef<RGB[][]>([])

  const [stepIdx, setStepIdx] = useState(0)
  const [capturedFaces, setCapturedFaces] = useState<Partial<Record<Face, RGB[]>>>({})
  const [livePreviewColors, setLivePreviewColors] = useState<(Color | null)[]>(EMPTY_PREVIEW)
  const [cameraState, setCameraState] = useState<'starting' | 'ready' | 'error'>('starting')
  const [cameraError, setCameraError] = useState<string>('')
  const [flashCapture, setFlashCapture] = useState(false)
  const [gridSize, setGridSize] = useState<GridSizePreset>('medium')
  const [facingPref, setFacingPref] = useState<FacingPref>('environment')
  const [actualMirrored, setActualMirrored] = useState(false)

  const currentSpec = SCAN_SEQUENCE[stepIdx]

  // Compute partial center prototypes from faces captured so far for live preview calibration
  const partialCenterProtos = useCallback((): Partial<Record<Color, RGB>> => {
    const out: Partial<Record<Color, RGB>> = {}
    for (const spec of SCAN_SEQUENCE) {
      const faceRgb = capturedFaces[spec.face]
      if (faceRgb && faceRgb[4]) {
        out[spec.centerColor] = faceRgb[4]
      }
    }
    return out
  }, [capturedFaces])

  // Clear rolling temporal buffer helper called directly from UI interactions
  const resetLivePreview = useCallback(() => {
    frameHistoryRef.current = []
    setLivePreviewColors(EMPTY_PREVIEW)
  }, [])

  const handleSelectStep = (idx: number) => {
    setStepIdx(idx)
    resetLivePreview()
  }

  const handleSelectGridSize = (sz: GridSizePreset) => {
    setGridSize(sz)
    resetLivePreview()
  }

  const handleFlipCamera = () => {
    setFacingPref((f) => (f === 'environment' ? 'user' : 'environment'))
    setCameraState('starting')
    setCameraError('')
    resetLivePreview()
  }

  // Start iPad camera cleanly (Rear default, Safari iPadOS playsInline + muted compatible)
  useEffect(() => {
    let cancelled = false
    let stream: MediaStream | null = null

    const startCamera = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraState('error')
        setCameraError(
          "Camera access isn't available in this browser. You can paint your cube colors by hand instead!",
        )
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingPref },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        const track = stream.getVideoTracks()[0]
        const settings = track?.getSettings?.()
        const isFront = settings?.facingMode === 'user' || (facingPref === 'user' && settings?.facingMode !== 'environment')
        setActualMirrored(isFront)

        const vid = videoRef.current
        if (vid) {
          vid.srcObject = stream
          await vid.play().catch(() => {})
        }
        setCameraState('ready')
      } catch (err) {
        if (cancelled) return
        const msg = err instanceof Error ? err.message : ''
        setCameraState('error')
        if (msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('notallowed')) {
          setCameraError(
            'Camera permission was turned off. Allow camera access in Safari settings, or paint your cube by hand!',
          )
        } else {
          setCameraError(
            'Could not open the camera on this device. Use "Paint My Cube" — it only takes 20 seconds!',
          )
        }
      }
    }

    startCamera()

    return () => {
      cancelled = true
      if (stream) {
        stream.getTracks().forEach((t) => t.stop())
      }
    }
  }, [facingPref])

  /**
   * Pixel-exact sampling of the 9 rendered `.reticle-cell` boxes directly from the
   * `<video>` feed, accounting for exact `object-fit: cover` crop & front-camera mirror!
   * Never samples pixels outside or next to the 3x3 grid.
   */
  const sampleCurrentFrame9 = useCallback((): RGB[] | null => {
    const vid = videoRef.current
    const cvs = canvasRef.current
    if (!vid || !cvs || vid.videoWidth < 60 || vid.videoHeight < 60) return null

    const vRectRaw = vid.getBoundingClientRect()
    const cellRects: BoxRect[] = []
    for (let i = 0; i < 9; i++) {
      const el = cellRefs.current[i]
      if (!el) return null
      const r = el.getBoundingClientRect()
      cellRects.push({ left: r.left, top: r.top, width: r.width, height: r.height })
    }

    const mapped = mapReticleCellsToVideoPixels({
      videoRect: {
        left: vRectRaw.left,
        top: vRectRaw.top,
        width: vRectRaw.width,
        height: vRectRaw.height,
      },
      cellRects,
      videoWidth: vid.videoWidth,
      videoHeight: vid.videoHeight,
      mirrored: actualMirrored,
      radiusFraction: 0.16,
    })
    if (!mapped) return null

    // Draw ONLY the reticle's native video crop at crisp resolution (capped at 360px)
    const maxDim = 360
    const drawScale = Math.min(1, maxDim / Math.max(mapped.cropW, mapped.cropH))
    const outW = Math.max(48, Math.round(mapped.cropW * drawScale))
    const outH = Math.max(48, Math.round(mapped.cropH * drawScale))

    if (cvs.width !== outW || cvs.height !== outH) {
      cvs.width = outW
      cvs.height = outH
    }
    const ctx = cvs.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null

    ctx.drawImage(
      vid,
      mapped.cropX,
      mapped.cropY,
      mapped.cropW,
      mapped.cropH,
      0,
      0,
      outW,
      outH,
    )
    const imgData = ctx.getImageData(0, 0, outW, outH)

    const sx = outW / mapped.cropW
    const sy = outH / mapped.cropH

    const samples: RGB[] = mapped.points.map((pt) => {
      const cx = (pt.vx - mapped.cropX) * sx
      const cy = (pt.vy - mapped.cropY) * sy
      const r = Math.max(3, Math.round(pt.radius * Math.min(sx, sy)))
      return sampleRobustCellRgb(imgData.data, outW, outH, cx, cy, r)
    })

    // Smooth over the last 3 frames to reject hand shake / auto-exposure jitter
    const hist = frameHistoryRef.current
    hist.push(samples)
    if (hist.length > 3) hist.shift()
    return medianRgbFrames(hist)
  }, [actualMirrored])

  // Live preview color chips at ~6 fps
  useEffect(() => {
    if (cameraState !== 'ready') return
    const timer = window.setInterval(() => {
      const rgb9 = sampleCurrentFrame9()
      if (!rgb9) return
      const protos = partialCenterProtos()
      const preview = rgb9.map((rgb) => classifyLivePreviewCell(rgb, protos).color)
      setLivePreviewColors(preview)
    }, 170)
    return () => window.clearInterval(timer)
  }, [cameraState, sampleCurrentFrame9, partialCenterProtos])

  const handleCaptureFace = () => {
    const rawRgb9 = sampleCurrentFrame9()
    if (!rawRgb9) return

    // If front camera preview was mirrored horizontally, un-mirror columns back to physical WCA order!
    const physicalRgb9 = actualMirrored ? unmirrorFaceGrid(rawRgb9) : rawRgb9

    setFlashCapture(true)
    window.setTimeout(() => setFlashCapture(false), 220)

    const updated: Partial<Record<Face, RGB[]>> = {
      ...capturedFaces,
      [currentSpec.face]: physicalRgb9,
    }
    setCapturedFaces(updated)

    // Check if all 6 faces have now been captured!
    const allDone = SCAN_SEQUENCE.every((s) => Boolean(updated[s.face]))
    if (allDone) {
      const samples54: RGB[] = new Array(54)
      for (const s of SCAN_SEQUENCE) {
        const offset = FACE_OFFSET[s.face]
        const arr = updated[s.face]!
        for (let i = 0; i < 9; i++) {
          samples54[offset + i] = arr[i]
        }
      }
      const classified = classifyCubeFromRgbSamples(samples54, DEFAULT_FACE_COLORS)
      onComplete(classified.stickers, classified.lowConfidenceIndices)
      return
    }

    // Advance to the next uncaptured face
    const nextUnfinished = SCAN_SEQUENCE.findIndex((s, i) => i > stepIdx && !updated[s.face])
    if (nextUnfinished !== -1) {
      setStepIdx(nextUnfinished)
      resetLivePreview()
    } else {
      const anyUnfinished = SCAN_SEQUENCE.findIndex((s) => !updated[s.face])
      if (anyUnfinished !== -1) {
        setStepIdx(anyUnfinished)
        resetLivePreview()
      }
    }
  }

  const capturedCount = Object.keys(capturedFaces).length
  const detectedCenter = livePreviewColors[4]
  const expectedCenterInfo = COLOR_INFO[currentSpec.centerColor]
  const physicalPreviewColors = actualMirrored ? unmirrorFaceGrid(livePreviewColors) : livePreviewColors

  // Helpful live alignment status pill below the camera
  const centerStatus: { kind: 'ready' | 'warn' | 'idle'; text: string } = (() => {
    if (detectedCenter === currentSpec.centerColor) {
      return {
        kind: 'ready',
        text: `${expectedCenterInfo.name} center lined up! Hold steady and tap Capture.`,
      }
    }
    if (detectedCenter !== null) {
      return {
        kind: 'warn',
        text: `Middle box sees ${COLOR_INFO[detectedCenter].name} — make sure the ${expectedCenterInfo.name.toUpperCase()} center is inside the gold square!`,
      }
    }
    return {
      kind: 'idle',
      text: `Fill the bright 3×3 square with the ${expectedCenterInfo.name} side so each ring sits on a sticker.`,
    }
  })()

  return (
    <div className="scanner-layout">
      <div className="scanner-topbar">
        <button type="button" className="btn btn-secondary btn-icon-label" onClick={onBack}>
          <ArrowLeft size={19} />
          <span>Back</span>
        </button>

        <div className="scan-progress-pills" role="tablist" aria-label="6 faces to scan">
          {SCAN_SEQUENCE.map((spec, idx) => {
            const done = Boolean(capturedFaces[spec.face])
            const active = idx === stepIdx
            const cInfo = COLOR_INFO[spec.centerColor]
            return (
              <button
                key={spec.face}
                type="button"
                className={`scan-face-pill ${active ? 'scan-face-pill-active' : ''} ${done ? 'scan-face-pill-done' : ''}`}
                onClick={() => handleSelectStep(idx)}
              >
                <span
                  className="scan-dot"
                  style={{ backgroundColor: cInfo.hex, borderColor: cInfo.darkHex }}
                />
                <span>{cInfo.name}</span>
                {done && <Check size={14} />}
              </button>
            )
          })}
        </div>

        <button type="button" className="btn btn-secondary btn-icon-label" onClick={onSwitchToManual}>
          <Paintbrush size={18} />
          <span>Paint Instead</span>
        </button>
      </div>

      <div className="split-pane">
        {/* Left/Top: Live Camera Feed with Pixel-Exact 3x3 Alignment Reticle */}
        <section className="pane-cube card-surface scanner-camera-card">
          <div className="scanner-top-anchor-badge">
            <span
              className="scan-dot"
              style={{
                backgroundColor: COLOR_INFO[currentSpec.topEdgeColor].hex,
                borderColor: COLOR_INFO[currentSpec.topEdgeColor].darkHex,
              }}
            />
            <strong>Keep {currentSpec.topEdgeHint}</strong>
          </div>

          <div className={`camera-frame ${flashCapture ? 'camera-frame-flash' : ''}`}>
            {cameraState === 'error' ? (
              <div className="camera-error-box">
                <AlertTriangle size={40} color="#EA580C" />
                <h3>Camera Unavailable</h3>
                <p>{cameraError}</p>
                <button type="button" className="btn btn-orange btn-icon-label" onClick={onSwitchToManual}>
                  <Paintbrush size={20} />
                  <span>Open Paint My Cube</span>
                </button>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  className={`camera-video ${actualMirrored ? 'camera-video-mirrored' : ''}`}
                  autoPlay
                  playsInline
                  muted
                />
                <canvas ref={canvasRef} className="sr-only-canvas" />

                {/* 3x3 Pixel-Exact Reticle Overlay with Dark Outside Mask & Hollow Center Rings */}
                <div
                  className={`camera-reticle camera-reticle-${gridSize}`}
                  aria-hidden="true"
                >
                  {livePreviewColors.map((col, idx) => {
                    const info = col ? COLOR_INFO[col] : null
                    return (
                      <div
                        key={idx}
                        ref={(el) => {
                          cellRefs.current[idx] = el
                        }}
                        className={`reticle-cell ${idx === 4 ? 'reticle-cell-center' : ''}`}
                      >
                        <span
                          className="reticle-chip"
                          style={
                            info
                              ? {
                                  backgroundColor: info.hex,
                                  color: info.textColor,
                                  borderColor: info.darkHex,
                                }
                              : undefined
                          }
                        >
                          {info ? info.code : '?'}
                        </span>
                        <span
                          className="reticle-target-ring"
                          style={
                            info
                              ? { borderColor: info.hex }
                              : undefined
                          }
                        />
                      </div>
                    )
                  })}
                </div>

                {cameraState === 'starting' && (
                  <div className="camera-loading-overlay">
                    <RefreshCw size={28} className="spin" />
                    <span>Opening iPad camera...</span>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Grid Size Matcher + Rear/Front Camera Switcher */}
          <div className="scanner-tools-row">
            <div className="grid-size-group" role="group" aria-label="Grid box size">
              <span className="grid-size-label">Box Size:</span>
              {(['small', 'medium', 'large'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  className={`grid-size-btn ${gridSize === sz ? 'grid-size-btn-active' : ''}`}
                  onClick={() => handleSelectGridSize(sz)}
                  aria-pressed={gridSize === sz}
                >
                  {GRID_SIZE_LABEL[sz]}
                </button>
              ))}
            </div>

            <button
              type="button"
              id="btn-flip-camera"
              className="grid-size-btn grid-flip-btn"
              onClick={handleFlipCamera}
              title="Switch between rear and front camera"
            >
              <SwitchCamera size={15} />
              <span>{facingPref === 'environment' ? 'Rear Cam' : 'Front Cam'}</span>
            </button>
          </div>

          {/* Live Center-Check Feedback Banner */}
          {cameraState === 'ready' && (
            <div
              className={`scanner-live-status scanner-status-${centerStatus.kind}`}
              role="status"
            >
              {centerStatus.kind === 'ready' ? (
                <CheckCircle2 size={17} />
              ) : centerStatus.kind === 'warn' ? (
                <AlertTriangle size={17} />
              ) : (
                <Camera size={17} />
              )}
              <span>{centerStatus.text}</span>
            </div>
          )}

          <div className="scanner-capture-bar">
            <button
              type="button"
              id="btn-capture-face"
              className="btn btn-green btn-capture-big btn-icon-label"
              onClick={handleCaptureFace}
              disabled={cameraState !== 'ready'}
            >
              <Camera size={24} />
              <span>
                {capturedFaces[currentSpec.face]
                  ? `Re-Scan ${expectedCenterInfo.name} Side`
                  : `Capture ${expectedCenterInfo.name} Side (${capturedCount}/6)`}
              </span>
            </button>
          </div>
        </section>

        {/* Right/Bottom: Orientation Guide + Live Detected 3x3 Preview */}
        <section className="pane-coach card-surface">
          <div className="scanner-guide-body">
            <span className="step-counter-pill">
              Face {stepIdx + 1} of 6 · {currentSpec.faceLabel}
            </span>
            <h1 className="lesson-heading">
              Show the{' '}
              <span
                className="inline-color-badge"
                style={{
                  backgroundColor: expectedCenterInfo.hex,
                  color: expectedCenterInfo.textColor,
                  borderColor: expectedCenterInfo.darkHex,
                }}
              >
                {expectedCenterInfo.name}
              </span>{' '}
              Center!
            </h1>

            <p className="scanner-prompt-text">{currentSpec.tiltPrompt}</p>

            {/* Side-by-Side: How to Hold vs. Live Detected 9 Colors */}
            <div className="orientation-card">
              <div className="orientation-top-label">
                ▲ TOP EDGE: <strong>{currentSpec.topEdgeHint}</strong>
              </div>
              <div className="scanner-preview-compare">
                <div className="scanner-mini-col">
                  <span className="scanner-mini-heading">Live Camera Sees</span>
                  <div className="orientation-mini-grid" aria-label="Live detected 3 by 3 colors">
                    {physicalPreviewColors.map((col, idx) => {
                      const c = idx === 4 ? (col ?? currentSpec.centerColor) : col
                      const info = c ? COLOR_INFO[c] : null
                      return (
                        <div
                          key={idx}
                          className={`orientation-mini-cell ${idx === 4 ? 'orientation-mini-center' : ''}`}
                          style={
                            info
                              ? {
                                  backgroundColor: info.hex,
                                  color: info.textColor,
                                  borderColor: info.darkHex,
                                }
                              : undefined
                          }
                        >
                          {info ? info.code : '?'}
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
              <p className="orientation-caption">
                Put each sticker right inside a hollow circle (tap <strong>Small / Medium / Large</strong> if the
                grid doesn&apos;t match your cube size!), then tap <strong>Capture</strong>!
              </p>
            </div>

            <div className="kid-tip-box">
              <Camera size={20} color="#0284C7" />
              <span>
                <strong>Smart Color Vision:</strong> Keep the cube inside the bright window — dark areas outside
                are ignored! After all 6 sides are scanned, Cube Buddy calibrates all 54 stickers using your
                cube&apos;s own 6 centers, and you can fix any sticker in 1 tap.
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
