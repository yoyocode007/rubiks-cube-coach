import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Camera, Check, Paintbrush, RefreshCw, AlertTriangle } from 'lucide-react'
import {
  classifyCubeFromRgbSamples,
  classifyPreviewSticker,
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

interface CameraScannerProps {
  onComplete: (stickers: Color[], lowConfidenceIndices: number[]) => void
  onSwitchToManual: () => void
  onBack: () => void
}

export const CameraScanner: React.FC<CameraScannerProps> = ({
  onComplete,
  onSwitchToManual,
  onBack,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const [stepIdx, setStepIdx] = useState(0)
  const [capturedFaces, setCapturedFaces] = useState<Partial<Record<Face, RGB[]>>>({})
  const [livePreviewColors, setLivePreviewColors] = useState<Color[]>([
    'G', 'G', 'G', 'G', 'G', 'G', 'G', 'G', 'G',
  ])
  const [cameraState, setCameraState] = useState<'starting' | 'ready' | 'error'>('starting')
  const [cameraError, setCameraError] = useState<string>('')
  const [flashCapture, setFlashCapture] = useState(false)

  const currentSpec = SCAN_SEQUENCE[stepIdx]

  // Compute partial center prototypes from faces captured so far for live preview dots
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

  // Start rear iPad camera cleanly (Safari iPadOS playsInline + muted compatible)
  useEffect(() => {
    let cancelled = false
    let stream: MediaStream | null = null

    const startCamera = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraState('error')
        setCameraError('Camera access isn\'t available in this browser. You can paint your cube colors by hand instead!')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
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
          setCameraError('Camera permission was turned off. Allow camera access in Safari settings, or paint your cube by hand!')
        } else {
          setCameraError('Could not open the camera on this device. Use "Paint My Cube" — it only takes 20 seconds!')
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
  }, [])

  // Extract 9 robust RGB samples from the centered 3x3 reticle region of the video frame
  const sampleCurrentFrame9 = useCallback((): RGB[] | null => {
    const vid = videoRef.current
    const cvs = canvasRef.current
    if (!vid || !cvs || vid.videoWidth < 60 || vid.videoHeight < 60) return null

    const targetW = 360
    const aspect = vid.videoHeight / vid.videoWidth
    const targetH = Math.max(120, Math.round(targetW * aspect))
    if (cvs.width !== targetW || cvs.height !== targetH) {
      cvs.width = targetW
      cvs.height = targetH
    }
    const ctx = cvs.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null

    ctx.drawImage(vid, 0, 0, targetW, targetH)
    const imgData = ctx.getImageData(0, 0, targetW, targetH)

    // Centered square reticle occupying 62% of the shorter video dimension
    const boxSize = Math.min(targetW, targetH) * 0.62
    const left = (targetW - boxSize) / 2
    const top = (targetH - boxSize) / 2
    const cellSize = boxSize / 3
    const sampleRadius = Math.max(4, Math.floor(cellSize * 0.22))

    const samples: RGB[] = []
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const cx = left + (c + 0.5) * cellSize
        const cy = top + (r + 0.5) * cellSize
        samples.push(sampleRobustCellRgb(imgData.data, targetW, targetH, cx, cy, sampleRadius))
      }
    }
    return samples
  }, [])

  // Live preview color dots at ~6 fps
  useEffect(() => {
    if (cameraState !== 'ready') return
    const timer = window.setInterval(() => {
      const rgb9 = sampleCurrentFrame9()
      if (!rgb9) return
      const protos = partialCenterProtos()
      const preview = rgb9.map((rgb, i) =>
        i === 4 ? currentSpec.centerColor : classifyPreviewSticker(rgb, protos),
      )
      setLivePreviewColors(preview)
    }, 170)
    return () => window.clearInterval(timer)
  }, [cameraState, sampleCurrentFrame9, partialCenterProtos, currentSpec.centerColor])

  const handleCaptureFace = () => {
    const rgb9 = sampleCurrentFrame9()
    if (!rgb9) return

    setFlashCapture(true)
    window.setTimeout(() => setFlashCapture(false), 220)

    const updated: Partial<Record<Face, RGB[]>> = {
      ...capturedFaces,
      [currentSpec.face]: rgb9,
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
    } else {
      const anyUnfinished = SCAN_SEQUENCE.findIndex((s) => !updated[s.face])
      if (anyUnfinished !== -1) setStepIdx(anyUnfinished)
    }
  }

  const capturedCount = Object.keys(capturedFaces).length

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
                onClick={() => setStepIdx(idx)}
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
        {/* Left/Top: Live Camera Feed with 3x3 Alignment Reticle */}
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
                  className="camera-video"
                  autoPlay
                  playsInline
                  muted
                />
                <canvas ref={canvasRef} className="sr-only-canvas" />

                {/* 3x3 Reticle Overlay */}
                <div className="camera-reticle" aria-hidden="true">
                  {livePreviewColors.map((col, idx) => (
                    <div
                      key={idx}
                      className={`reticle-cell ${idx === 4 ? 'reticle-cell-center' : ''}`}
                    >
                      <span
                        className="reticle-sample-dot"
                        style={{
                          backgroundColor: COLOR_INFO[col].hex,
                          borderColor: COLOR_INFO[col].darkHex,
                        }}
                      />
                    </div>
                  ))}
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
                  ? `Re-Scan ${COLOR_INFO[currentSpec.centerColor].name} Side`
                  : `Capture ${COLOR_INFO[currentSpec.centerColor].name} Side (${capturedCount}/6)`}
              </span>
            </button>
          </div>
        </section>

        {/* Right/Bottom: Orientation & Tilt Guide */}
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
                  backgroundColor: COLOR_INFO[currentSpec.centerColor].hex,
                  color: COLOR_INFO[currentSpec.centerColor].textColor,
                  borderColor: COLOR_INFO[currentSpec.centerColor].darkHex,
                }}
              >
                {COLOR_INFO[currentSpec.centerColor].name}
              </span>{' '}
              Center!
            </h1>

            <p className="scanner-prompt-text">{currentSpec.tiltPrompt}</p>

            {/* Clear 2D Orientation Reference Diagram */}
            <div className="orientation-card">
              <div className="orientation-top-label">
                ▲ TOP EDGE: <strong>{currentSpec.topEdgeHint}</strong>
              </div>
              <div className="orientation-mini-grid">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div
                    key={idx}
                    className={`orientation-mini-cell ${idx === 4 ? 'orientation-mini-center' : ''}`}
                    style={
                      idx === 4
                        ? {
                            backgroundColor: COLOR_INFO[currentSpec.centerColor].hex,
                            borderColor: COLOR_INFO[currentSpec.centerColor].darkHex,
                          }
                        : undefined
                    }
                  >
                    {idx === 4 ? currentSpec.centerColor : ''}
                  </div>
                ))}
              </div>
              <p className="orientation-caption">
                Line up all 9 stickers inside the 3×3 grid, hold steady for a moment, and tap{' '}
                <strong>Capture</strong>!
              </p>
            </div>

            <div className="kid-tip-box">
              <Camera size={20} color="#0284C7" />
              <span>
                <strong>Smart Color Vision:</strong> After all 6 sides are scanned, Cube Buddy uses your
                cube&apos;s own 6 center tiles to tell Red vs. Orange and White vs. Yellow apart in any room
                lighting — and you can fix any sticker in 1 tap!
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
