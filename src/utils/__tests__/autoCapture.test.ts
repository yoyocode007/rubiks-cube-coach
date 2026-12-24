import { describe, expect, it } from 'vitest'
import type { LivePreviewClassification, RGB } from '../../cube/colorClassifier'
import type { Color } from '../../cube/types'
import {
  AUTO_CAPTURE_HOLD_MS,
  createAutoCaptureState,
  evaluateAutoCaptureFrame,
} from '../autoCapture'

const SAMPLE_RGB: Record<Color, RGB> = {
  W: { r: 236, g: 238, b: 240 },
  Y: { r: 205, g: 235, b: 20 },
  G: { r: 42, g: 196, b: 58 },
  B: { r: 28, g: 92, b: 210 },
  R: { r: 184, g: 16, b: 26 },
  O: { r: 244, g: 108, b: 24 },
}

function makeCells(
  colors: (Color | null)[],
  confidence = 0.42,
  deltaE = 7,
): LivePreviewClassification[] {
  return colors.map((color) => ({
    color,
    confidence: color ? confidence : 0,
    deltaE: color ? deltaE : 99,
  }))
}

function makeRgb9(colors: Color[], jitter = 0): RGB[] {
  return colors.map((c, idx) => {
    const base = SAMPLE_RGB[c]
    const sign = idx % 2 === 0 ? 1 : -1
    return {
      r: Math.max(0, Math.min(255, base.r + sign * jitter)),
      g: Math.max(0, Math.min(255, base.g - sign * jitter)),
      b: Math.max(0, Math.min(255, base.b + sign * jitter)),
    }
  })
}

const VALID_WHITE_FACE: Color[] = ['R', 'W', 'G', 'B', 'W', 'O', 'Y', 'W', 'R']

describe('Auto-Capture hands-free stability engine', () => {
  it('triggers capture cleanly after 1 second of steady, high-confidence frames with minor camera noise', () => {
    let state = createAutoCaptureState()
    const cells = makeCells(VALID_WHITE_FACE)
    let capturedOnTick = -1

    for (let tick = 0; tick < 10; tick++) {
      // Simulate realistic +/- 5 RGB iPad camera sensor noise each frame
      const jitter = tick % 2 === 0 ? 4 : -4
      const res = evaluateAutoCaptureFrame(state, {
        rgb9: makeRgb9(VALID_WHITE_FACE, jitter),
        cells,
        expectedCenter: 'W',
        dtMs: 125,
      })
      state = res.nextState
      if (res.shouldCapture) {
        capturedOnTick = tick
        expect(res.status).toBe('captured')
        expect(res.progress).toBe(1)
        // State resets cleanly after snapping
        expect(state.steadyMs).toBe(0)
        break
      } else {
        expect(res.status).toBe('holding')
        expect(res.progress).toBeGreaterThan(0)
        expect(res.progress).toBeLessThan(1)
      }
    }

    // 8 ticks * 125ms = 1000ms (0-indexed tick 7)
    expect(capturedOnTick).toBe(Math.ceil(AUTO_CAPTURE_HOLD_MS / 125) - 1)
  })

  it('never captures if any cell is undetected (?) or center color does not match expected face', () => {
    let state = createAutoCaptureState()
    const withUnknown: (Color | null)[] = ['R', 'W', null, 'B', 'W', 'O', 'Y', 'W', 'R']

    for (let i = 0; i < 12; i++) {
      const res = evaluateAutoCaptureFrame(state, {
        rgb9: makeRgb9(VALID_WHITE_FACE),
        cells: makeCells(withUnknown),
        expectedCenter: 'W',
        dtMs: 125,
      })
      state = res.nextState
      expect(res.shouldCapture).toBe(false)
      expect(res.status).toBe('waiting')
      expect(res.progress).toBe(0)
    }

    // Wrong center face shown (Green instead of White)
    const greenFace: Color[] = ['R', 'W', 'G', 'B', 'G', 'O', 'Y', 'W', 'R']
    for (let i = 0; i < 12; i++) {
      const res = evaluateAutoCaptureFrame(state, {
        rgb9: makeRgb9(greenFace),
        cells: makeCells(greenFace),
        expectedCenter: 'W',
        dtMs: 125,
      })
      state = res.nextState
      expect(res.shouldCapture).toBe(false)
      expect(res.status).toBe('wrong_center')
      expect(res.progress).toBe(0)
    }
  })

  it('resets progress immediately if the cube moves significantly or a sticker flips color', () => {
    let state = createAutoCaptureState()
    const cells = makeCells(VALID_WHITE_FACE)

    // Hold steady for 500ms (4 ticks)
    for (let i = 0; i < 4; i++) {
      const res = evaluateAutoCaptureFrame(state, {
        rgb9: makeRgb9(VALID_WHITE_FACE),
        cells,
        expectedCenter: 'W',
        dtMs: 125,
      })
      state = res.nextState
      expect(res.shouldCapture).toBe(false)
    }
    expect(state.steadyMs).toBe(500)

    // Sudden hand movement shifts cell brightness by > 18 RGB
    const movedRgb = makeRgb9(VALID_WHITE_FACE).map((p, idx) =>
      idx === 2 ? { r: p.r + 36, g: p.g, b: p.b } : p,
    )
    const movedRes = evaluateAutoCaptureFrame(state, {
      rgb9: movedRgb,
      cells,
      expectedCenter: 'W',
      dtMs: 125,
    })
    expect(movedRes.status).toBe('moving')
    expect(movedRes.progress).toBe(0)
    expect(movedRes.shouldCapture).toBe(false)
    state = movedRes.nextState

    // Build back up for 500ms, then flip one sticker color (R -> O)
    for (let i = 0; i < 4; i++) {
      state = evaluateAutoCaptureFrame(state, {
        rgb9: makeRgb9(VALID_WHITE_FACE),
        cells,
        expectedCenter: 'W',
        dtMs: 125,
      }).nextState
    }
    const flippedColors: Color[] = ['O', 'W', 'G', 'B', 'W', 'O', 'Y', 'W', 'R']
    const flipRes = evaluateAutoCaptureFrame(state, {
      rgb9: makeRgb9(VALID_WHITE_FACE),
      cells: makeCells(flippedColors),
      expectedCenter: 'W',
      dtMs: 125,
    })
    expect(flipRes.status).toBe('moving')
    expect(flipRes.progress).toBe(0)
    expect(flipRes.shouldCapture).toBe(false)
  })

  it('blocks capture during post-face cooldown and softly decays on a brief low-confidence flicker', () => {
    let state = createAutoCaptureState()
    const cells = makeCells(VALID_WHITE_FACE)

    // Cooldown must always keep progress at 0
    const cdRes = evaluateAutoCaptureFrame(state, {
      rgb9: makeRgb9(VALID_WHITE_FACE),
      cells,
      expectedCenter: 'W',
      dtMs: 125,
      cooldownActive: true,
    })
    expect(cdRes.status).toBe('cooldown')
    expect(cdRes.progress).toBe(0)
    expect(cdRes.shouldCapture).toBe(false)

    // Hold steady for 625ms (5 ticks)
    for (let i = 0; i < 5; i++) {
      state = evaluateAutoCaptureFrame(state, {
        rgb9: makeRgb9(VALID_WHITE_FACE),
        cells,
        expectedCenter: 'W',
        dtMs: 125,
      }).nextState
    }
    expect(state.steadyMs).toBe(625)

    // Single ambiguous frame decays steadyMs gently instead of wiping all progress
    const lowConfCells = makeCells(VALID_WHITE_FACE, 0.05, 34)
    const flickerRes = evaluateAutoCaptureFrame(state, {
      rgb9: makeRgb9(VALID_WHITE_FACE),
      cells: lowConfCells,
      expectedCenter: 'W',
      dtMs: 125,
    })
    expect(flickerRes.status).toBe('low_confidence')
    expect(flickerRes.shouldCapture).toBe(false)
    expect(flickerRes.nextState.steadyMs).toBeGreaterThan(0)
    expect(flickerRes.nextState.steadyMs).toBeLessThan(625)
  })
})
