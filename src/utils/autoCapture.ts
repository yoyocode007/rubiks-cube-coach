import type { LivePreviewClassification, RGB } from '../cube/colorClassifier'
import type { Color } from '../cube/types'

/** Hold steady duration required before hands-free Auto-Capture fires (ms). */
export const AUTO_CAPTURE_HOLD_MS = 750

/** Brief cooldown after advancing to a new face so we never re-snap the previous face. */
export const AUTO_CAPTURE_COOLDOWN_MS = 750

/**
 * Tolerant RGB motion thresholds tuned for kids holding a cube in one hand and an iPad in the other:
 *   - `STEADY_AVG_DRIFT`: 7-of-9 trimmed mean per-cell max-channel drift that still advances progress
 *     (absorbs natural hand tremor, mild tilt, and iPad auto-exposure shifts).
 *   - `STEADY_MAX_DRIFT`: allows 1–2 glossy stickers catching overhead glare without breaking the hold.
 *   - `WOBBLE_AVG_DRIFT`: brief moderate hand shake pauses / gently decays progress instead of wiping to 0!
 */
export const AUTO_CAPTURE_STEADY_AVG_DRIFT = 30
export const AUTO_CAPTURE_STEADY_MAX_DRIFT = 62
export const AUTO_CAPTURE_WOBBLE_AVG_DRIFT = 54
/** @deprecated Kept as an alias for callers referencing the old constant name. */
export const AUTO_CAPTURE_MAX_RGB_DRIFT = AUTO_CAPTURE_STEADY_AVG_DRIFT

export type AutoCaptureStatus =
  | 'cooldown'
  | 'waiting'
  | 'wrong_center'
  | 'low_confidence'
  | 'moving'
  | 'holding'
  | 'captured'

export interface AutoCaptureState {
  steadyMs: number
  lastAnchorRgb9: RGB[] | null
  lastColors9: (Color | null)[] | null
  /** Consecutive frames where a single sticker flickered color during an active hold. */
  flickerFrames: number
  /** Consecutive frames where center briefly disagreed during an active hold. */
  wrongCenterFrames: number
}

export interface AutoCaptureEvalResult {
  nextState: AutoCaptureState
  status: AutoCaptureStatus
  /** Normalized 0..1 hold-still progress for the visual countdown ring. */
  progress: number
  /** True on the exact tick Auto-Capture should snap the face! */
  shouldCapture: boolean
}

export function createAutoCaptureState(): AutoCaptureState {
  return {
    steadyMs: 0,
    lastAnchorRgb9: null,
    lastColors9: null,
    flickerFrames: 0,
    wrongCenterFrames: 0,
  }
}

interface DriftMetrics {
  /** Mean drift of the 7 calmest cells (immune to 1–2 glossy corners catching lamp glare). */
  trimmedAvgDrift: number
  /** Worst single-cell channel drift across all 9 cells. */
  maxDrift: number
}

function computeRgbDriftMetrics9(a: readonly RGB[], b: readonly RGB[]): DriftMetrics {
  const cellDrifts: number[] = new Array(9)
  for (let i = 0; i < 9; i++) {
    const dr = Math.abs(a[i].r - b[i].r)
    const dg = Math.abs(a[i].g - b[i].g)
    const db = Math.abs(a[i].b - b[i].b)
    cellDrifts[i] = Math.max(dr, dg, db)
  }
  cellDrifts.sort((x, y) => x - y)
  let calmSum = 0
  for (let i = 0; i < 7; i++) {
    calmSum += cellDrifts[i]
  }
  return {
    trimmedAvgDrift: calmSum / 7,
    maxDrift: cellDrifts[8],
  }
}

function countColorDifferences9(
  a: readonly (Color | null)[],
  b: readonly (Color | null)[],
): number {
  let diff = 0
  for (let i = 0; i < 9; i++) {
    if (a[i] !== b[i]) diff++
  }
  return diff
}

function blendAnchorRgb9(prev: readonly RGB[], curr: readonly RGB[], alpha = 0.5): RGB[] {
  return curr.map((c, i) => ({
    r: Math.round(prev[i].r * (1 - alpha) + c.r * alpha),
    g: Math.round(prev[i].g * (1 - alpha) + c.g * alpha),
    b: Math.round(prev[i].b * (1 - alpha) + c.b * alpha),
  }))
}

/**
 * Pure deterministic, kid-friendly stability & confidence gate for hands-free Auto-Capture.
 *
 * Designed for real handheld iPad scanning (not a tripod!):
 *   - Absorbs natural hand tremor, mild tilt, slow arm drift, and glossy corner glare shifts.
 *   - Brief wobbles, 1-sticker flickers, or a momentary 1–2 cell slip softly pause/decay progress
 *     instead of frustratingly wiping the countdown ring back to 0%.
 *   - Only resets to 0 on genuine large movement (rotating the cube / >=2 stickers changing at once)
 *     or a sustained wrong center / off-cube frame.
 *   - Still strictly requires all 9 cells detected, correct center color, confident classification,
 *     and a clean matching frame to actually trigger `shouldCapture: true`.
 */
export function evaluateAutoCaptureFrame(
  prevState: AutoCaptureState,
  params: {
    rgb9: readonly RGB[]
    cells: readonly LivePreviewClassification[]
    expectedCenter: Color
    dtMs: number
    cooldownActive?: boolean
    holdMs?: number
  },
): AutoCaptureEvalResult {
  const { rgb9, cells, expectedCenter, cooldownActive = false } = params
  const holdMs = params.holdMs ?? AUTO_CAPTURE_HOLD_MS
  const dtMs = Math.max(0, Math.min(300, params.dtMs))

  if (cooldownActive || rgb9.length !== 9 || cells.length !== 9) {
    return {
      nextState: createAutoCaptureState(),
      status: cooldownActive ? 'cooldown' : 'waiting',
      progress: 0,
      shouldCapture: false,
    }
  }

  const colors9 = cells.map((c) => c.color)
  let missingCount = 0
  for (let i = 0; i < 9; i++) {
    if (colors9[i] === null) missingCount++
  }

  if (missingCount > 0) {
    // If already mid-hold and only 1–2 edge cells briefly slipped onto a border gap, decay softly
    // instead of instantly wiping progress on a tiny 1-frame hand tremor.
    if (missingCount <= 2 && prevState.steadyMs > 0 && colors9[4] === expectedCenter) {
      const decayed = Math.max(0, prevState.steadyMs - dtMs * 0.8)
      return {
        nextState:
          decayed > 0
            ? { ...prevState, steadyMs: decayed, wrongCenterFrames: 0 }
            : createAutoCaptureState(),
        status: 'waiting',
        progress: Math.min(1, decayed / holdMs),
        shouldCapture: false,
      }
    }
    return {
      nextState: createAutoCaptureState(),
      status: 'waiting',
      progress: 0,
      shouldCapture: false,
    }
  }

  if (colors9[4] !== expectedCenter) {
    // Allow 1 single-frame glare blink on the center without a cliff wipe; 2+ consecutive frames
    // (or starting from 0) clears immediately so turning to another face resets cleanly.
    if (prevState.steadyMs > 0 && prevState.wrongCenterFrames === 0) {
      const decayed = Math.max(0, prevState.steadyMs - dtMs * 1.5)
      return {
        nextState:
          decayed > 0
            ? { ...prevState, steadyMs: decayed, wrongCenterFrames: 1 }
            : createAutoCaptureState(),
        status: 'wrong_center',
        progress: Math.min(1, decayed / holdMs),
        shouldCapture: false,
      }
    }
    return {
      nextState: createAutoCaptureState(),
      status: 'wrong_center',
      progress: 0,
      shouldCapture: false,
    }
  }

  // Realistic indoor confidence gate (still blocks blurry/background frames, while allowing
  // warm indoor lamps & uncalibrated early faces to Auto-Snap smoothly!)
  let deltaESum = 0
  let maxDeltaE = 0
  let confidentCells = 0
  for (let i = 0; i < 9; i++) {
    deltaESum += cells[i].deltaE
    if (cells[i].deltaE > maxDeltaE) maxDeltaE = cells[i].deltaE
    if (cells[i].confidence >= 0.08 && cells[i].deltaE <= 33) {
      confidentCells++
    }
  }
  const avgDeltaE = deltaESum / 9
  const centerOk = cells[4].confidence >= 0.06 && cells[4].deltaE <= 32
  const highConfidence = centerOk && confidentCells >= 6 && avgDeltaE <= 29 && maxDeltaE <= 39

  if (!highConfidence) {
    // Gentle decay so a single dim/glare frame never erases an almost-finished hold
    const decayed = Math.max(0, prevState.steadyMs - dtMs * 0.6)
    return {
      nextState:
        decayed > 0
          ? {
              ...prevState,
              steadyMs: decayed,
              lastAnchorRgb9: prevState.lastAnchorRgb9
                ? blendAnchorRgb9(prevState.lastAnchorRgb9, rgb9, 0.35)
                : rgb9.map((p) => ({ ...p })),
              wrongCenterFrames: 0,
            }
          : createAutoCaptureState(),
      status: 'low_confidence',
      progress: Math.min(1, decayed / holdMs),
      shouldCapture: false,
    }
  }

  // First clean high-confidence frame: seed stability anchor
  if (!prevState.lastAnchorRgb9 || !prevState.lastColors9) {
    const initialMs = Math.min(dtMs, 140)
    return {
      nextState: {
        steadyMs: initialMs,
        lastAnchorRgb9: rgb9.map((p) => ({ ...p })),
        lastColors9: [...colors9],
        flickerFrames: 0,
        wrongCenterFrames: 0,
      },
      status: 'holding',
      progress: Math.min(1, initialMs / holdMs),
      shouldCapture: false,
    }
  }

  const changedColorCount = countColorDifferences9(prevState.lastColors9, colors9)
  const { trimmedAvgDrift, maxDrift } = computeRgbDriftMetrics9(prevState.lastAnchorRgb9, rgb9)

  // Genuine large movement (user rotating/repositioning the cube): reset cleanly & re-anchor
  if (changedColorCount >= 2 || trimmedAvgDrift > AUTO_CAPTURE_WOBBLE_AVG_DRIFT) {
    return {
      nextState: {
        steadyMs: 0,
        lastAnchorRgb9: rgb9.map((p) => ({ ...p })),
        lastColors9: [...colors9],
        flickerFrames: 0,
        wrongCenterFrames: 0,
      },
      status: 'moving',
      progress: 0,
      shouldCapture: false,
    }
  }

  // Momentary 1-sticker flicker (e.g. shiny edge cell toggling on lighting boundary):
  // Never wipe progress to 0! Pause/gently decay for 1–2 frames, and if it persists adopt the
  // settled color while keeping partial progress so capture finishes right after settling.
  if (changedColorCount === 1) {
    const nextFlickers = prevState.flickerFrames + 1
    if (nextFlickers < 2) {
      const decayed = Math.max(0, prevState.steadyMs - dtMs * 0.35)
      return {
        nextState: {
          steadyMs: decayed,
          lastAnchorRgb9: blendAnchorRgb9(prevState.lastAnchorRgb9, rgb9, 0.4),
          lastColors9: prevState.lastColors9,
          flickerFrames: nextFlickers,
          wrongCenterFrames: 0,
        },
        status: 'moving',
        progress: Math.min(1, decayed / holdMs),
        shouldCapture: false,
      }
    }
    // Sticker genuinely settled on a new label: adopt it and keep modest momentum
    const retained = Math.min(prevState.steadyMs * 0.5, holdMs * 0.45)
    return {
      nextState: {
        steadyMs: retained,
        lastAnchorRgb9: rgb9.map((p) => ({ ...p })),
        lastColors9: [...colors9],
        flickerFrames: 0,
        wrongCenterFrames: 0,
      },
      status: 'moving',
      progress: Math.min(1, retained / holdMs),
      shouldCapture: false,
    }
  }

  // All 9 sticker colors match! Check if there was a moderate hand jiggle (wobble zone).
  if (trimmedAvgDrift > AUTO_CAPTURE_STEADY_AVG_DRIFT || maxDrift > AUTO_CAPTURE_STEADY_MAX_DRIFT) {
    // Soft pause/tiny dip instead of resetting to 0 so a small hand jiggle never frustrates!
    const decayed = Math.max(0, prevState.steadyMs - dtMs * 0.25)
    return {
      nextState: {
        steadyMs: decayed,
        lastAnchorRgb9: blendAnchorRgb9(prevState.lastAnchorRgb9, rgb9, 0.55),
        lastColors9: [...colors9],
        flickerFrames: 0,
        wrongCenterFrames: 0,
      },
      status: 'moving',
      progress: Math.min(1, decayed / holdMs),
      shouldCapture: false,
    }
  }

  // Clean steady frame (absorbing normal kid hand tremor & slow drift!)
  const nextSteadyMs = Math.min(holdMs, prevState.steadyMs + dtMs)
  const shouldCapture = nextSteadyMs >= holdMs
  const blendedAnchor = blendAnchorRgb9(prevState.lastAnchorRgb9, rgb9, 0.5)

  return {
    nextState: shouldCapture
      ? createAutoCaptureState()
      : {
          steadyMs: nextSteadyMs,
          lastAnchorRgb9: blendedAnchor,
          lastColors9: [...colors9],
          flickerFrames: 0,
          wrongCenterFrames: 0,
        },
    status: shouldCapture ? 'captured' : 'holding',
    progress: Math.min(1, nextSteadyMs / holdMs),
    shouldCapture,
  }
}

let sharedAudioCtx: AudioContext | null = null

function getOrCreateAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return null
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx()
    }
    return sharedAudioCtx
  } catch {
    return null
  }
}

/**
 * Call inside a button tap so iOS/iPadOS Safari unlocks audio playback for hands-free Auto-Capture chimes.
 */
export function unlockCaptureAudio(): void {
  try {
    const ctx = getOrCreateAudioContext()
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }
  } catch {
    // Ignore audio context restrictions silently
  }
}

/**
 * Plays a gentle, crisp offline shutter chime via Web Audio API when a face snaps.
 * Gracefully no-ops if audio is blocked or unsupported (e.g. headless browsers / muted iOS).
 */
export function playCaptureChime(): void {
  try {
    const ctx = getOrCreateAudioContext()
    if (!ctx) return
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }
    const now = ctx.currentTime

    const playTone = (freq: number, startOffset: number, duration: number, peakGain: number) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + startOffset)
      gain.gain.setValueAtTime(0.001, now + startOffset)
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + startOffset)
      osc.stop(now + startOffset + duration + 0.01)
    }

    // Pleasant ascending two-note confirmation chime (C6 -> E6)
    playTone(1046.5, 0, 0.09, 0.14)
    playTone(1318.5, 0.065, 0.14, 0.14)
  } catch {
    // Ignore audio context restrictions silently
  }
}
