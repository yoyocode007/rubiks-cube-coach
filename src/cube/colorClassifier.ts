import {
  ALL_COLORS,
  ALL_FACES,
  FACE_CENTER_INDEX,
  FACE_OFFSET,
  type Color,
  type Face,
} from './types'

export interface RGB {
  r: number
  g: number
  b: number
}

export interface Lab {
  L: number
  a: number
  b: number
}

export interface StickerClassification {
  color: Color
  confidence: number // 0..1 (higher = clearer separation from 2nd best match)
  deltaE: number
  secondDeltaE: number
  lowConfidence: boolean
}

export interface CubeClassificationResult {
  stickers: Color[]
  details: StickerClassification[]
  lowConfidenceIndices: number[]
}

/**
 * Convert sRGB (0..255) to CIE L*a*b* (D65 illuminant).
 */
export function rgbToLab(rgb: RGB): Lab {
  const srgbToLinear = (v: number): number => {
    const n = Math.max(0, Math.min(255, v)) / 255
    return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4)
  }

  const r = srgbToLinear(rgb.r)
  const g = srgbToLinear(rgb.g)
  const b = srgbToLinear(rgb.b)

  // sRGB -> XYZ (D65)
  const x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047
  const y = (r * 0.2126729 + g * 0.7151522 + b * 0.072175) / 1.0
  const z = (r * 0.0193339 + g * 0.119192 + b * 0.9503041) / 1.08883

  const f = (t: number): number =>
    t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116

  const fx = f(x)
  const fy = f(y)
  const fz = f(z)

  return {
    L: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  }
}

/**
 * Full CIEDE2000 perceptual color difference formula.
 * Far more accurate than Euclidean RGB or CIE76 for distinguishing Red vs. Orange
 * and White vs. Yellow under uneven indoor lighting.
 */
export function deltaE2000(lab1: Lab, lab2: Lab): number {
  const deg2rad = (d: number) => (d * Math.PI) / 180
  const rad2deg = (r: number) => (r * 180) / Math.PI

  const C1 = Math.hypot(lab1.a, lab1.b)
  const C2 = Math.hypot(lab2.a, lab2.b)
  const Cbar = (C1 + C2) / 2
  const Cbar7 = Math.pow(Cbar, 7)
  const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + Math.pow(25, 7))))

  const a1p = (1 + G) * lab1.a
  const a2p = (1 + G) * lab2.a
  const C1p = Math.hypot(a1p, lab1.b)
  const C2p = Math.hypot(a2p, lab2.b)

  const hPrime = (b: number, ap: number): number => {
    if (b === 0 && ap === 0) return 0
    const deg = rad2deg(Math.atan2(b, ap))
    return deg >= 0 ? deg : deg + 360
  }

  const h1p = hPrime(lab1.b, a1p)
  const h2p = hPrime(lab2.b, a2p)

  const dLp = lab2.L - lab1.L
  const dCp = C2p - C1p

  let dhp = 0
  if (C1p * C2p !== 0) {
    const diff = h2p - h1p
    if (Math.abs(diff) <= 180) dhp = diff
    else if (diff > 180) dhp = diff - 360
    else dhp = diff + 360
  }

  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(deg2rad(dhp / 2))

  const Lbarp = (lab1.L + lab2.L) / 2
  const Cbarp = (C1p + C2p) / 2

  let hbarp = h1p + h2p
  if (C1p * C2p === 0) {
    hbarp = h1p + h2p
  } else if (Math.abs(h1p - h2p) <= 180) {
    hbarp = (h1p + h2p) / 2
  } else if (h1p + h2p < 360) {
    hbarp = (h1p + h2p + 360) / 2
  } else {
    hbarp = (h1p + h2p - 360) / 2
  }

  const T =
    1 -
    0.17 * Math.cos(deg2rad(hbarp - 30)) +
    0.24 * Math.cos(deg2rad(2 * hbarp)) +
    0.32 * Math.cos(deg2rad(3 * hbarp + 6)) -
    0.2 * Math.cos(deg2rad(4 * hbarp - 63))

  const dTheta = 30 * Math.exp(-Math.pow((hbarp - 275) / 25, 2))
  const Cbarp7 = Math.pow(Cbarp, 7)
  const RC = 2 * Math.sqrt(Cbarp7 / (Cbarp7 + Math.pow(25, 7)))
  const LbarpMinus50Sq = Math.pow(Lbarp - 50, 2)
  const SL = 1 + (0.015 * LbarpMinus50Sq) / Math.sqrt(20 + LbarpMinus50Sq)
  const SC = 1 + 0.045 * Cbarp
  const SH = 1 + 0.015 * Cbarp * T
  const RT = -Math.sin(deg2rad(2 * dTheta)) * RC

  const termL = dLp / SL
  const termC = dCp / SC
  const termH = dHp / SH

  return Math.sqrt(termL * termL + termC * termC + termH * termH + RT * termC * termH)
}

/**
 * Normalize a Lab sample relative to the scanned White center tile so warm
 * tungsten/yellow room lighting or cool blue shade shifts don't confuse
 * White vs. Yellow or Red vs. Orange.
 */
function adaptLabToWhitePoint(lab: Lab, whiteCenterLab: Lab): Lab {
  return {
    L: lab.L,
    a: lab.a - whiteCenterLab.a * 0.7,
    b: lab.b - whiteCenterLab.b * 0.7,
  }
}

/**
 * Classify a single RGB sticker relative to the 6 scanned center RGB prototypes.
 */
export function classifyStickerRelative(
  sampleRgb: RGB,
  centerPrototypes: Record<Color, RGB>,
): StickerClassification {
  const whiteRawLab = rgbToLab(centerPrototypes.W)
  const sampleLab = adaptLabToWhitePoint(rgbToLab(sampleRgb), whiteRawLab)

  let bestColor: Color = 'W'
  let bestDist = Infinity
  let secondDist = Infinity

  for (const color of ALL_COLORS) {
    const protoLab = adaptLabToWhitePoint(rgbToLab(centerPrototypes[color]), whiteRawLab)
    const dist = deltaE2000(sampleLab, protoLab)
    if (dist < bestDist) {
      secondDist = bestDist
      bestDist = dist
      bestColor = color
    } else if (dist < secondDist) {
      secondDist = dist
    }
  }

  const margin = Math.max(0, secondDist - bestDist)
  const confidence = secondDist > 0 ? Math.min(1, margin / (secondDist + 2)) : 1

  return {
    color: bestColor,
    confidence,
    deltaE: bestDist,
    secondDeltaE: secondDist,
    lowConfidence: confidence < 0.22 || bestDist > 26,
  }
}

/**
 * Classify all 54 scanned RGB samples using the 6 face center tiles as
 * live lighting-calibrated anchors.
 *
 * `faceCenterColors` specifies which known color corresponds to each scanned face's
 * center tile (e.g. guided scan: U=Y, R=O, F=G, D=W, L=R, B=B).
 */
export function classifyCubeFromRgbSamples(
  samples54: readonly RGB[],
  faceCenterColors: Record<Face, Color>,
): CubeClassificationResult {
  if (samples54.length !== 54) {
    throw new Error(`Expected 54 RGB samples, got ${samples54.length}`)
  }

  const centerPrototypes = {} as Record<Color, RGB>
  for (const face of ALL_FACES) {
    const color = faceCenterColors[face]
    centerPrototypes[color] = samples54[FACE_CENTER_INDEX[face]]
  }

  const stickers: Color[] = new Array(54)
  const details: StickerClassification[] = new Array(54)
  const lowConfidenceIndices: number[] = []

  const centerIndexSet = new Set<number>(ALL_FACES.map((f) => FACE_CENTER_INDEX[f]))

  for (let i = 0; i < 54; i++) {
    if (centerIndexSet.has(i)) {
      const face = ALL_FACES.find((f) => FACE_CENTER_INDEX[f] === i)!
      const knownColor = faceCenterColors[face]
      stickers[i] = knownColor
      details[i] = {
        color: knownColor,
        confidence: 1,
        deltaE: 0,
        secondDeltaE: 100,
        lowConfidence: false,
      }
      continue
    }

    const res = classifyStickerRelative(samples54[i], centerPrototypes)
    stickers[i] = res.color
    details[i] = res
    if (res.lowConfidence) {
      lowConfidenceIndices.push(i)
    }
  }

  return {
    stickers,
    details,
    lowConfidenceIndices,
  }
}

/**
 * Reference Lab prototypes for quick live camera preview BEFORE all 6 centers
 * have been captured. Once all 6 centers are captured, always prefer
 * `classifyCubeFromRgbSamples` for lighting-resilient classification!
 */
const DEFAULT_PREVIEW_PROTOTYPES: Record<Color, RGB> = {
  W: { r: 235, g: 238, b: 242 },
  Y: { r: 242, g: 212, b: 36 },
  G: { r: 24, g: 168, b: 78 },
  B: { r: 30, g: 92, b: 214 },
  R: { r: 205, g: 36, b: 42 },
  O: { r: 242, g: 122, b: 28 },
}

export function classifyPreviewSticker(
  sampleRgb: RGB,
  partialCenters?: Partial<Record<Color, RGB>>,
): Color {
  const merged: Record<Color, RGB> = {
    ...DEFAULT_PREVIEW_PROTOTYPES,
    ...partialCenters,
  }
  return classifyStickerRelative(sampleRgb, merged).color
}

/**
 * Sample median/trimmed-mean RGB from a square cell patch of ImageData
 * to reject specular glare spots and black plastic borders.
 */
export function sampleRobustCellRgb(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
): RGB {
  const rs: number[] = []
  const gs: number[] = []
  const bs: number[] = []

  const x0 = Math.max(0, Math.floor(cx - radius))
  const x1 = Math.min(width - 1, Math.ceil(cx + radius))
  const y0 = Math.max(0, Math.floor(cy - radius))
  const y1 = Math.min(height - 1, Math.ceil(cy + radius))
  const step = Math.max(1, Math.floor(radius / 5))

  for (let y = y0; y <= y1; y += step) {
    for (let x = x0; x <= x1; x += step) {
      const idx = (y * width + x) * 4
      rs.push(data[idx])
      gs.push(data[idx + 1])
      bs.push(data[idx + 2])
    }
  }

  if (rs.length === 0) return { r: 128, g: 128, b: 128 }

  const trimmedMean = (arr: number[]): number => {
    arr.sort((a, b) => a - b)
    const cut = Math.floor(arr.length * 0.2)
    const slice = arr.slice(cut, Math.max(cut + 1, arr.length - cut))
    const sum = slice.reduce((acc, v) => acc + v, 0)
    return Math.round(sum / slice.length)
  }

  return {
    r: trimmedMean(rs),
    g: trimmedMean(gs),
    b: trimmedMean(bs),
  }
}

export function getFaceOffsetForScan(face: Face): number {
  return FACE_OFFSET[face]
}
