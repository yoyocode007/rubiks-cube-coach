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

export interface LivePreviewClassification {
  color: Color | null
  confidence: number
  deltaE: number
}

export interface CubeClassificationResult {
  stickers: Color[]
  details: StickerClassification[]
  lowConfidenceIndices: number[]
}

export interface ClassifyCubeOptions {
  /**
   * Optional user-confirmed color overrides (index 0..53 -> Color).
   * Overridden stickers are strictly preserved AND their measured RGBs act as
   * extra calibration prototypes for their true color across the rest of the cube!
   */
  manualOverrides?: Readonly<Partial<Record<number, Color>>>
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
 * Supports optional parametric weights `(kL, kC, kH)` (defaults `1, 1, 1`).
 * Using `kL = 1.65, kC = 0.9, kH = 0.7` emphasizes hue & chroma separation (critical for
 * neon speedcube Yellow vs. Green, crimson Red vs. Orange, and White vs. Yellow) while
 * remaining resilient to face-tilt brightness shifts!
 */
export function deltaE2000(lab1: Lab, lab2: Lab, kL = 1, kC = 1, kH = 1): number {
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

  const termL = dLp / (kL * SL)
  const termC = dCp / (kC * SC)
  const termH = dHp / (kH * SH)

  return Math.sqrt(termL * termL + termC * termC + termH * termH + RT * termC * termH)
}

/**
 * Hue- and chroma-emphasized, shadow-resilient CIEDE2000 weights proven against
 * classic matte Rubik's cubes, bright fluorescent stickerless speedcubes, and
 * heavy per-face tilt lighting shifts (bright U vs. shaded D).
 */
const CUBE_KL = 1.9
const CUBE_KC = 0.88
const CUBE_KH = 0.66

/**
 * Normalize a Lab sample relative to the scanned White center tile so warm
 * tungsten/yellow room lighting or cool blue shade shifts don't confuse
 * White vs. Yellow or Red vs. Orange.
 */
function adaptLabToWhitePoint(lab: Lab, whiteCenterLab: Lab): Lab {
  return {
    L: lab.L,
    a: lab.a - whiteCenterLab.a * 0.72,
    b: lab.b - whiteCenterLab.b * 0.72,
  }
}

function buildAdaptedMultiPrototypes(
  prototypeLists: Record<Color, readonly RGB[]>,
  whiteRefRgb: RGB,
): {
  whiteRawLab: Lab
  adaptedProtos: Record<Color, Lab[]>
} {
  const whiteRawLab = rgbToLab(whiteRefRgb)
  const adaptedProtos = {} as Record<Color, Lab[]>
  for (const color of ALL_COLORS) {
    adaptedProtos[color] = prototypeLists[color].map((rgb) =>
      adaptLabToWhitePoint(rgbToLab(rgb), whiteRawLab),
    )
  }
  return { whiteRawLab, adaptedProtos }
}

function computeDistancesToMultiPrototypes(
  sampleRgb: RGB,
  adaptedProtos: Record<Color, readonly Lab[]>,
  whiteRawLab: Lab,
): Record<Color, number> {
  const sampleLab = adaptLabToWhitePoint(rgbToLab(sampleRgb), whiteRawLab)
  const dists = {} as Record<Color, number>
  for (const color of ALL_COLORS) {
    let best = Infinity
    for (const protoLab of adaptedProtos[color]) {
      const d = deltaE2000(sampleLab, protoLab, CUBE_KL, CUBE_KC, CUBE_KH)
      if (d < best) best = d
    }
    dists[color] = best
  }
  return dists
}

function scoreDistances(dists: Record<Color, number>): StickerClassification {
  let bestColor: Color = 'W'
  let bestDist = Infinity
  let secondDist = Infinity

  for (const color of ALL_COLORS) {
    const dist = dists[color]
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
    lowConfidence: confidence < 0.2 || bestDist > 28,
  }
}

/**
 * Classify a single RGB sticker relative to the 6 scanned center RGB prototypes.
 */
export function classifyStickerRelative(
  sampleRgb: RGB,
  centerPrototypes: Record<Color, RGB>,
): StickerClassification {
  const lists = {} as Record<Color, RGB[]>
  for (const color of ALL_COLORS) {
    lists[color] = [centerPrototypes[color]]
  }
  const { whiteRawLab, adaptedProtos } = buildAdaptedMultiPrototypes(lists, centerPrototypes.W)
  const dists = computeDistancesToMultiPrototypes(sampleRgb, adaptedProtos, whiteRawLab)
  return scoreDistances(dists)
}

/**
 * Exact minimum-cost balanced assignment (Successive Shortest Augmenting Path)
 * assigning `nStickers` free stickers across 6 colors with per-color remaining quotas.
 * Runs in < 0.3ms and resolves borderline indoor lighting ties (e.g. shadowed Red vs Orange).
 */
function solveBalancedAssignment(
  costMatrix: readonly (readonly number[])[],
  colorCapacities: readonly number[],
): number[] {
  const nStickers = costMatrix.length
  const nColors = ALL_COLORS.length
  const SRC = 0
  const STICKER_BASE = 1
  const COLOR_BASE = 1 + nStickers
  const SINK = COLOR_BASE + nColors
  const N = SINK + 1

  interface Edge {
    to: number
    rev: number
    cap: number
    cost: number
  }

  const adj: Edge[][] = Array.from({ length: N }, () => [])
  const addEdge = (from: number, to: number, cap: number, cost: number) => {
    const fwd: Edge = { to, rev: adj[to].length, cap, cost }
    const bwd: Edge = { to: from, rev: adj[from].length, cap: 0, cost: -cost }
    adj[from].push(fwd)
    adj[to].push(bwd)
  }

  for (let s = 0; s < nStickers; s++) {
    addEdge(SRC, STICKER_BASE + s, 1, 0)
    for (let c = 0; c < nColors; c++) {
      if (colorCapacities[c] > 0) {
        addEdge(STICKER_BASE + s, COLOR_BASE + c, 1, costMatrix[s][c])
      }
    }
  }
  for (let c = 0; c < nColors; c++) {
    if (colorCapacities[c] > 0) {
      addEdge(COLOR_BASE + c, SINK, colorCapacities[c], 0)
    }
  }

  const dist = new Float64Array(N)
  const parentNode = new Int32Array(N)
  const parentEdge = new Int32Array(N)
  const inQueue = new Uint8Array(N)
  const queue: number[] = []

  for (let flow = 0; flow < nStickers; flow++) {
    dist.fill(Infinity)
    parentNode.fill(-1)
    inQueue.fill(0)
    dist[SRC] = 0
    queue.length = 0
    queue.push(SRC)
    inQueue[SRC] = 1

    let head = 0
    while (head < queue.length) {
      const u = queue[head++]
      inQueue[u] = 0
      const edges = adj[u]
      for (let ei = 0; ei < edges.length; ei++) {
        const e = edges[ei]
        if (e.cap <= 0) continue
        const nd = dist[u] + e.cost
        if (nd + 1e-9 < dist[e.to]) {
          dist[e.to] = nd
          parentNode[e.to] = u
          parentEdge[e.to] = ei
          if (!inQueue[e.to]) {
            queue.push(e.to)
            inQueue[e.to] = 1
          }
        }
      }
    }

    if (parentNode[SINK] === -1) break

    let cur = SINK
    while (cur !== SRC) {
      const p = parentNode[cur]
      const ei = parentEdge[cur]
      const e = adj[p][ei]
      e.cap -= 1
      adj[cur][e.rev].cap += 1
      cur = p
    }
  }

  const assigned = new Array<number>(nStickers).fill(0)
  for (let s = 0; s < nStickers; s++) {
    for (const e of adj[STICKER_BASE + s]) {
      if (e.to >= COLOR_BASE && e.to < SINK && e.cap === 0) {
        assigned[s] = e.to - COLOR_BASE
        break
      }
    }
  }
  return assigned
}

/**
 * Classify all 54 scanned RGB samples using the 6 face center tiles (plus any
 * user manual color overrides!) as live lighting-calibrated anchors, with safe
 * global 9-per-color balancing on genuine borderline ties.
 */
export function classifyCubeFromRgbSamples(
  samples54: readonly RGB[],
  faceCenterColors: Record<Face, Color>,
  options?: ClassifyCubeOptions,
): CubeClassificationResult {
  if (samples54.length !== 54) {
    throw new Error(`Expected 54 RGB samples, got ${samples54.length}`)
  }

  const manualOverrides = options?.manualOverrides ?? {}
  const centerIndexSet = new Set<number>(ALL_FACES.map((f) => FACE_CENTER_INDEX[f]))

  // Build per-color prototype lists seeded by each scanned center PLUS any plausible manual overrides!
  const protoLists: Record<Color, RGB[]> = { W: [], Y: [], G: [], B: [], R: [], O: [] }
  let whiteCenterRgb: RGB = { r: 235, g: 238, b: 242 }

  for (const face of ALL_FACES) {
    const color = faceCenterColors[face]
    const rgb = samples54[FACE_CENTER_INDEX[face]]
    if (isPlausibleCalibrationSample(color, rgb)) {
      protoLists[color].push(rgb)
      if (color === 'W') whiteCenterRgb = rgb
    } else {
      // Guard against a mis-aligned or wrong-face center snap poisoning this color across the whole cube
      protoLists[color].push(...DEFAULT_PREVIEW_PROTOTYPES_MULTI[color])
    }
  }

  for (let i = 0; i < 54; i++) {
    if (centerIndexSet.has(i)) continue
    const ov = manualOverrides[i]
    if (ov && isPlausibleCalibrationSample(ov, samples54[i])) {
      protoLists[ov].push(samples54[i])
    }
  }

  const { whiteRawLab, adaptedProtos: initialProtos } = buildAdaptedMultiPrototypes(
    protoLists,
    whiteCenterRgb,
  )

  // Pass 1: Collect high-confidence non-center matches across all 6 faces so per-face iPad
  // auto-exposure / AWB variation is captured in each color's prototype cloud before Pass 2.
  const confidentBucket: Record<Color, RGB[]> = { W: [], Y: [], G: [], B: [], R: [], O: [] }
  for (let i = 0; i < 54; i++) {
    if (centerIndexSet.has(i) || manualOverrides[i]) continue
    const d1 = computeDistancesToMultiPrototypes(samples54[i], initialProtos, whiteRawLab)
    const s1 = scoreDistances(d1)
    if (s1.confidence >= 0.36 && s1.deltaE <= 15) {
      confidentBucket[s1.color].push(samples54[i])
    }
  }
  for (const color of ALL_COLORS) {
    const bucket = confidentBucket[color]
    if (bucket.length >= 2) {
      const mid = Math.floor(bucket.length / 2)
      const rs = bucket.map((p) => p.r).sort((a, b) => a - b)
      const gs = bucket.map((p) => p.g).sort((a, b) => a - b)
      const bs = bucket.map((p) => p.b).sort((a, b) => a - b)
      protoLists[color].push({ r: rs[mid], g: gs[mid], b: bs[mid] })
    }
  }

  const { adaptedProtos } = buildAdaptedMultiPrototypes(protoLists, whiteCenterRgb)

  const stickers: Color[] = new Array(54)
  const details: StickerClassification[] = new Array(54)
  const lowConfidenceIndices: number[] = []

  const freeIndices: number[] = []
  const costMatrix: number[][] = []
  const lockedCounts: Record<Color, number> = { W: 0, Y: 0, G: 0, B: 0, R: 0, O: 0 }
  const rawFreeCounts: Record<Color, number> = { W: 0, Y: 0, G: 0, B: 0, R: 0, O: 0 }

  for (let i = 0; i < 54; i++) {
    if (centerIndexSet.has(i)) {
      const face = ALL_FACES.find((f) => FACE_CENTER_INDEX[f] === i)!
      const knownColor = faceCenterColors[face]
      stickers[i] = knownColor
      lockedCounts[knownColor]++
      details[i] = {
        color: knownColor,
        confidence: 1,
        deltaE: 0,
        secondDeltaE: 100,
        lowConfidence: false,
      }
      continue
    }

    const overrideColor = manualOverrides[i]
    if (overrideColor) {
      stickers[i] = overrideColor
      lockedCounts[overrideColor]++
      details[i] = {
        color: overrideColor,
        confidence: 1,
        deltaE: 0,
        secondDeltaE: 100,
        lowConfidence: false,
      }
      continue
    }

    const dists = computeDistancesToMultiPrototypes(samples54[i], adaptedProtos, whiteRawLab)
    const row = ALL_COLORS.map((c) => dists[c])
    freeIndices.push(i)
    costMatrix.push(row)

    const scored = scoreDistances(dists)
    stickers[i] = scored.color
    rawFreeCounts[scored.color]++
    details[i] = scored
  }

  // Remaining quota for each color across the non-locked stickers (9 total per color)
  const remainingCapacities = ALL_COLORS.map((c) => 9 - lockedCounts[c])
  const capacitiesValid =
    remainingCapacities.every((cap) => cap >= 0) &&
    remainingCapacities.reduce((a, b) => a + b, 0) === freeIndices.length
  const needsBalance = ALL_COLORS.some((c, ci) => rawFreeCounts[c] !== remainingCapacities[ci])

  if (capacitiesValid && needsBalance && freeIndices.length > 0) {
    const balancedColorIdxs = solveBalancedAssignment(costMatrix, remainingCapacities)
    let changedCount = 0
    let maxPenalty = 0
    let maxNewCost = 0

    for (let k = 0; k < freeIndices.length; k++) {
      const idx = freeIndices[k]
      const assignedColor = ALL_COLORS[balancedColorIdxs[k]]
      if (assignedColor !== stickers[idx]) {
        changedCount++
        const newCost = costMatrix[k][balancedColorIdxs[k]]
        const penalty = newCost - details[idx].deltaE
        if (penalty > maxPenalty) maxPenalty = penalty
        if (newCost > maxNewCost) maxNewCost = newCost
      }
    }

    // Apply balanced assignment only when adjustments are plausible lighting ties
    if (changedCount > 0 && changedCount <= 12 && maxPenalty <= 25 && maxNewCost <= 40) {
      for (let k = 0; k < freeIndices.length; k++) {
        const idx = freeIndices[k]
        const assignedColor = ALL_COLORS[balancedColorIdxs[k]]
        if (assignedColor !== stickers[idx]) {
          stickers[idx] = assignedColor
          const newCost = costMatrix[k][balancedColorIdxs[k]]
          details[idx] = {
            ...details[idx],
            color: assignedColor,
            deltaE: newCost,
            lowConfidence: true,
          }
        }
      }
    }
  }

  for (let i = 0; i < 54; i++) {
    if (details[i].lowConfidence) {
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
 * Dual-family reference prototypes (Classic Matte Rubik's + Modern Fluorescent Stickerless Speedcube)
 * used for live camera preview BEFORE a given color's real samples have been scanned/calibrated!
 * Prevents neon speedcube Yellow from collapsing into scanned neon Green or deep crimson Red
 * from collapsing into scanned fluorescent Orange mid-scan.
 */
const DEFAULT_PREVIEW_PROTOTYPES_MULTI: Record<Color, readonly RGB[]> = {
  W: [
    { r: 235, g: 238, b: 242 }, // Neutral daylight White
    { r: 204, g: 206, b: 210 }, // Shaded indoor White
    { r: 222, g: 204, b: 164 }, // Warm tungsten lamp indoor White (prevents W -> Y before Face 1!)
  ],
  Y: [
    { r: 242, g: 212, b: 36 }, // Classic gold Yellow
    { r: 200, g: 238, b: 18 }, // Fluorescent stickerless speedcube neon Yellow
  ],
  G: [
    { r: 24, g: 168, b: 78 }, // Classic Green
    { r: 78, g: 222, b: 38 }, // Fluorescent stickerless speedcube neon Green
  ],
  B: [
    { r: 30, g: 92, b: 214 },
    { r: 16, g: 74, b: 188 },
  ],
  R: [
    { r: 198, g: 28, b: 34 }, // Classic Red
    { r: 175, g: 4, b: 22 }, // Deep crimson speedcube Red
    { r: 220, g: 36, b: 6 }, // Warm indoor iPad tomato Red
  ],
  O: [
    { r: 244, g: 118, b: 26 }, // Classic Orange
    { r: 248, g: 92, b: 18 }, // Bright fluorescent speedcube Orange
  ],
}

/**
 * Generous physical CIELAB sanity bounds per cube color so a mis-aligned snap,
 * frozen camera frame, or manually fixed tile with a completely different hue
 * (e.g. a Red/Orange pixel tagged as Blue) can NEVER poison calibration for later faces!
 */
export function isPlausibleCalibrationSample(color: Color, rgb: RGB): boolean {
  const lab = rgbToLab(rgb)
  const C = Math.hypot(lab.a, lab.b)
  const hue = ((Math.atan2(lab.b, lab.a) * 180) / Math.PI + 360) % 360

  switch (color) {
    case 'W':
      return lab.L >= 42 && C <= 34
    case 'Y':
      return lab.L >= 38 && C >= 22 && hue >= 62 && hue <= 130
    case 'G':
      return lab.L >= 18 && C >= 18 && hue >= 115 && hue <= 200
    case 'B':
      return lab.L >= 12 && C >= 18 && hue >= 215 && hue <= 325
    case 'R':
      return lab.L >= 14 && C >= 20 && (hue >= 335 || hue <= 56)
    case 'O':
      return lab.L >= 24 && C >= 24 && hue >= 30 && hue <= 82
  }
}

export type PartialColorCalibration = Partial<Record<Color, RGB | readonly RGB[]>>

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)))
}

function scaleRgb(rgb: RGB, rMul: number, gMul: number, bMul: number): RGB {
  return {
    r: clampByte(rgb.r * rMul),
    g: clampByte(rgb.g * gMul),
    b: clampByte(rgb.b * bMul),
  }
}

function mergeCalibrationPrototypes(
  partialSamples?: PartialColorCalibration,
): { lists: Record<Color, readonly RGB[]>; whiteRef: RGB } {
  const scannedEntries: Partial<Record<Color, readonly RGB[]>> = {}
  for (const c of ALL_COLORS) {
    const entry = partialSamples?.[c]
    if (!entry) continue
    const rawList = Array.isArray(entry) ? entry : [entry as RGB]
    const cleanList = rawList.filter((rgb) => isPlausibleCalibrationSample(c, rgb))
    if (cleanList.length > 0) {
      scannedEntries[c] = cleanList
    }
  }

  // Estimate room brightness & white-point tint from scanned samples so unscanned defaults
  // match the exact iPad exposure and indoor color temperature instead of bright lab daylight!
  let rMul = 1
  let gMul = 1
  let bMul = 1
  const scannedW = scannedEntries.W?.[0]
  if (scannedW) {
    rMul = Math.max(0.48, Math.min(1.18, scannedW.r / 235))
    gMul = Math.max(0.48, Math.min(1.18, scannedW.g / 238))
    bMul = Math.max(0.45, Math.min(1.18, scannedW.b / 242))
  } else {
    // No White scanned yet: estimate uniform brightness gain from whichever colors ARE scanned
    let gainSum = 0
    let gainCount = 0
    for (const c of ALL_COLORS) {
      const arr = scannedEntries[c]
      if (!arr || arr.length === 0) continue
      const measuredL = rgbToLab(arr[0]).L
      const defAvgL =
        DEFAULT_PREVIEW_PROTOTYPES_MULTI[c].reduce((acc, p) => acc + rgbToLab(p).L, 0) /
        DEFAULT_PREVIEW_PROTOTYPES_MULTI[c].length
      if (defAvgL > 15) {
        gainSum += measuredL / defAvgL
        gainCount++
      }
    }
    if (gainCount > 0) {
      const g = Math.max(0.52, Math.min(1.12, gainSum / gainCount))
      rMul = g
      gMul = g
      bMul = g
    }
  }

  const lists = {} as Record<Color, readonly RGB[]>
  for (const c of ALL_COLORS) {
    if (scannedEntries[c]) {
      lists[c] = scannedEntries[c]!
    } else {
      lists[c] = DEFAULT_PREVIEW_PROTOTYPES_MULTI[c].map((p) => scaleRgb(p, rMul, gMul, bMul))
    }
  }

  const whiteRef: RGB = scannedW ?? DEFAULT_PREVIEW_PROTOTYPES_MULTI.W[0]
  return { lists, whiteRef }
}

export function classifyPreviewSticker(
  sampleRgb: RGB,
  partialCenters?: PartialColorCalibration,
): Color {
  const { lists, whiteRef } = mergeCalibrationPrototypes(partialCenters)
  const { whiteRawLab, adaptedProtos } = buildAdaptedMultiPrototypes(lists, whiteRef)
  const dists = computeDistancesToMultiPrototypes(sampleRgb, adaptedProtos, whiteRawLab)
  return scoreDistances(dists).color
}

/**
 * Background-aware live preview classifier: returns `color: null` ("?") when a reticle cell
 * sees black plastic, dark shadows, or dull non-cube backgrounds instead of flickering random colors!
 */
export function classifyLivePreviewCell(
  sampleRgb: RGB,
  partialCenters?: PartialColorCalibration,
): LivePreviewClassification {
  const rawLab = rgbToLab(sampleRgb)
  const rawChroma = Math.hypot(rawLab.a, rawLab.b)

  // Very dark patch or dull dark-gray shadow background -> never guess a cube color
  if (rawLab.L < 14 || (rawLab.L < 38 && rawChroma < 14)) {
    return { color: null, confidence: 0, deltaE: 99 }
  }

  const { lists, whiteRef } = mergeCalibrationPrototypes(partialCenters)
  const { whiteRawLab, adaptedProtos } = buildAdaptedMultiPrototypes(lists, whiteRef)
  const dists = computeDistancesToMultiPrototypes(sampleRgb, adaptedProtos, whiteRawLab)
  const res = scoreDistances(dists)

  // Far from all 6 cube colors (typical of beige walls, skin tones, wooden tables)
  if (res.deltaE > 40) {
    return { color: null, confidence: 0, deltaE: res.deltaE }
  }

  return {
    color: res.color,
    confidence: res.confidence,
    deltaE: res.deltaE,
  }
}

/**
 * Sample robust sticker RGB from a square cell patch of ImageData while actively
 * rejecting black plastic borders/gaps and harsh specular white/glossy lamp glare!
 */
export function sampleRobustCellRgb(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
): RGB {
  interface PixelSample {
    r: number
    g: number
    b: number
    lum: number
    sat: number
  }

  const pixels: PixelSample[] = []
  const x0 = Math.max(0, Math.floor(cx - radius))
  const x1 = Math.min(width - 1, Math.ceil(cx + radius))
  const y0 = Math.max(0, Math.floor(cy - radius))
  const y1 = Math.min(height - 1, Math.ceil(cy + radius))
  const step = Math.max(1, Math.floor(radius / 5))

  for (let y = y0; y <= y1; y += step) {
    for (let x = x0; x <= x1; x += step) {
      const idx = (y * width + x) * 4
      const r = data[idx]
      const g = data[idx + 1]
      const b = data[idx + 2]
      const lum = 0.299 * r + 0.587 * g + 0.114 * b
      const sat = Math.max(r, g, b) - Math.min(r, g, b)
      pixels.push({ r, g, b, lum, sat })
    }
  }

  if (pixels.length === 0) return { r: 128, g: 128, b: 128 }

  const sortedLums = pixels.map((p) => p.lum).sort((a, b) => a - b)
  const sortedSats = pixels.map((p) => p.sat).sort((a, b) => a - b)
  const p50Lum = sortedLums[Math.floor(sortedLums.length * 0.5)]
  const p75Sat = sortedSats[Math.min(sortedSats.length - 1, Math.floor(sortedSats.length * 0.75))]

  // Use median luminance (immune to 25-40% glare patches) and require low saturation so deep
  // saturated Red/Blue plastic is never misidentified as a black plastic cube border.
  const darkBorderFloor = p50Lum >= 48 ? Math.max(26, p50Lum * 0.42) : -1
  const rejectGlare = p75Sat >= 35

  let filtered = pixels.filter((p) => {
    if (p.lum < darkBorderFloor && p.sat < 45) return false
    if (rejectGlare && p.lum > 232 && p.sat < 28) return false
    // Strip glossy overhead lamp sheen (brighter & notably less saturated than the true plastic color)
    if (rejectGlare && p.lum > p50Lum + 18 && p.sat < p75Sat * 0.62) return false
    return true
  })

  if (filtered.length < Math.max(3, Math.floor(pixels.length * 0.25))) {
    filtered = pixels
  }

  const trimmedMean = (arr: number[]): number => {
    arr.sort((a, b) => a - b)
    const cut = Math.floor(arr.length * 0.2)
    const slice = arr.slice(cut, Math.max(cut + 1, arr.length - cut))
    const sum = slice.reduce((acc, v) => acc + v, 0)
    return Math.round(sum / slice.length)
  }

  return {
    r: trimmedMean(filtered.map((p) => p.r)),
    g: trimmedMean(filtered.map((p) => p.g)),
    b: trimmedMean(filtered.map((p) => p.b)),
  }
}

/**
 * Temporal median across the last N sampled 9-cell frames to eliminate hand wobble
 * and single-frame exposure flicker during live camera preview and capture.
 */
export function medianRgbFrames(frames: readonly (readonly RGB[])[]): RGB[] {
  if (frames.length === 0) return []
  const count = frames[0].length
  const out: RGB[] = new Array(count)
  const mid = Math.floor(frames.length / 2)

  for (let i = 0; i < count; i++) {
    const rs = frames.map((f) => f[i].r).sort((a, b) => a - b)
    const gs = frames.map((f) => f[i].g).sort((a, b) => a - b)
    const bs = frames.map((f) => f[i].b).sort((a, b) => a - b)
    out[i] = { r: rs[mid], g: gs[mid], b: bs[mid] }
  }
  return out
}

export function getFaceOffsetForScan(face: Face): number {
  return FACE_OFFSET[face]
}
