import { describe, expect, it } from 'vitest'
import {
  classifyCubeFromRgbSamples,
  classifyLivePreviewCell,
  classifyPreviewSticker,
  classifyStickerRelative,
  deltaE2000,
  isPlausibleCalibrationSample,
  medianRgbFrames,
  rgbToLab,
  sampleRobustCellRgb,
  type PartialColorCalibration,
  type RGB,
} from '../colorClassifier'
import { createRng, createScrambledCube } from '../cubeModel'
import { ALL_COLORS, DEFAULT_FACE_COLORS, type Color } from '../types'

const BASE_STICKER_RGB: Record<Color, RGB> = {
  W: { r: 238, g: 240, b: 242 },
  Y: { r: 242, g: 210, b: 32 },
  G: { r: 26, g: 168, b: 74 },
  B: { r: 28, g: 88, b: 210 },
  R: { r: 196, g: 34, b: 38 },
  O: { r: 244, g: 118, b: 26 },
}

/**
 * Exact measured sticker RGBs from a real fluorescent stickerless speedcube (IMG_8472.jpg):
 * Neon highlighter Yellow, neon Green, and deep zero-green crimson Red.
 */
const SPEED_CUBE_RGB: Record<Color, RGB> = {
  W: { r: 232, g: 235, b: 238 },
  Y: { r: 195, g: 237, b: 14 },
  G: { r: 85, g: 224, b: 35 },
  B: { r: 22, g: 84, b: 205 },
  R: { r: 176, g: 2, b: 22 },
  O: { r: 242, g: 88, b: 20 },
}

const IMG_8472_RED_FACE_RGB: readonly RGB[] = [
  { r: 197, g: 233, b: 21 }, // TL Yellow
  { r: 192, g: 241, b: 8 }, // TM Yellow
  { r: 85, g: 224, b: 35 }, // TR Green
  { r: 178, g: 1, b: 22 }, // ML Red
  { r: 189, g: 0, b: 22 }, // MC Red (center)
  { r: 167, g: 4, b: 28 }, // MR Red
  { r: 172, g: 0, b: 19 }, // BL Red
  { r: 172, g: 0, b: 20 }, // BM Red
  { r: 154, g: 0, b: 24 }, // BR Red
]
const IMG_8472_EXPECTED: readonly Color[] = ['Y', 'Y', 'G', 'R', 'R', 'R', 'R', 'R', 'R']

function applyLighting(
  rgb: RGB,
  rMul: number,
  gMul: number,
  bMul: number,
  jitter: [number, number, number] = [0, 0, 0],
): RGB {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
  return {
    r: clamp(rgb.r * rMul + jitter[0]),
    g: clamp(rgb.g * gMul + jitter[1]),
    b: clamp(rgb.b * bMul + jitter[2]),
  }
}

describe('CIELAB relative color classifier', () => {
  it('computes sane Lab values and zero deltaE2000 for identical colors', () => {
    const lab = rgbToLab({ r: 200, g: 60, b: 40 })
    expect(deltaE2000(lab, lab)).toBeCloseTo(0, 6)
    expect(rgbToLab({ r: 255, g: 255, b: 255 }).L).toBeCloseTo(100, 1)
    expect(rgbToLab({ r: 0, g: 0, b: 0 }).L).toBeCloseTo(0, 1)
  })

  it('classifies all 54 stickers accurately across warm tungsten, cool fluorescent, dim, and uneven per-face shadow lighting', () => {
    const lightingScenarios: { name: string; rMul: number; gMul: number; bMul: number }[] = [
      { name: 'Neutral daylight', rMul: 1.0, gMul: 1.0, bMul: 1.0 },
      { name: 'Warm indoor tungsten (yellowish cast)', rMul: 1.06, gMul: 0.94, bMul: 0.72 },
      { name: 'Cool shade / fluorescent (bluish cast)', rMul: 0.84, gMul: 0.94, bMul: 1.06 },
      { name: 'Dim living room (55% brightness)', rMul: 0.56, gMul: 0.55, bMul: 0.52 },
    ]

    const rng = createRng(777)
    const { state } = createScrambledCube(25, rng)

    for (const scenario of lightingScenarios) {
      const samples54: RGB[] = state.map((color) => {
        const j: [number, number, number] = [
          (rng() - 0.5) * 14,
          (rng() - 0.5) * 14,
          (rng() - 0.5) * 14,
        ]
        return applyLighting(BASE_STICKER_RGB[color], scenario.rMul, scenario.gMul, scenario.bMul, j)
      })

      const result = classifyCubeFromRgbSamples(samples54, DEFAULT_FACE_COLORS)
      expect(result.stickers, `Failed under ${scenario.name}`).toEqual([...state])
    }

    // Uneven face tilt lighting: U face bright overhead (1.06x), D face shaded (0.64x), side faces varied!
    const faceBrightness = [1.06, 0.88, 0.95, 0.64, 0.82, 0.78]
    const unevenSamples: RGB[] = state.map((color, i) => {
      const mul = faceBrightness[Math.floor(i / 9)]
      return applyLighting(BASE_STICKER_RGB[color], mul * 1.03, mul * 0.96, mul * 0.82)
    })
    const unevenResult = classifyCubeFromRgbSamples(unevenSamples, DEFAULT_FACE_COLORS)
    expect(unevenResult.stickers).toEqual([...state])
  })

  it('accurately classifies all 9 stickers from real fluorescent speedcube IMG_8472.jpg (Red vs Orange & Yellow vs Green)', () => {
    // 1. Before any faces are scanned
    const freshPred = IMG_8472_RED_FACE_RGB.map((rgb) => classifyLivePreviewCell(rgb).color)
    expect(freshPred).toEqual(IMG_8472_EXPECTED)

    // 2. Mid-scan on Face 4 (Red) after scanning Green, neon Orange, and Blue
    const midScanCal: PartialColorCalibration = {
      G: [SPEED_CUBE_RGB.G],
      O: [SPEED_CUBE_RGB.O],
      B: [SPEED_CUBE_RGB.B],
    }
    const midScanPred = IMG_8472_RED_FACE_RGB.map(
      (rgb) => classifyLivePreviewCell(rgb, midScanCal).color,
    )
    expect(midScanPred).toEqual(IMG_8472_EXPECTED)

    // 3. Even if Orange was red-shifted under warm indoor bulbs!
    const redShiftedOrangeCal: PartialColorCalibration = {
      G: [SPEED_CUBE_RGB.G],
      O: [{ r: 225, g: 62, b: 18 }],
      B: [SPEED_CUBE_RGB.B],
    }
    const warmPred = IMG_8472_RED_FACE_RGB.map(
      (rgb) => classifyLivePreviewCell(rgb, redShiftedOrangeCal).color,
    )
    expect(warmPred).toEqual(IMG_8472_EXPECTED)
  })

  it('classifies all 54 stickers of a fluorescent stickerless speedcube cleanly across lighting shifts', () => {
    const rng = createRng(2026)
    const { state } = createScrambledCube(24, rng)
    const faceTilt = [1.04, 0.92, 0.98, 0.72, 0.88, 0.84]

    const samples54: RGB[] = state.map((color, idx) => {
      const mul = faceTilt[Math.floor(idx / 9)]
      const j: [number, number, number] = [
        (rng() - 0.5) * 12,
        (rng() - 0.5) * 12,
        (rng() - 0.5) * 12,
      ]
      return applyLighting(SPEED_CUBE_RGB[color], mul * 1.02, mul * 0.98, mul * 0.88, j)
    })

    const res = classifyCubeFromRgbSamples(samples54, DEFAULT_FACE_COLORS)
    expect(res.stickers).toEqual([...state])
  })

  it('strictly locks manualOverrides and uses them as extra calibration prototypes across the cube', () => {
    const rng = createRng(314)
    const { state } = createScrambledCube(20, rng)

    // Simulate a very tricky greenish-yellow sticker shade that would normally look closer to Green
    const trickyYellow: RGB = { r: 148, g: 228, b: 28 }
    const samples54: RGB[] = state.map((c) => ({ ...SPEED_CUBE_RGB[c] }))

    // Apply the tricky shade to two non-center Yellow stickers
    const yellowIndices = state
      .map((c, idx) => (c === 'Y' && idx % 9 !== 4 ? idx : -1))
      .filter((idx) => idx >= 0)
    expect(yellowIndices.length).toBeGreaterThanOrEqual(2)

    const [firstIdx, secondIdx] = yellowIndices
    samples54[firstIdx] = trickyYellow
    samples54[secondIdx] = { r: 152, g: 230, b: 26 }

    // User manually overrides ONLY the first tricky sticker to Yellow
    const res = classifyCubeFromRgbSamples(samples54, DEFAULT_FACE_COLORS, {
      manualOverrides: { [firstIdx]: 'Y' },
    })

    // 1. Overridden sticker stays strictly locked as 'Y' with full confidence
    expect(res.stickers[firstIdx]).toBe('Y')
    expect(res.details[firstIdx].confidence).toBe(1)
    expect(res.lowConfidenceIndices).not.toContain(firstIdx)

    // 2. Learning from that override also classifies the second tricky sticker accurately as 'Y'!
    expect(res.stickers[secondIdx]).toBe('Y')
    expect(res.stickers).toEqual([...state])

    // 3. Live preview learning: adding that single override RGB to PartialColorCalibration fixes live preview too!
    const learnedCal: PartialColorCalibration = {
      G: [SPEED_CUBE_RGB.G],
      Y: [trickyYellow],
    }
    expect(classifyPreviewSticker({ r: 152, g: 230, b: 26 }, learnedCal)).toBe('Y')
    expect(classifyPreviewSticker(SPEED_CUBE_RGB.G, learnedCal)).toBe('G')
  })

  it('clearly separates Red vs Orange and White vs Yellow under warm lighting', () => {
    const warmCenters = {} as Record<Color, RGB>
    for (const c of ALL_COLORS) {
      warmCenters[c] = applyLighting(BASE_STICKER_RGB[c], 1.05, 0.92, 0.68)
    }

    const warmWhiteSample = applyLighting(BASE_STICKER_RGB.W, 1.04, 0.91, 0.66)
    const warmYellowSample = applyLighting(BASE_STICKER_RGB.Y, 1.05, 0.93, 0.69)
    const warmRedSample = applyLighting(BASE_STICKER_RGB.R, 1.04, 0.90, 0.68)
    const warmOrangeSample = applyLighting(BASE_STICKER_RGB.O, 1.06, 0.93, 0.67)

    expect(classifyStickerRelative(warmWhiteSample, warmCenters).color).toBe('W')
    expect(classifyStickerRelative(warmYellowSample, warmCenters).color).toBe('Y')
    expect(classifyStickerRelative(warmRedSample, warmCenters).color).toBe('R')
    expect(classifyStickerRelative(warmOrangeSample, warmCenters).color).toBe('O')
  })

  it('resolves a borderline Red/Orange tie cleanly via safe balanced 9-per-color assignment and flags it for review', () => {
    const rng = createRng(901)
    const { state } = createScrambledCube(20, rng)
    const samples54: RGB[] = state.map((c) => ({ ...BASE_STICKER_RGB[c] }))

    // Find a non-center Red sticker and push it slightly toward Orange so unconstrained argmin picks Orange (9 O, 7 R)
    const targetRedIdx = state.findIndex((c, idx) => c === 'R' && idx % 9 !== 4)
    expect(targetRedIdx).toBeGreaterThanOrEqual(0)
    samples54[targetRedIdx] = { r: 228, g: 84, b: 30 }

    const res = classifyCubeFromRgbSamples(samples54, DEFAULT_FACE_COLORS)
    expect(res.stickers[targetRedIdx]).toBe('R')
    expect(res.stickers).toEqual([...state])
    expect(res.lowConfidenceIndices).toContain(targetRedIdx)
  })

  it('flags ambiguous blended color halfway between Red and Orange as lowConfidence', () => {
    const halfwayRedOrange: RGB = {
      r: Math.round((BASE_STICKER_RGB.R.r + BASE_STICKER_RGB.O.r) / 2),
      g: Math.round((BASE_STICKER_RGB.R.g + BASE_STICKER_RGB.O.g) / 2),
      b: Math.round((BASE_STICKER_RGB.R.b + BASE_STICKER_RGB.O.b) / 2),
    }
    const res = classifyStickerRelative(halfwayRedOrange, BASE_STICKER_RGB)
    expect(res.lowConfidence).toBe(true)
  })

  it('classifyLivePreviewCell returns null (?) on dark shadows and dull gray backgrounds instead of guessing random colors', () => {
    expect(classifyLivePreviewCell({ r: 12, g: 14, b: 16 }).color).toBeNull()
    expect(classifyLivePreviewCell({ r: 78, g: 80, b: 84 }).color).toBeNull()
    expect(classifyLivePreviewCell(BASE_STICKER_RGB.G).color).toBe('G')
    expect(classifyLivePreviewCell(BASE_STICKER_RGB.Y).color).toBe('Y')
  })

  it('sampleRobustCellRgb resists bright glare dots AND heavy 35% black plastic borders', () => {
    const w = 30
    const h = 30
    const data = new Uint8ClampedArray(w * h * 4)
    // Fill solid orange sticker (244, 118, 26)
    for (let i = 0; i < w * h; i++) {
      data[i * 4] = 244
      data[i * 4 + 1] = 118
      data[i * 4 + 2] = 26
      data[i * 4 + 3] = 255
    }
    // Inject harsh specular white glare spot
    for (let y = 10; y < 14; y++) {
      for (let x = 10; x < 14; x++) {
        const idx = (y * w + x) * 4
        data[idx] = 255
        data[idx + 1] = 255
        data[idx + 2] = 255
      }
    }
    // Inject heavy black plastic cube border covering ~35% of the sampling square!
    for (let y = 7; y <= 23; y++) {
      for (let x = 7; x <= 12; x++) {
        const idx = (y * w + x) * 4
        data[idx] = 8
        data[idx + 1] = 8
        data[idx + 2] = 8
      }
    }

    const sampled = sampleRobustCellRgb(data, w, h, 15, 15, 8)
    expect(Math.abs(sampled.r - 244)).toBeLessThanOrEqual(8)
    expect(Math.abs(sampled.g - 118)).toBeLessThanOrEqual(8)
    expect(Math.abs(sampled.b - 26)).toBeLessThanOrEqual(8)
  })

  it('medianRgbFrames rejects single-frame hand-wobble spikes cleanly', () => {
    const clean: RGB = { r: 26, g: 168, b: 74 }
    const spike: RGB = { r: 220, g: 40, b: 30 }
    const med = medianRgbFrames([[clean], [spike], [clean]])
    expect(med[0]).toEqual(clean)
  })

  it('recognizes warm tungsten indoor White (not Yellow) on Face 1 before any calibration', () => {
    const warmIndoorWhite: RGB = { r: 222, g: 204, b: 164 }
    const dimWarmWhite: RGB = { r: 168, g: 152, b: 124 }
    expect(classifyLivePreviewCell(warmIndoorWhite).color).toBe('W')
    expect(classifyLivePreviewCell(dimWarmWhite).color).toBe('W')
    // True yellow under the same warm room still classifies as Yellow!
    const warmYellow = applyLighting(BASE_STICKER_RGB.Y, 1.0, 0.92, 0.72)
    expect(classifyLivePreviewCell(warmYellow).color).toBe('Y')
  })

  it('uses White-first calibration to adapt unscanned defaults to dim warm indoor rooms', () => {
    // Dim warm room (~68% brightness, warm bulb cast)
    const dimWarm = (rgb: RGB) => applyLighting(rgb, 0.72, 0.66, 0.56)

    // Face 1 (White) + Face 2 (Green) scanned; Yellow not scanned yet!
    const cal: PartialColorCalibration = {
      W: [dimWarm(SPEED_CUBE_RGB.W)],
      G: [dimWarm(SPEED_CUBE_RGB.G)],
    }

    expect(classifyLivePreviewCell(dimWarm(SPEED_CUBE_RGB.W), cal).color).toBe('W')
    expect(classifyLivePreviewCell(dimWarm(SPEED_CUBE_RGB.G), cal).color).toBe('G')
    expect(classifyLivePreviewCell(dimWarm(SPEED_CUBE_RGB.Y), cal).color).toBe('Y')
    expect(classifyLivePreviewCell(dimWarm(SPEED_CUBE_RGB.R), cal).color).toBe('R')
    expect(classifyLivePreviewCell(dimWarm(SPEED_CUBE_RGB.O), cal).color).toBe('O')
    expect(classifyLivePreviewCell(dimWarm(SPEED_CUBE_RGB.B), cal).color).toBe('B')
  })

  it('sampleRobustCellRgb rejects overhead glossy lamp sheen washout on red stickers', () => {
    const w = 30
    const h = 30
    const data = new Uint8ClampedArray(w * h * 4)
    // Solid crimson red sticker (186, 16, 28)
    for (let i = 0; i < w * h; i++) {
      data[i * 4] = 186
      data[i * 4 + 1] = 16
      data[i * 4 + 2] = 28
      data[i * 4 + 3] = 255
    }
    // Overhead glossy sheen band (bright, desaturated pinkish-white reflection across ~35% of the cell)
    for (let y = 7; y <= 12; y++) {
      for (let x = 7; x <= 23; x++) {
        const idx = (y * w + x) * 4
        data[idx] = 238
        data[idx + 1] = 172
        data[idx + 2] = 178
      }
    }

    const sampled = sampleRobustCellRgb(data, w, h, 15, 15, 8)
    expect(classifyLivePreviewCell(sampled).color).toBe('R')
    expect(sampled.g).toBeLessThan(40)
  })

  it('handles per-face iPad auto-white-balance color temperature drift across all 54 stickers', () => {
    const rng = createRng(404)
    const { state } = createScrambledCube(22, rng)
    // Each face gets a different iPad AWB color shift (warm on blue face, cool on orange/red, dimmer on green)
    const faceAwb: [number, number, number][] = [
      [0.98, 0.96, 0.90], // U (Yellow)
      [0.94, 0.95, 1.04], // R (Red - iPad cools scene slightly)
      [0.86, 0.90, 0.88], // F (Green - slightly dimmer)
      [1.04, 0.98, 0.84], // D (White - warm bulb)
      [0.96, 0.92, 0.94], // L (Orange)
      [1.06, 0.98, 0.88], // B (Blue - iPad warms scene slightly)
    ]

    const samples54: RGB[] = state.map((color, idx) => {
      const [rm, gm, bm] = faceAwb[Math.floor(idx / 9)]
      const j: [number, number, number] = [
        (rng() - 0.5) * 10,
        (rng() - 0.5) * 10,
        (rng() - 0.5) * 10,
      ]
      return applyLighting(SPEED_CUBE_RGB[color], rm, gm, bm, j)
    })

    const res = classifyCubeFromRgbSamples(samples54, DEFAULT_FACE_COLORS)
    expect(res.stickers).toEqual([...state])
  })

  it('classifies all 9 stickers from real iPad photo IMG_8476.jpeg (warm Red, Orange, Blue) 9/9 accurately', () => {
    const img8476Rgb: readonly RGB[] = [
      { r: 217, g: 33, b: 1 }, // TL Red
      { r: 230, g: 42, b: 3 }, // TM Red
      { r: 158, g: 9, b: 6 }, // TR Red
      { r: 252, g: 105, b: 7 }, // ML Orange
      { r: 203, g: 40, b: 4 }, // MC Red
      { r: 198, g: 68, b: 4 }, // MR Orange
      { r: 1, g: 91, b: 184 }, // BL Blue
      { r: 161, g: 53, b: 31 }, // BM Red
      { r: 6, g: 62, b: 120 }, // BR Blue
    ]
    const expected: readonly Color[] = ['R', 'R', 'R', 'O', 'R', 'O', 'B', 'R', 'B']
    expect(img8476Rgb.map((rgb) => classifyLivePreviewCell(rgb).color)).toEqual(expected)
  })

  it('rejects impossible cross-hue calibration samples so a bad snap or manual override can never turn later Red/Orange faces into Blue', () => {
    // Red/Orange pixels must NEVER be accepted as Blue or White calibration prototypes!
    expect(isPlausibleCalibrationSample('B', { r: 217, g: 33, b: 1 })).toBe(false)
    expect(isPlausibleCalibrationSample('B', { r: 252, g: 105, b: 7 })).toBe(false)
    expect(isPlausibleCalibrationSample('W', { r: 252, g: 105, b: 7 })).toBe(false)
    expect(isPlausibleCalibrationSample('B', { r: 1, g: 91, b: 184 })).toBe(true)
    expect(isPlausibleCalibrationSample('W', { r: 222, g: 204, b: 164 })).toBe(true)

    const poisonedCal: PartialColorCalibration = {
      W: [{ r: 252, g: 105, b: 7 }], // accidentally poisoned with Orange
      B: [
        { r: 217, g: 33, b: 1 }, // accidentally poisoned with Red
        { r: 252, g: 105, b: 7 }, // accidentally poisoned with Orange
      ],
      O: [{ r: 1, g: 91, b: 184 }], // accidentally poisoned with Blue
    }

    const img8476Rgb: readonly RGB[] = [
      { r: 217, g: 33, b: 1 },
      { r: 230, g: 42, b: 3 },
      { r: 158, g: 9, b: 6 },
      { r: 252, g: 105, b: 7 },
      { r: 203, g: 40, b: 4 },
      { r: 198, g: 68, b: 4 },
      { r: 1, g: 91, b: 184 },
      { r: 161, g: 53, b: 31 },
      { r: 6, g: 62, b: 120 },
    ]
    const expected: readonly Color[] = ['R', 'R', 'R', 'O', 'R', 'O', 'B', 'R', 'B']
    expect(img8476Rgb.map((rgb) => classifyLivePreviewCell(rgb, poisonedCal).color)).toEqual(
      expected,
    )
  })
})


