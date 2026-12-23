import { describe, expect, it } from 'vitest'
import {
  classifyCubeFromRgbSamples,
  classifyLivePreviewCell,
  classifyStickerRelative,
  deltaE2000,
  medianRgbFrames,
  rgbToLab,
  sampleRobustCellRgb,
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
})
