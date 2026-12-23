import { describe, expect, it } from 'vitest'
import {
  classifyCubeFromRgbSamples,
  classifyStickerRelative,
  deltaE2000,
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

  it('classifies all 54 stickers accurately across warm tungsten, cool fluorescent, and dim indoor lighting', () => {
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
        // Add realistic per-sticker sensor noise (+/- 7 RGB levels)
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

  it('flags ambiguous blended color halfway between Red and Orange as lowConfidence', () => {
    const halfwayRedOrange: RGB = {
      r: Math.round((BASE_STICKER_RGB.R.r + BASE_STICKER_RGB.O.r) / 2),
      g: Math.round((BASE_STICKER_RGB.R.g + BASE_STICKER_RGB.O.g) / 2),
      b: Math.round((BASE_STICKER_RGB.R.b + BASE_STICKER_RGB.O.b) / 2),
    }
    const res = classifyStickerRelative(halfwayRedOrange, BASE_STICKER_RGB)
    expect(res.lowConfidence).toBe(true)
  })

  it('sampleRobustCellRgb resists bright glare dots and dark border pixels', () => {
    const w = 30
    const h = 30
    const data = new Uint8ClampedArray(w * h * 4)
    // Fill solid green sticker (26, 168, 74)
    for (let i = 0; i < w * h; i++) {
      data[i * 4] = 26
      data[i * 4 + 1] = 168
      data[i * 4 + 2] = 74
      data[i * 4 + 3] = 255
    }
    // Inject a harsh specular white glare spot on 10% of pixels and black dust on 10%
    for (let y = 10; y < 14; y++) {
      for (let x = 10; x < 14; x++) {
        const idx = (y * w + x) * 4
        data[idx] = 255
        data[idx + 1] = 255
        data[idx + 2] = 255
      }
    }
    for (let y = 18; y < 21; y++) {
      for (let x = 18; x < 21; x++) {
        const idx = (y * w + x) * 4
        data[idx] = 5
        data[idx + 1] = 5
        data[idx + 2] = 5
      }
    }

    const sampled = sampleRobustCellRgb(data, w, h, 15, 15, 8)
    expect(Math.abs(sampled.r - 26)).toBeLessThanOrEqual(8)
    expect(Math.abs(sampled.g - 168)).toBeLessThanOrEqual(8)
    expect(Math.abs(sampled.b - 74)).toBeLessThanOrEqual(8)
  })
})
