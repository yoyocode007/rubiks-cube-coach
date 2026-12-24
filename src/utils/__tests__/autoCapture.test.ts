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
  it('triggers capture cleanly after steady hold even with realistic kid hand shake and a glossy corner highlight', () => {
    let state = createAutoCaptureState()
    const cells = makeCells(VALID_WHITE_FACE)
    let capturedOnTick = -1

    for (let tick = 0; tick < 12; tick++) {
      // Simulate realistic handheld iPad camera tremor (+/- 14 RGB) plus 1 glossy corner shifting +44 RGB!
      const jitter = tick % 2 === 0 ? 12 : -12
      const frameRgb = makeRgb9(VALID_WHITE_FACE, jitter).map((p, idx) =>
        idx === 2 && tick % 2 === 1 ? { ...p, r: Math.min(255, p.r + 44) } : p,
      )
      const res = evaluateAutoCaptureFrame(state, {
        rgb9: frameRgb,
        cells,
        expectedCenter: 'W',
        dtMs: 100,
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

    expect(capturedOnTick).toBe(Math.ceil(AUTO_CAPTURE_HOLD_MS / 100) - 1)
  })

  it('absorbs gradual slow arm drift without breaking the capture lock', () => {
    let state = createAutoCaptureState()
    const cells = makeCells(VALID_WHITE_FACE)
    let captured = false

    for (let tick = 0; tick < 12; tick++) {
      // Lighting/arm drifts gradually by +8 RGB per tick (64+ RGB total over the hold!)
      const drift = tick * 8
      const frameRgb = makeRgb9(VALID_WHITE_FACE).map((p) => ({
        r: Math.min(255, p.r + drift),
        g: Math.min(255, p.g + drift),
        b: Math.min(255, p.b + drift),
      }))
      const res = evaluateAutoCaptureFrame(state, {
        rgb9: frameRgb,
        cells,
        expectedCenter: 'W',
        dtMs: 100,
      })
      state = res.nextState
      if (res.shouldCapture) {
        captured = true
        break
      }
    }

    expect(captured).toBe(true)
  })

  it('never captures if any cell is undetected (?) or center color does not match expected face', () => {
    let state = createAutoCaptureState()
    const withUnknown: (Color | null)[] = ['R', 'W', null, 'B', 'W', 'O', 'Y', 'W', 'R']

    for (let i = 0; i < 12; i++) {
      const res = evaluateAutoCaptureFrame(state, {
        rgb9: makeRgb9(VALID_WHITE_FACE),
        cells: makeCells(withUnknown),
        expectedCenter: 'W',
        dtMs: 100,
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
        dtMs: 100,
      })
      state = res.nextState
      expect(res.shouldCapture).toBe(false)
      expect(res.status).toBe('wrong_center')
      expect(res.progress).toBe(0)
    }
  })

  it('softly pauses instead of wiping progress on a brief wobble, 1-sticker flicker, or 1-cell border slip', () => {
    let state = createAutoCaptureState()
    const cells = makeCells(VALID_WHITE_FACE)

    // Hold steady for 500ms (5 ticks)
    for (let i = 0; i < 5; i++) {
      const res = evaluateAutoCaptureFrame(state, {
        rgb9: makeRgb9(VALID_WHITE_FACE),
        cells,
        expectedCenter: 'W',
        dtMs: 100,
      })
      state = res.nextState
      expect(res.shouldCapture).toBe(false)
    }
    expect(state.steadyMs).toBe(500)

    // Brief moderate hand jiggle (whole face shifts by -40 RGB — wobble zone, not turning cube)
    const wobbledRgb = makeRgb9(VALID_WHITE_FACE).map((p) => ({
      r: p.r >= 40 ? p.r - 40 : p.r + 40,
      g: p.g >= 40 ? p.g - 40 : p.g + 40,
      b: p.b >= 40 ? p.b - 40 : p.b + 40,
    }))
    const wobbleRes = evaluateAutoCaptureFrame(state, {
      rgb9: wobbledRgb,
      cells,
      expectedCenter: 'W',
      dtMs: 100,
    })
    expect(wobbleRes.status).toBe('moving')
    expect(wobbleRes.shouldCapture).toBe(false)
    // Progress is preserved (tiny dip, NOT reset to 0!)
    expect(wobbleRes.nextState.steadyMs).toBeGreaterThan(400)
    state = wobbleRes.nextState

    // Brief 1-frame single-sticker flicker (R -> O) should also preserve progress
    const flippedOne: Color[] = ['O', 'W', 'G', 'B', 'W', 'O', 'Y', 'W', 'R']
    const flickerRes = evaluateAutoCaptureFrame(state, {
      rgb9: wobbledRgb,
      cells: makeCells(flippedOne),
      expectedCenter: 'W',
      dtMs: 100,
    })
    expect(flickerRes.status).toBe('moving')
    expect(flickerRes.shouldCapture).toBe(false)
    expect(flickerRes.nextState.steadyMs).toBeGreaterThan(350)
    state = flickerRes.nextState

    // Brief 1-frame 1-cell corner slip to "?" should decay gently instead of wiping to 0
    const slippedOne: (Color | null)[] = ['R', 'W', null, 'B', 'W', 'O', 'Y', 'W', 'R']
    const slipRes = evaluateAutoCaptureFrame(state, {
      rgb9: wobbledRgb,
      cells: makeCells(slippedOne),
      expectedCenter: 'W',
      dtMs: 100,
    })
    expect(slipRes.status).toBe('waiting')
    expect(slipRes.shouldCapture).toBe(false)
    expect(slipRes.nextState.steadyMs).toBeGreaterThan(250)
    state = slipRes.nextState

    // Resuming steady hold finishes capturing within a few ticks!
    let finished = false
    for (let i = 0; i < 6; i++) {
      const res = evaluateAutoCaptureFrame(state, {
        rgb9: wobbledRgb,
        cells,
        expectedCenter: 'W',
        dtMs: 100,
      })
      state = res.nextState
      if (res.shouldCapture) {
        finished = true
        break
      }
    }
    expect(finished).toBe(true)
  })

  it('resets progress immediately on genuine large cube rotation (>=2 stickers flip or huge RGB jump)', () => {
    let state = createAutoCaptureState()
    const cells = makeCells(VALID_WHITE_FACE)

    for (let i = 0; i < 5; i++) {
      state = evaluateAutoCaptureFrame(state, {
        rgb9: makeRgb9(VALID_WHITE_FACE),
        cells,
        expectedCenter: 'W',
        dtMs: 100,
      }).nextState
    }
    expect(state.steadyMs).toBe(500)

    // Rotating the cube changes 3 stickers at once -> immediate reset to 0!
    const rotatedColors: Color[] = ['G', 'Y', 'O', 'B', 'W', 'O', 'Y', 'W', 'R']
    const rotRes = evaluateAutoCaptureFrame(state, {
      rgb9: makeRgb9(rotatedColors),
      cells: makeCells(rotatedColors),
      expectedCenter: 'W',
      dtMs: 100,
    })
    expect(rotRes.status).toBe('moving')
    expect(rotRes.progress).toBe(0)
    expect(rotRes.shouldCapture).toBe(false)
    state = rotRes.nextState

    // Build back up, then simulate a huge whole-face luminance jump (> 54 RGB across all cells)
    for (let i = 0; i < 4; i++) {
      state = evaluateAutoCaptureFrame(state, {
        rgb9: makeRgb9(VALID_WHITE_FACE),
        cells,
        expectedCenter: 'W',
        dtMs: 100,
      }).nextState
    }
    const bigJumpRgb = makeRgb9(VALID_WHITE_FACE).map((p) => ({
      r: Math.max(0, p.r - 85),
      g: Math.max(0, p.g - 85),
      b: Math.max(0, p.b - 85),
    }))
    const jumpRes = evaluateAutoCaptureFrame(state, {
      rgb9: bigJumpRgb,
      cells,
      expectedCenter: 'W',
      dtMs: 100,
    })
    expect(jumpRes.status).toBe('moving')
    expect(jumpRes.progress).toBe(0)
    expect(jumpRes.shouldCapture).toBe(false)
  })

  it('blocks capture during post-face cooldown and softly decays on a brief low-confidence flicker', () => {
    let state = createAutoCaptureState()
    const cells = makeCells(VALID_WHITE_FACE)

    // Cooldown must always keep progress at 0
    const cdRes = evaluateAutoCaptureFrame(state, {
      rgb9: makeRgb9(VALID_WHITE_FACE),
      cells,
      expectedCenter: 'W',
      dtMs: 100,
      cooldownActive: true,
    })
    expect(cdRes.status).toBe('cooldown')
    expect(cdRes.progress).toBe(0)
    expect(cdRes.shouldCapture).toBe(false)

    // Hold steady for 500ms (5 ticks)
    for (let i = 0; i < 5; i++) {
      state = evaluateAutoCaptureFrame(state, {
        rgb9: makeRgb9(VALID_WHITE_FACE),
        cells,
        expectedCenter: 'W',
        dtMs: 100,
      }).nextState
    }
    expect(state.steadyMs).toBe(500)

    // Single ambiguous frame decays steadyMs gently instead of wiping all progress
    const lowConfCells = makeCells(VALID_WHITE_FACE, 0.03, 36)
    const flickerRes = evaluateAutoCaptureFrame(state, {
      rgb9: makeRgb9(VALID_WHITE_FACE),
      cells: lowConfCells,
      expectedCenter: 'W',
      dtMs: 100,
    })
    expect(flickerRes.status).toBe('low_confidence')
    expect(flickerRes.shouldCapture).toBe(false)
    expect(flickerRes.nextState.steadyMs).toBeGreaterThan(400)
    expect(flickerRes.nextState.steadyMs).toBeLessThan(500)
  })
})
