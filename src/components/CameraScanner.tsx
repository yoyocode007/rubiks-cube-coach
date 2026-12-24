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
  Zap,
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
  AUTO_CAPTURE_COOLDOWN_MS,
  createAutoCaptureState,
  evaluateAutoCaptureFrame,
  playCaptureChime,
  unlockCaptureAudio,
  type AutoCaptureState,
  type AutoCaptureStatus,
} from '../utils/autoCapture'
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
 * Guided 6-face scan sequence:
 *   1. Starts with WHITE so Cube Buddy calibrates your iPad's exact room lighting & white point
 *      right on Face 1 before scanning any colored sides!
 *   2. Every transition between faces is one simple physical tilt or spin.
 */
const SCAN_SEQUENCE: readonly ScanStepSpec[] = [
  {
    face: 'D',
    centerColor: 'W',
    faceLabel: 'White Side (Calibrates Lighting!)',
    topEdgeColor: 'G',
    topEdgeHint: 'GREEN at TOP edge · BLUE at BOTTOM edge',
    tiltPrompt:
      'Start with WHITE! Hold the WHITE center facing the camera with GREEN on TOP so Cube Buddy learns your room lighting first.',
  },
  {
    face: 'F',
    centerColor: 'G',
    faceLabel: 'Green Side (Front)',
    topEdgeColor: 'Y',
    topEdgeHint: 'YELLOW side on TOP',
    tiltPrompt:
      'Tilt the TOP (GREEN) toward the camera so the GREEN center faces you and the YELLOW center is on TOP.',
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
    tiltPrompt:
      'Keep Yellow on TOP and spin the cube LEFT again so the BLUE center faces the camera.',
  },
  {
    face: 'L',
    centerColor: 'R',
    faceLabel: 'Red Side (Left)',
    topEdgeColor: 'Y',
    topEdgeHint: 'YELLOW side on TOP',
    tiltPrompt:
      'Keep Yellow on TOP and spin the cube LEFT once more so the RED center faces the camera.',
  },
  {
    face: 'U',
    centerColor: 'Y',
    faceLabel: 'Yellow Side (Top)',
    topEdgeColor: 'B',
    topEdgeHint: 'BLUE at TOP edge · GREEN at BOTTOM edge',
    tiltPrompt:
      'Face GREEN toward the camera again — now TILT the TOP (YELLOW) down toward the camera!',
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
const EMPTY_PREVIEW_RGB: (RGB | null)[] = [null, null, null, null, null, null, null, null, null]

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
  const autoCaptureRef = useRef<AutoCaptureState>(createAutoCaptureState())
  const autoCooldownUntilRef = useRef<number>(0)
  const lastTickMsRef = useRef<number>(0)
  const flashTimerRef = useRef<number | null>(null)

  const [stepIdx, setStepIdx] = useState(0)
  const [capturedFaces, setCapturedFaces] = useState<Partial<Record<Face, RGB[]>>>({})
  const [capturedSnapshots, setCapturedSnapshots] = useState<Partial<Record<Face, string>>>({})
  const [manualOverrides, setManualOverrides] = useState<FaceOverrideMap>({})
  const [reviewingFace, setReviewingFace] = useState<Face | null>(null)
  const [selectedReviewCell, setSelectedReviewCell] = useState<number | null>(null)
  const [pendingBrushColor, setPendingBrushColor] = useState<Color | null>(null)
  const [overrideFeedback, setOverrideFeedback] = useState<string>('')

  const [livePreviewColors, setLivePreviewColors] = useState<(Color | null)[]>(EMPTY_PREVIEW)
  const [livePreviewRgbs, setLivePreviewRgbs] = useState<(RGB | null)[]>(EMPTY_PREVIEW_RGB)
  const [cameraState, setCameraState] = useState<'starting' | 'ready' | 'error'>('starting')
  const [cameraError, setCameraError] = useState<string>('')
  const [flashCapture, setFlashCapture] = useState(false)
  const [gridSize, setGridSize] = useState<GridSizePreset>('medium')
  const [facingPref, setFacingPref] = useState<FacingPref>('environment')
  const [actualMirrored, setActualMirrored] = useState(false)

  // Hands-free Auto-Capture (ON by default): snaps automatically after ~1s of high-confidence stillness!
  const [autoCaptureEnabled, setAutoCaptureEnabled] = useState(true)
  const [autoProgress, setAutoProgress] = useState(0)
  const [autoStatus, setAutoStatus] = useState<AutoCaptureStatus>('waiting')
  const [lastCaptureWasAuto, setLastCaptureWasAuto] = useState(false)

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

  // Clear rolling temporal buffer + auto-capture hold state cleanly
  const resetLivePreview = useCallback((withCooldown = false) => {
    frameHistoryRef.current = []
    autoCaptureRef.current = createAutoCaptureState()
    lastTickMsRef.current = 0
    if (withCooldown) {
      autoCooldownUntilRef.current = performance.now() + AUTO_CAPTURE_COOLDOWN_MS
    }
    setLivePreviewColors(EMPTY_PREVIEW)
    setLivePreviewRgbs(EMPTY_PREVIEW_RGB)
    setAutoProgress(0)
    setAutoStatus(withCooldown ? 'cooldown' : 'waiting')
  }, [])

  const resumeLiveVideo = useCallback(() => {
    const vid = videoRef.current
    if (vid && vid.srcObject) {
      vid.play().catch(() => {})
    }
  }, [])

  const clearReviewSelection = useCallback(() => {
    setSelectedReviewCell(null)
    setPendingBrushColor(null)
    setOverrideFeedback('')
  }, [])

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current)
      }
    }
  }, [])

  const handleSelectStep = (idx: number) => {
    unlockCaptureAudio()
    const targetSpec = SCAN_SEQUENCE[idx]
    setStepIdx(idx)
    setLastCaptureWasAuto(false)
    clearReviewSelection()
    if (capturedFaces[targetSpec.face]) {
      setReviewingFace(targetSpec.face)
    } else {
      setReviewingFace(null)
      resetLivePreview(true)
      resumeLiveVideo()
    }
  }

  const handleSelectGridSize = (sz: GridSizePreset) => {
    unlockCaptureAudio()
    setGridSize(sz)
    resetLivePreview(false)
  }

  const handleFlipCamera = () => {
    unlockCaptureAudio()
    setFacingPref((f) => (f === 'environment' ? 'user' : 'environment'))
    setCameraState('starting')
    setCameraError('')
    resetLivePreview(true)
  }

  const handleToggleAutoCapture = () => {
    unlockCaptureAudio()
    setAutoCaptureEnabled((prev) => {
      const next = !prev
      autoCaptureRef.current = createAutoCaptureState()
      setAutoProgress(0)
      setAutoStatus('waiting')
      return next
    })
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
        autoCooldownUntilRef.current = performance.now() + AUTO_CAPTURE_COOLDOWN_MS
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
   * Pixel-exact sampling of the 9 rendered `.reticle-cell` boxes from the `<video>` feed.
   *
   * Uses a WebKit/iPadOS-safe 5-argument full-frame `drawImage(vid, 0, 0, fullW, fullH)` in
   * explicit `srgb` colorSpace (preventing Safari's 9-arg video source-crop misalignment and
   * Display P3 wide-gamut color distortion), then reads ONLY the reticle bounding box!
   */
  const sampleCurrentFrame = useCallback(
    (includeSnapshot = false): { rgb9: RGB[]; snapshotUrl: string | null } | null => {
      const vid = videoRef.current
      if (
        !vid ||
        vid.readyState < 2 ||
        vid.paused ||
        vid.videoWidth < 60 ||
        vid.videoHeight < 60
      ) {
        return null
      }

      if (!canvasRef.current) {
        canvasRef.current = document.createElement('canvas')
      }
      const cvs = canvasRef.current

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

      // 5-argument full-frame draw into detached compact sRGB canvas (immune to Safari 9-arg crop & visibility bugs!)
      const maxFullDim = 512
      const fullScale = Math.min(1, maxFullDim / Math.max(vid.videoWidth, vid.videoHeight))
      const fullW = Math.max(64, Math.round(vid.videoWidth * fullScale))
      const fullH = Math.max(64, Math.round(vid.videoHeight * fullScale))

      if (cvs.width !== fullW || cvs.height !== fullH) {
        cvs.width = fullW
        cvs.height = fullH
      }
      let ctx: CanvasRenderingContext2D | null = null
      try {
        ctx = cvs.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' })
      } catch {
        ctx = cvs.getContext('2d', { willReadFrequently: true })
      }
      if (!ctx) return null

      ctx.clearRect(0, 0, fullW, fullH)
      ctx.drawImage(vid, 0, 0, fullW, fullH)

      const sx = fullW / vid.videoWidth
      const sy = fullH / vid.videoHeight
      const cropX = Math.max(0, Math.floor(mapped.cropX * sx))
      const cropY = Math.max(0, Math.floor(mapped.cropY * sy))
      const cropRight = Math.min(fullW, Math.ceil((mapped.cropX + mapped.cropW) * sx))
      const cropBottom = Math.min(fullH, Math.ceil((mapped.cropY + mapped.cropH) * sy))
      const cropW = Math.max(8, cropRight - cropX)
      const cropH = Math.max(8, cropBottom - cropY)

      const imgData = ctx.getImageData(cropX, cropY, cropW, cropH)

      const samples: RGB[] = mapped.points.map((pt) => {
        const cx = pt.vx * sx - cropX
        const cy = pt.vy * sy - cropY
        const r = Math.max(3, Math.round(pt.radius * Math.min(sx, sy)))
        return sampleRobustCellRgb(imgData.data, cropW, cropH, cx, cy, r)
      })

      // Smooth over the last 3 frames to reject hand shake / auto-exposure jitter
      const hist = frameHistoryRef.current
      hist.push(samples)
      if (hist.length > 3) hist.shift()
      const rgb9 = medianRgbFrames(hist)

      let snapshotUrl: string | null = null
      if (includeSnapshot) {
        if (!snapshotCanvasRef.current) {
          snapshotCanvasRef.current = document.createElement('canvas')
        }
        const snapCvs = snapshotCanvasRef.current
        const pts = mapped.points
        const pitchX = Math.max(12, Math.abs(pts[2].vx - pts[0].vx) / 2)
        const pitchY = Math.max(12, Math.abs(pts[6].vy - pts[0].vy) / 2)
        const faceMinX = Math.max(0, Math.floor((Math.min(pts[0].vx, pts[2].vx) - pitchX * 0.56) * sx))
        const faceMaxX = Math.min(
          fullW,
          Math.ceil((Math.max(pts[0].vx, pts[2].vx) + pitchX * 0.56) * sx),
        )
        const faceMinY = Math.max(0, Math.floor((Math.min(pts[0].vy, pts[6].vy) - pitchY * 0.56) * sy))
        const faceMaxY = Math.min(
          fullH,
          Math.ceil((Math.max(pts[0].vy, pts[6].vy) + pitchY * 0.56) * sy),
        )
        const sw = Math.max(16, faceMaxX - faceMinX)
        const sh = Math.max(16, faceMaxY - faceMinY)
        snapCvs.width = 216
        snapCvs.height = 216
        const sctx = snapCvs.getContext('2d')
        if (sctx) {
          // Draw from already-oriented sRGB canvas `cvs` (matches physical WCA cube orientation!)
          sctx.clearRect(0, 0, 216, 216)
          sctx.drawImage(cvs, faceMinX, faceMinY, sw, sh, 0, 0, 216, 216)
          try {
            snapshotUrl = snapCvs.toDataURL('image/jpeg', 0.84)
          } catch {
            snapshotUrl = null
          }
        }
      }

      return { rgb9, snapshotUrl }
    },
    [actualMirrored],
  )

  const captureFaceNow = useCallback(
    (triggeredByAuto: boolean) => {
      const sampled = sampleCurrentFrame(true)
      if (!sampled) return

      const face = SCAN_SEQUENCE[stepIdx].face
      // If front camera preview was mirrored horizontally, un-mirror columns back to physical WCA order!
      const physicalRgb9 = actualMirrored ? unmirrorFaceGrid(sampled.rgb9) : sampled.rgb9

      playCaptureChime()
      setFlashCapture(true)
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current)
      }
      flashTimerRef.current = window.setTimeout(() => {
        setFlashCapture(false)
        flashTimerRef.current = null
      }, 240)

      autoCaptureRef.current = createAutoCaptureState()
      setAutoProgress(0)
      setAutoStatus('captured')
      setLastCaptureWasAuto(triggeredByAuto)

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
    },
    [actualMirrored, clearReviewSelection, sampleCurrentFrame, stepIdx],
  )

  const handleCaptureFace = useCallback(() => {
    unlockCaptureAudio()
    captureFaceNow(false)
  }, [captureFaceNow])

  // Live preview color chips + Hands-Free Auto-Capture stability engine at 10 fps
  useEffect(() => {
    if (cameraState !== 'ready' || reviewingFace !== null) return
    lastTickMsRef.current = performance.now()
    const expectedCenter = SCAN_SEQUENCE[stepIdx].centerColor

    const timer = window.setInterval(() => {
      const now = performance.now()
      const dtMs = lastTickMsRef.current > 0 ? now - lastTickMsRef.current : 100
      lastTickMsRef.current = now

      const sampled = sampleCurrentFrame(false)
      if (!sampled) return

      const cellResults = sampled.rgb9.map((rgb) =>
        classifyLivePreviewCell(rgb, partialColorCalibration),
      )
      setLivePreviewColors(cellResults.map((r) => r.color))
      setLivePreviewRgbs(sampled.rgb9)

      if (autoCaptureEnabled) {
        const evalRes = evaluateAutoCaptureFrame(autoCaptureRef.current, {
          rgb9: sampled.rgb9,
          cells: cellResults,
          expectedCenter,
          dtMs,
          cooldownActive: now < autoCooldownUntilRef.current,
        })
        autoCaptureRef.current = evalRes.nextState
        setAutoProgress(evalRes.progress)
        setAutoStatus(evalRes.status)

        if (evalRes.shouldCapture) {
          captureFaceNow(true)
        }
      }
    }, 100)

    return () => window.clearInterval(timer)
  }, [
    autoCaptureEnabled,
    cameraState,
    captureFaceNow,
    partialColorCalibration,
    reviewingFace,
    sampleCurrentFrame,
    stepIdx,
  ])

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

  const handleConfirmReviewFace = () => {
    unlockCaptureAudio()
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
    setLastCaptureWasAuto(false)
    clearReviewSelection()
    if (nextIdx !== -1) {
      setStepIdx(nextIdx)
    }
    resetLivePreview(true)
    resumeLiveVideo()
  }

  const handleRescanReviewFace = () => {
    unlockCaptureAudio()
    if (reviewingFace) {
      const idx = SCAN_SEQUENCE.findIndex((s) => s.face === reviewingFace)
      if (idx !== -1) setStepIdx(idx)
    }
    setReviewingFace(null)
    setLastCaptureWasAuto(false)
    clearReviewSelection()
    resetLivePreview(true)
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
  const physicalPreviewRgbs = actualMirrored
    ? unmirrorFaceGrid(livePreviewRgbs)
    : livePreviewRgbs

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

  const AUTO_RING_RADIUS = 11
  const AUTO_RING_CIRCUMFERENCE = 2 * Math.PI * AUTO_RING_RADIUS
  const showAutoRing = autoCaptureEnabled && cameraState === 'ready' && autoProgress > 0.04
  const ringDashOffset =
    AUTO_RING_CIRCUMFERENCE * (1 - Math.min(1, Math.max(0, autoProgress)))

  // Calm, smart live center-check + Auto-Snap status pill below the camera
  const centerStatus: { kind: 'ready' | 'warn' | 'idle'; text: string } = (() => {
    if (showAutoRing) {
      return {
        kind: 'ready',
        text:
          autoProgress >= 0.75
            ? 'Almost there — Auto-Snapping!'
            : 'Looking good! Keep it roughly steady — Auto-Snapping…',
      }
    }
    if (autoCaptureEnabled && autoStatus === 'moving' && detectedCenter === activeSpec.centerColor) {
      return {
        kind: 'ready',
        text: 'Keep the cube inside the box to Auto-Snap — or tap anywhere on the camera!',
      }
    }
    if (detectedCenter === activeSpec.centerColor) {
      return {
        kind: 'ready',
        text: autoCaptureEnabled
          ? `${expectedCenterInfo.name} center lined up! Hold steady to Auto-Snap, or tap the camera.`
          : `${expectedCenterInfo.name} center lined up! Hold steady and tap Capture.`,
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

          <div className="scanner-stage-stack">
            {/* Keep <video> mounted & rendered at opacity 0.001 (never display:none) so iPad Safari never pauses stream! */}
            <div
              className={reviewingFace ? 'scanner-live-stage-hidden' : 'scanner-live-stage'}
              aria-hidden={Boolean(reviewingFace)}
            >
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
                      tabIndex={reviewingFace ? -1 : 0}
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

                    {/* Tap anywhere on the live viewfinder to snap immediately (super easy one-handed on iPad!) */}
                    {cameraState === 'ready' && (
                      <button
                        type="button"
                        className="camera-tap-shutter"
                        onClick={handleCaptureFace}
                        disabled={Boolean(reviewingFace)}
                        tabIndex={reviewingFace ? -1 : 0}
                        aria-label={`Tap camera view to capture ${expectedCenterInfo.name} side now`}
                      />
                    )}

                    {/* 3x3 Pixel-Exact Reticle Overlay with Dark Outside Mask & Hollow Center Rings */}
                    <div
                      className={`camera-reticle camera-reticle-${gridSize}${showAutoRing ? ' camera-reticle-holding' : ''}${showAutoRing && autoProgress >= 0.8 ? ' camera-reticle-locked' : ''}`}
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

                    {/* Visual Auto-Snap 1-second countdown pill */}
                    {showAutoRing && (
                      <div className="auto-snap-hud" aria-hidden="true">
                        <svg className="auto-snap-ring" viewBox="0 0 28 28" width="26" height="26">
                          <circle
                            className="auto-snap-ring-track"
                            cx="14"
                            cy="14"
                            r={AUTO_RING_RADIUS}
                          />
                          <circle
                            className="auto-snap-ring-fill"
                            cx="14"
                            cy="14"
                            r={AUTO_RING_RADIUS}
                            strokeDasharray={AUTO_RING_CIRCUMFERENCE}
                            strokeDashoffset={ringDashOffset}
                          />
                        </svg>
                        <span className="auto-snap-hud-text">
                          {autoProgress >= 0.75 ? 'Snapping!' : 'Hold steady…'}
                        </span>
                      </div>
                    )}

                    {/* Subtle bottom viewfinder hint when not actively counting down */}
                    {cameraState === 'ready' && !showAutoRing && (
                      <div className="camera-tap-hint" aria-hidden="true">
                        {autoCaptureEnabled
                          ? 'Hold steady to Auto-Snap · or tap camera'
                          : 'Tap anywhere on camera to snap'}
                      </div>
                    )}

                    {cameraState === 'starting' && (
                      <div className="camera-loading-overlay">
                        <RefreshCw size={28} className="spin" />
                        <span>Opening camera...</span>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Grid Size Matcher + Auto-Snap Toggle + Rear/Front Camera Switcher */}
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
                      tabIndex={reviewingFace ? -1 : 0}
                    >
                      {GRID_SIZE_LABEL[sz]}
                    </button>
                  ))}
                </div>

                <div className="scanner-tools-actions">
                  <button
                    type="button"
                    id="btn-toggle-auto-capture"
                    className={`grid-size-btn auto-snap-toggle-btn ${autoCaptureEnabled ? 'auto-snap-toggle-btn-on' : ''}`}
                    onClick={handleToggleAutoCapture}
                    aria-pressed={autoCaptureEnabled}
                    tabIndex={reviewingFace ? -1 : 0}
                    title="Automatically snap once all 9 stickers are lined up (forgiving of shaky hands)"
                  >
                    <Zap size={15} />
                    <span>Auto-Snap: {autoCaptureEnabled ? 'ON' : 'OFF'}</span>
                  </button>

                  <button
                    type="button"
                    id="btn-flip-camera"
                    className="grid-size-btn grid-flip-btn"
                    onClick={handleFlipCamera}
                    tabIndex={reviewingFace ? -1 : 0}
                    title="Switch between rear and front camera"
                  >
                    <SwitchCamera size={15} />
                    <span>{facingPref === 'environment' ? 'Rear Cam' : 'Front Cam'}</span>
                  </button>
                </div>
              </div>

              {/* Live Center-Check + Auto-Snap Feedback Banner */}
              {cameraState === 'ready' && (
                <div
                  className={`scanner-live-status scanner-status-${centerStatus.kind}`}
                  role="status"
                >
                  {showAutoRing ? (
                    <Zap size={17} />
                  ) : centerStatus.kind === 'ready' ? (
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
                  className={`btn btn-green btn-capture-big btn-icon-label ${showAutoRing ? 'btn-capture-holding' : ''}`}
                  onClick={handleCaptureFace}
                  disabled={cameraState !== 'ready' || Boolean(reviewingFace)}
                  tabIndex={reviewingFace ? -1 : 0}
                >
                  {showAutoRing && (
                    <span
                      className="btn-capture-progress"
                      style={{ width: `${Math.round(autoProgress * 100)}%` }}
                      aria-hidden="true"
                    />
                  )}
                  <span className="btn-capture-content">
                    <Camera size={28} />
                    <span>
                      {showAutoRing
                        ? autoProgress >= 0.75
                          ? 'Snapping…'
                          : 'Hold Steady — Auto-Snapping…'
                        : capturedFaces[activeSpec.face]
                          ? `Re-Scan ${expectedCenterInfo.name} Side`
                          : `Capture ${expectedCenterInfo.name} Side (${capturedCount}/6)`}
                    </span>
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
                  <div className="face-review-badges">
                    {lastCaptureWasAuto && (
                      <span className="face-review-auto-pill">
                        <Zap size={13} />
                        <span>Auto-Snapped!</span>
                      </span>
                    )}
                    {reviewOverrideCount > 0 && (
                      <span className="face-review-fixed-pill">
                        {reviewOverrideCount} fixed &amp; locked
                      </span>
                    )}
                  </div>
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
          </div>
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
                        const rawRgb = physicalPreviewRgbs[idx]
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
                            <span>{info ? info.code : '?'}</span>
                            {rawRgb && (
                              <span
                                className="orientation-mini-raw-dot"
                                style={{
                                  backgroundColor: `rgb(${rawRgb.r}, ${rawRgb.g}, ${rawRgb.b})`,
                                }}
                                aria-hidden="true"
                              />
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </div>
                <p className="orientation-caption">
                  Line each sticker inside a hollow ring, then hold still for 1 second to{' '}
                  <strong>Auto-Snap</strong> — or tap anywhere on the camera!
                </p>
              </div>
            )}

            <div className="kid-tip-box">
              <Zap size={20} color="#0284C7" />
              <span>
                <strong>Hands-Free iPad Tip:</strong> Prop your iPad on a table, tap{' '}
                <strong>Front Cam</strong>, and hold each side steady for 1 second — Auto-Snap
                takes the photo for you! Scanning <strong>White</strong> first calibrates your room
                lighting automatically.
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}


