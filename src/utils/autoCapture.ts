import type { LivePreviewClassification, RGB } from '../cube/colorClassifier'
import type { Color } from '../cube/types'

/** Hold still duration required before hands-free Auto-Capture fires (ms). */
export const AUTO_CAPTURE_HOLD_MS = 1000

/** Brief cooldown after advancing to a new face so we never re-snap the previous face. */
export const AUTO_CAPTURE_COOLDOWN_MS = 750

/** Maximum per-channel RGB movement across any of the 9 cells to count as "still". */
export const AUTO_CAPTURE_MAX_RGB_DRIFT = 18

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
  }
}

function maxRgbDrift9(a: readonly RGB[], b: readonly RGB[]): number {
  let maxDiff = 0
  for (let i = 0; i < 9; i++) {
    const dr = Math.abs(a[i].r - b[i].r)
    const dg = Math.abs(a[i].g - b[i].g)
    const db = Math.abs(a[i].b - b[i].b)
    if (dr > maxDiff) maxDiff = dr
    if (dg > maxDiff) maxDiff = dg
    if (db > maxDiff) maxDiff = db
  }
  return maxDiff
}

function colorsEqual9(a: readonly (Color | null)[], b: readonly (Color | null)[]): boolean {
  for (let i = 0; i < 9; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
}

function blendAnchorRgb9(prev: readonly RGB[], curr: readonly RGB[], alpha = 0.28): RGB[] {
  return curr.map((c, i) => ({
    r: Math.round(prev[i].r * (1 - alpha) + c.r * alpha),
    g: Math.round(prev[i].g * (1 - alpha) + c.g * alpha),
    b: Math.round(prev[i].b * (1 - alpha) + c.b * alpha),
  }))
}

/**
 * Pure deterministic stability & confidence gate for hands-free Auto-Capture.
 * Only triggers when:
 *   1. All 9 cells see real cube sticker colors (zero "?" background/shadow cells),
 *   2. The center square matches the expected face color,
 *   3. Classification confidence is high across the face (low deltaE, strong separation), AND
 *   4. All 9 cells remain still (low RGB drift, identical 9 colors) for ~1.0 second.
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
  const allDetected = colors9.every((c) => c !== null)
  if (!allDetected) {
    return {
      nextState: createAutoCaptureState(),
      status: 'waiting',
      progress: 0,
      shouldCapture: false,
    }
  }

  if (colors9[4] !== expectedCenter) {
    return {
      nextState: createAutoCaptureState(),
      status: 'wrong_center',
      progress: 0,
      shouldCapture: false,
    }
  }

  // Verify high classification confidence across the 9 stickers (prevents blurry/ambiguous snaps)
  let deltaESum = 0
  let maxDeltaE = 0
  let confidentCells = 0
  for (let i = 0; i < 9; i++) {
    deltaESum += cells[i].deltaE
    if (cells[i].deltaE > maxDeltaE) maxDeltaE = cells[i].deltaE
    if (cells[i].confidence >= 0.16 && cells[i].deltaE <= 26) {
      confidentCells++
    }
  }
  const avgDeltaE = deltaESum / 9
  const centerOk = cells[4].confidence >= 0.14 && cells[4].deltaE <= 24
  const highConfidence = centerOk && confidentCells >= 7 && avgDeltaE <= 22 && maxDeltaE <= 32

  if (!highConfidence) {
    // Soft decay rather than harsh instant drop if a single frame flickered under indoor light
    const decayed = Math.max(0, prevState.steadyMs - dtMs * 1.6)
    return {
      nextState:
        decayed > 0
          ? { ...prevState, steadyMs: decayed }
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
      },
      status: 'holding',
      progress: Math.min(1, initialMs / holdMs),
      shouldCapture: false,
    }
  }

  const sameColors = colorsEqual9(prevState.lastColors9, colors9)
  const drift = maxRgbDrift9(prevState.lastAnchorRgb9, rgb9)

  if (!sameColors || drift > AUTO_CAPTURE_MAX_RGB_DRIFT) {
    return {
      nextState: {
        steadyMs: 0,
        lastAnchorRgb9: rgb9.map((p) => ({ ...p })),
        lastColors9: [...colors9],
      },
      status: 'moving',
      progress: 0,
      shouldCapture: false,
    }
  }

  const nextSteadyMs = Math.min(holdMs, prevState.steadyMs + dtMs)
  const shouldCapture = nextSteadyMs >= holdMs
  const blendedAnchor = blendAnchorRgb9(prevState.lastAnchorRgb9, rgb9)

  return {
    nextState: shouldCapture
      ? createAutoCaptureState()
      : {
          steadyMs: nextSteadyMs,
          lastAnchorRgb9: blendedAnchor,
          lastColors9: [...colors9],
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
