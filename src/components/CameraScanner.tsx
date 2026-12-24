import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  Paintbrush,
  RefreshCw,
  RotateCcw,
  Sparkles,
  SwitchCamera,
} from 'lucide-react'
import {
  classifyCubeFromRgbSamples,
  classifyLivePreviewCell,
  classifyPreviewSticker,
  medianRgbFrames,
  sampleRobustCellRgb,
  type PartialColorCalibration,
  type RGB,
} from '../cube/colorClassifier'
import {
  ALL_COLORS,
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

const SPEC_BY_FACE: Record<Face, ScanStepSpec> = SCAN_SEQUENCE.reduce(
  (acc, spec) => {
    acc[spec.face] = spec
    return acc
  },
  {} as Record<Face, ScanStepSpec>,
)

type GridSizePreset = 'small' | 'medium' | 'large'
type FacingPref = 'environment' | 'user'
type FaceOverrideMap = Partial<Record<Face, Partial<Record<number, Color>>>>

const GRID_SIZE_LABEL: Record<GridSizePreset, string> = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
}

/**
 * Neighboring color pairs that can temporarily look similar on bright fluorescent speedcubes
 * or warm indoor bulbs before both sides are scanned. Avoid crying "wrong side!" on these.
 */
const ADJACENT_COLOR_PAIRS = new Set(['R:O', 'O:R', 'Y:G', 'G:Y', 'W:Y', 'Y:W'])

function isAdjacentColorPair(a: Color, b: Color): boolean {
  return ADJACENT_COLOR_PAIRS.has(`${a}:${b}`)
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
  const snapshotCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const cellRefs = useRef<(HTMLDivElement | null)[]>([])
  const frameHistoryRef = useRef<RGB[][]>([])

  const [stepIdx, setStepIdx] = useState(0)
  const [capturedFaces, setCapturedFaces] = useState<Partial<Record<Face, RGB[]>>>({})
  const [capturedSnapshots, setCapturedSnapshots] = useState<Partial<Record<Face, string>>>({})
  const [manualOverrides, setManualOverrides] = useState<FaceOverrideMap>({})
  const [reviewingFace, setReviewingFace] = useState<Face | null>(null)
  const [selectedReviewCell, setSelectedReviewCell] = useState<number | null>(null)
  const [pendingBrushColor, setPendingBrushColor] = useState<Color | null>(null)
  const [overrideFeedback, setOverrideFeedback] = useState<string>('')

  const [livePreviewColors, setLivePreviewColors] = useState<(Color | null)[]>(EMPTY_PREVIEW)
  const [cameraState, setCameraState] = useState<'starting' | 'ready' | 'error'>('starting')
  const [cameraError, setCameraError] = useState<string>('')
  const [flashCapture, setFlashCapture] = useState(false)
  const [gridSize, setGridSize] = useState<GridSizePreset>('medium')
  const [facingPref, setFacingPref] = useState<FacingPref>('environment')
  const [actualMirrored, setActualMirrored] = useState(false)

  const activeSpec = reviewingFace ? SPEC_BY_FACE[reviewingFace] : SCAN_SEQUENCE[stepIdx]

  /**
   * Live calibration pool built from every captured face center PLUS every sticker
   * the user manually fixed! Overriding even 1 sticker teaches Cube Buddy that exact
   * shade immediately for this face AND all remaining faces.
   */
  const partialColorCalibration = useMemo<PartialColorCalibration>(() => {
    const out: Partial<Record<Color, RGB[]>> = {}
    const pushSample = (col: Color, rgb: RGB) => {
      if (!out[col]) out[col] = []
      out[col]!.push(rgb)
    }

    for (const spec of SCAN_SEQUENCE) {
      const faceRgb = capturedFaces[spec.face]
      if (!faceRgb) continue
      if (faceRgb[4]) {
        pushSample(spec.centerColor, faceRgb[4])
      }
      const faceOverrides = manualOverrides[spec.face]
      if (faceOverrides) {
        for (let i = 0; i < 9; i++) {
          if (i === 4) continue
          const ov = faceOverrides[i]
          if (ov && faceRgb[i]) {
            pushSample(ov, faceRgb[i])
          }
        }
      }
    }
    return out
  }, [capturedFaces, manualOverrides])

  // Clear rolling temporal buffer helper called directly from UI interactions
  const resetLivePreview = useCallback(() => {
    frameHistoryRef.current = []
    setLivePreviewColors(EMPTY_PREVIEW)
  }, [])

  const resumeLiveVideo = useCallback(() => {
    const vid = videoRef.current
    if (vid && vid.srcObject) {
      vid.play().catch(() => {})
    }
  }, [])

  const clearReviewSelection = () => {
    setSelectedReviewCell(null)
    setPendingBrushColor(null)
    setOverrideFeedback('')
  }

  const handleSelectStep = (idx: number) => {
    const targetSpec = SCAN_SEQUENCE[idx]
    setStepIdx(idx)
    clearReviewSelection()
    if (capturedFaces[targetSpec.face]) {
      setReviewingFace(targetSpec.face)
    } else {
      setReviewingFace(null)
      resetLivePreview()
      resumeLiveVideo()
    }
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

  // Start iPad/iPhone camera cleanly (Rear default, Safari iOS playsInline + muted compatible)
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
        const isFront =
          settings?.facingMode === 'user' ||
          (facingPref === 'user' && settings?.facingMode !== 'environment')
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
   * Optionally captures a crisp physical-orientation JPEG thumbnail of the full 3x3 face.
   */
  const sampleCurrentFrame = useCallback(
    (includeSnapshot = false): { rgb9: RGB[]; snapshotUrl: string | null } | null => {
      const vid = videoRef.current
      const cvs = canvasRef.current
      if (!vid || !cvs || vid.videoWidth < 60 || vid.videoHeight < 60) return null

      const vRectRaw = vid.getBoundingClientRect()
      const cellRects: BoxRect[] = []
      for (let i = 0; i < 9; i++) {
        const el = cellRefs.current[i]
        if (!el) return null
        const r = el.getBoundingClientRect()
        if (r.width < 10 || r.height < 10) return null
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
      const rgb9 = medianRgbFrames(hist)

      let snapshotUrl: string | null = null
      if (includeSnapshot) {
        const snapCvs = snapshotCanvasRef.current
        if (snapCvs) {
          const pts = mapped.points
          const pitchX = Math.max(12, Math.abs(pts[2].vx - pts[0].vx) / 2)
          const pitchY = Math.max(12, Math.abs(pts[6].vy - pts[0].vy) / 2)
          const faceMinX = Math.max(0, Math.floor(Math.min(pts[0].vx, pts[2].vx) - pitchX * 0.56))
          const faceMaxX = Math.min(
            vid.videoWidth,
            Math.ceil(Math.max(pts[0].vx, pts[2].vx) + pitchX * 0.56),
          )
          const faceMinY = Math.max(0, Math.floor(Math.min(pts[0].vy, pts[6].vy) - pitchY * 0.56))
          const faceMaxY = Math.min(
            vid.videoHeight,
            Math.ceil(Math.max(pts[0].vy, pts[6].vy) + pitchY * 0.56),
          )
          const sw = Math.max(24, faceMaxX - faceMinX)
          const sh = Math.max(24, faceMaxY - faceMinY)
          snapCvs.width = 216
          snapCvs.height = 216
          const sctx = snapCvs.getContext('2d')
          if (sctx) {
            // Raw video coordinates already match true physical WCA cube orientation!
            sctx.drawImage(vid, faceMinX, faceMinY, sw, sh, 0, 0, 216, 216)
            try {
              snapshotUrl = snapCvs.toDataURL('image/jpeg', 0.82)
            } catch {
              snapshotUrl = null
            }
          }
        }
      }

      return { rgb9, snapshotUrl }
    },
    [actualMirrored],
  )

  // Live preview color chips at ~6 fps (paused automatically while reviewing a captured face)
  useEffect(() => {
    if (cameraState !== 'ready' || reviewingFace !== null) return
    const timer = window.setInterval(() => {
      const sampled = sampleCurrentFrame(false)
      if (!sampled) return
      const preview = sampled.rgb9.map(
        (rgb) => classifyLivePreviewCell(rgb, partialColorCalibration).color,
      )
      setLivePreviewColors(preview)
    }, 170)
    return () => window.clearInterval(timer)
  }, [cameraState, reviewingFace, sampleCurrentFrame, partialColorCalibration])

  const finishAllFaces = (facesMap: Partial<Record<Face, RGB[]>>, overridesMap: FaceOverrideMap) => {
    const samples54: RGB[] = new Array(54)
    const flatOverrides: Partial<Record<number, Color>> = {}

    for (const s of SCAN_SEQUENCE) {
      const offset = FACE_OFFSET[s.face]
      const arr = facesMap[s.face]!
      const faceOv = overridesMap[s.face]
      for (let i = 0; i < 9; i++) {
        samples54[offset + i] = arr[i]
        if (i !== 4 && faceOv?.[i]) {
          flatOverrides[offset + i] = faceOv[i]
        }
      }
    }

    const classified = classifyCubeFromRgbSamples(samples54, DEFAULT_FACE_COLORS, {
      manualOverrides: flatOverrides,
    })
    onComplete(classified.stickers, classified.lowConfidenceIndices)
  }

  const handleCaptureFace = () => {
    const sampled = sampleCurrentFrame(true)
    if (!sampled) return

    const face = SCAN_SEQUENCE[stepIdx].face
    // If front camera preview was mirrored horizontally, un-mirror columns back to physical WCA order!
    const physicalRgb9 = actualMirrored ? unmirrorFaceGrid(sampled.rgb9) : sampled.rgb9

    setFlashCapture(true)
    window.setTimeout(() => setFlashCapture(false), 200)

    setCapturedFaces((prev) => ({ ...prev, [face]: physicalRgb9 }))
    if (sampled.snapshotUrl) {
      setCapturedSnapshots((prev) => ({ ...prev, [face]: sampled.snapshotUrl! }))
    }
    // Clear stale overrides for this face because we just took a fresh photo
    setManualOverrides((prev) => {
      if (!prev[face]) return prev
      const next = { ...prev }
      delete next[face]
      return next
    })
    clearReviewSelection()
    setReviewingFace(face)
  }

  const handleConfirmReviewFace = () => {
    const allDone = SCAN_SEQUENCE.every((s) => Boolean(capturedFaces[s.face]))
    if (allDone) {
      finishAllFaces(capturedFaces, manualOverrides)
      return
    }

    const curIdx = reviewingFace
      ? SCAN_SEQUENCE.findIndex((s) => s.face === reviewingFace)
      : stepIdx
    const nextAfter = SCAN_SEQUENCE.findIndex((s, i) => i > curIdx && !capturedFaces[s.face])
    const nextAny = SCAN_SEQUENCE.findIndex((s) => !capturedFaces[s.face])
    const nextIdx = nextAfter !== -1 ? nextAfter : nextAny

    setReviewingFace(null)
    clearReviewSelection()
    if (nextIdx !== -1) {
      setStepIdx(nextIdx)
    }
    resetLivePreview()
    resumeLiveVideo()
  }

  const handleRescanReviewFace = () => {
    if (reviewingFace) {
      const idx = SCAN_SEQUENCE.findIndex((s) => s.face === reviewingFace)
      if (idx !== -1) setStepIdx(idx)
    }
    setReviewingFace(null)
    clearReviewSelection()
    resetLivePreview()
    resumeLiveVideo()
  }

  const applyManualOverride = (face: Face, cellIdx: number, color: Color) => {
    if (cellIdx === 4) return
    setManualOverrides((prev) => ({
      ...prev,
      [face]: {
        ...(prev[face] ?? {}),
        [cellIdx]: color,
      },
    }))
    setOverrideFeedback(
      `Saved as ${COLOR_INFO[color].name}! Cube Buddy learned your ${COLOR_INFO[color].name} shade.`,
    )
  }

  const handleUndoCellOverride = (face: Face, cellIdx: number) => {
    setManualOverrides((prev) => {
      const faceOv = prev[face]
      if (!faceOv || !faceOv[cellIdx]) return prev
      const nextFace = { ...faceOv }
      delete nextFace[cellIdx]
      return { ...prev, [face]: nextFace }
    })
    setOverrideFeedback('Back to auto-detected color.')
  }

  const handleTapReviewTile = (cellIdx: number) => {
    if (!reviewingFace || cellIdx === 4) return

    // Brush-first flow: user tapped a color button first, then taps squares to paint them
    if (pendingBrushColor !== null && selectedReviewCell === null) {
      applyManualOverride(reviewingFace, cellIdx, pendingBrushColor)
      return
    }

    // Tile-first flow: tap a wrong square to select it (tap again to deselect)
    if (selectedReviewCell === cellIdx) {
      setSelectedReviewCell(null)
      setOverrideFeedback('')
    } else {
      setSelectedReviewCell(cellIdx)
      setPendingBrushColor(null)
      setOverrideFeedback('')
    }
  }

  const handleTapOverrideColor = (color: Color) => {
    if (!reviewingFace) return
    if (selectedReviewCell !== null) {
      applyManualOverride(reviewingFace, selectedReviewCell, color)
      setPendingBrushColor(null)
      return
    }
    // No square selected yet -> activate 1-tap paint brush mode!
    setPendingBrushColor((prev) => (prev === color ? null : color))
    setOverrideFeedback('')
  }

  const capturedCount = Object.keys(capturedFaces).length
  const allFacesCaptured = SCAN_SEQUENCE.every((s) => Boolean(capturedFaces[s.face]))
  const expectedCenterInfo = COLOR_INFO[activeSpec.centerColor]
  const detectedCenter = livePreviewColors[4]
  const physicalPreviewColors = actualMirrored
    ? unmirrorFaceGrid(livePreviewColors)
    : livePreviewColors

  // Compute the 9 displayed colors for the currently reviewed face (overrides locked + live calibrated!)
  const reviewedColors: Color[] = useMemo(() => {
    if (!reviewingFace) return []
    const rgb9 = capturedFaces[reviewingFace]
    if (!rgb9) return []
    const spec = SPEC_BY_FACE[reviewingFace]
    const faceOv = manualOverrides[reviewingFace]
    return rgb9.map((rgb, i) => {
      if (i === 4) return spec.centerColor
      if (faceOv?.[i]) return faceOv[i]!
      return classifyPreviewSticker(rgb, partialColorCalibration)
    })
  }, [reviewingFace, capturedFaces, manualOverrides, partialColorCalibration])

  const reviewFaceOverrides = reviewingFace ? manualOverrides[reviewingFace] ?? {} : {}
  const reviewOverrideCount = Object.keys(reviewFaceOverrides).length

  // Calm, smart live center-check status pill below the camera
  const centerStatus: { kind: 'ready' | 'warn' | 'idle'; text: string } = (() => {
    if (detectedCenter === activeSpec.centerColor) {
      return {
        kind: 'ready',
        text: `${expectedCenterInfo.name} center lined up! Hold steady and tap Capture.`,
      }
    }
    if (detectedCenter !== null && isAdjacentColorPair(activeSpec.centerColor, detectedCenter)) {
      return {
        kind: 'idle',
        text: `Hold the ${expectedCenterInfo.name.toUpperCase()} center in the gold square & tap Capture — you can fix any color right after!`,
      }
    }
    if (detectedCenter !== null) {
      return {
        kind: 'warn',
        text: `Middle box looks ${COLOR_INFO[detectedCenter].name} — double-check the ${expectedCenterInfo.name.toUpperCase()} center is in the gold square!`,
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

        <div className="scan-progress-pills" role="group" aria-label="6 faces to scan">
          {SCAN_SEQUENCE.map((spec, idx) => {
            const done = Boolean(capturedFaces[spec.face])
            const active = reviewingFace ? reviewingFace === spec.face : idx === stepIdx
            const cInfo = COLOR_INFO[spec.centerColor]
            const ovCount = Object.keys(manualOverrides[spec.face] ?? {}).length
            return (
              <button
                key={spec.face}
                type="button"
                className={`scan-face-pill ${active ? 'scan-face-pill-active' : ''} ${done ? 'scan-face-pill-done' : ''}`}
                onClick={() => handleSelectStep(idx)}
                title={done ? `Review or fix ${cInfo.name} side` : `Scan ${cInfo.name} side`}
              >
                <span
                  className="scan-dot"
                  style={{ backgroundColor: cInfo.hex, borderColor: cInfo.darkHex }}
                />
                <span>{cInfo.name}</span>
                {done && <Check size={14} />}
                {ovCount > 0 && <span className="scan-ov-dot" aria-label={`${ovCount} fixed`} />}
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
        {/* Left/Top: Live Camera Feed OR Per-Face Snapshot Review & 1-Tap Override */}
        <section className="pane-cube card-surface scanner-camera-card">
          <div className="scanner-top-anchor-badge">
            <span
              className="scan-dot"
              style={{
                backgroundColor: COLOR_INFO[activeSpec.topEdgeColor].hex,
                borderColor: COLOR_INFO[activeSpec.topEdgeColor].darkHex,
              }}
            />
            <strong>
              {reviewingFace
                ? `Check ${expectedCenterInfo.name} Side (${capturedCount}/6) · Top: ${activeSpec.topEdgeHint}`
                : `Keep ${activeSpec.topEdgeHint}`}
            </strong>
          </div>

          {/* Keep <video> mounted (just visually hidden while reviewing) so Safari never drops stream! */}
          <div className={reviewingFace ? 'scanner-live-stage-hidden' : 'scanner-live-stage'}>
            <div className={`camera-frame ${flashCapture ? 'camera-frame-flash' : ''}`}>
              {cameraState === 'error' ? (
                <div className="camera-error-box">
                  <AlertTriangle size={40} color="#EA580C" />
                  <h3>Camera Unavailable</h3>
                  <p>{cameraError}</p>
                  <button
                    type="button"
                    className="btn btn-orange btn-icon-label"
                    onClick={onSwitchToManual}
                  >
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
                  <canvas ref={snapshotCanvasRef} className="sr-only-canvas" />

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
                            style={info ? { borderColor: info.hex } : undefined}
                          />
                        </div>
                      )
                    })}
                  </div>

                  {cameraState === 'starting' && (
                    <div className="camera-loading-overlay">
                      <RefreshCw size={28} className="spin" />
                      <span>Opening camera...</span>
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
                  {capturedFaces[activeSpec.face]
                    ? `Re-Scan ${expectedCenterInfo.name} Side`
                    : `Capture ${expectedCenterInfo.name} Side (${capturedCount}/6)`}
                </span>
              </button>
            </div>
          </div>

          {/* Per-Face Frozen Snapshot + 1-Tap Sticker Color Override Panel */}
          {reviewingFace && (
            <div className="face-review-panel" aria-label={`Review ${expectedCenterInfo.name} side`}>
              <div className="face-review-header">
                <div className="face-review-title-wrap">
                  <Sparkles size={18} color="#0284C7" />
                  <strong>Do all 9 colors match your cube?</strong>
                </div>
                {reviewOverrideCount > 0 && (
                  <span className="face-review-fixed-pill">
                    {reviewOverrideCount} fixed &amp; locked
                  </span>
                )}
              </div>

              <div className="face-review-stage">
                {capturedSnapshots[reviewingFace] && (
                  <div className="face-review-photo-col">
                    <span className="face-review-sublabel">Your Photo</span>
                    <img
                      src={capturedSnapshots[reviewingFace]}
                      alt={`Captured ${expectedCenterInfo.name} face`}
                      className="face-review-photo"
                    />
                  </div>
                )}

                <div className="face-review-grid-col">
                  <span className="face-review-sublabel">Tap Any Wrong Square</span>
                  <div className="face-review-grid" role="group" aria-label="Detected 9 stickers">
                    {reviewedColors.map((col, idx) => {
                      const info = COLOR_INFO[col]
                      const isCenter = idx === 4
                      const isSelected = selectedReviewCell === idx
                      const isOverridden = Boolean(reviewFaceOverrides[idx])
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={isCenter}
                          className={`face-review-tile ${isCenter ? 'face-review-tile-center' : ''} ${isSelected ? 'face-review-tile-selected' : ''} ${isOverridden ? 'face-review-tile-locked' : ''}`}
                          style={{
                            backgroundColor: info.hex,
                            borderColor: isSelected ? '#0F172A' : info.darkHex,
                            color: info.textColor,
                          }}
                          onClick={() => handleTapReviewTile(idx)}
                          aria-pressed={isSelected}
                          aria-label={
                            isCenter
                              ? `Center square: ${info.name} (locked)`
                              : `Square ${idx + 1}: ${info.name}${isOverridden ? ' (fixed)' : ''}`
                          }
                        >
                          <span className="face-review-tile-code">{isCenter ? '●' : info.code}</span>
                          {isOverridden && (
                            <span className="face-review-lock-badge" aria-hidden="true">
                              ✓
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              {/* Dynamic Prompt + Optional Undo Override */}
              <div className="face-review-prompt-row">
                <span className="face-review-prompt" role="status">
                  {overrideFeedback ? (
                    overrideFeedback
                  ) : selectedReviewCell !== null ? (
                    <>
                      Pick the real color for <strong>square #{selectedReviewCell + 1}</strong>:
                    </>
                  ) : pendingBrushColor !== null ? (
                    <>
                      <strong>{COLOR_INFO[pendingBrushColor].name}</strong> ready — tap any square
                      above to paint it!
                    </>
                  ) : (
                    <>Tap any wrong square above, then tap its real color below:</>
                  )}
                </span>

                {selectedReviewCell !== null && reviewFaceOverrides[selectedReviewCell] && (
                  <button
                    type="button"
                    className="face-review-undo-btn"
                    onClick={() => handleUndoCellOverride(reviewingFace, selectedReviewCell)}
                  >
                    <RotateCcw size={13} />
                    <span>Auto</span>
                  </button>
                )}
              </div>

              {/* 6 Big 1-Tap Color Override Buttons (>= 48px touch targets) */}
              <div className="override-palette" role="group" aria-label="Override sticker color">
                {ALL_COLORS.map((c) => {
                  const info = COLOR_INFO[c]
                  const activeColor =
                    selectedReviewCell !== null
                      ? reviewedColors[selectedReviewCell] === c
                      : pendingBrushColor === c
                  return (
                    <button
                      key={c}
                      type="button"
                      className={`override-color-btn ${activeColor ? 'override-color-btn-active' : ''}`}
                      onClick={() => handleTapOverrideColor(c)}
                      aria-pressed={activeColor}
                    >
                      <span
                        className="override-color-dot"
                        style={{ backgroundColor: info.hex, borderColor: info.darkHex }}
                      />
                      <span>{info.name}</span>
                    </button>
                  )
                })}
              </div>

              <div className="face-review-actions">
                <button
                  type="button"
                  id="btn-rescan-face"
                  className="btn btn-secondary btn-icon-label"
                  onClick={handleRescanReviewFace}
                >
                  <RefreshCw size={18} />
                  <span>Re-Scan</span>
                </button>
                <button
                  type="button"
                  id="btn-confirm-face"
                  className="btn btn-green btn-icon-label face-review-confirm-btn"
                  onClick={handleConfirmReviewFace}
                >
                  <span>
                    {allFacesCaptured ? 'Finish & Check Full Cube' : 'Looks Good! Next Side'}
                  </span>
                  <ArrowRight size={20} />
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Right/Bottom: Orientation Guide + Live Detected 3x3 Preview */}
        <section className="pane-coach card-surface">
          <div className="scanner-guide-body">
            <span className="step-counter-pill">
              Face {SCAN_SEQUENCE.findIndex((s) => s.face === activeSpec.face) + 1} of 6 ·{' '}
              {activeSpec.faceLabel}
            </span>
            <h1 className="lesson-heading">
              {reviewingFace ? 'Check the ' : 'Show the '}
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
              {reviewingFace ? 'Side!' : 'Center!'}
            </h1>

            <p className="scanner-prompt-text">
              {reviewingFace
                ? 'Compare your photo with the 9 squares. If a shiny sticker looks wrong (like Red/Orange or Yellow/Green), tap that square and pick its true color — Cube Buddy will lock it and learn your cube!'
                : activeSpec.tiltPrompt}
            </p>

            {/* Side-by-Side: How to Hold vs. Live Detected 9 Colors */}
            {!reviewingFace && (
              <div className="orientation-card">
                <div className="orientation-top-label">
                  ▲ TOP EDGE: <strong>{activeSpec.topEdgeHint}</strong>
                </div>
                <div className="scanner-preview-compare">
                  <div className="scanner-mini-col">
                    <span className="scanner-mini-heading">Live Camera Sees</span>
                    <div className="orientation-mini-grid" aria-label="Live detected 3 by 3 colors">
                      {physicalPreviewColors.map((col, idx) => {
                        const c = idx === 4 ? (col ?? activeSpec.centerColor) : col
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
                  Put each sticker inside a hollow ring (tap <strong>Small / Medium / Large</strong>{' '}
                  to match your cube), then tap <strong>Capture</strong>!
                </p>
              </div>
            )}

            <div className="kid-tip-box">
              <Camera size={20} color="#0284C7" />
              <span>
                <strong>Smart Speedcube Vision:</strong> Works with both classic cubes and bright
                neon speedcubes! Fixing any square right after Capture locks your choice and teaches
                Cube Buddy your cube&apos;s exact colors for the rest of the scan.
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

