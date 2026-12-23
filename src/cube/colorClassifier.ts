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
 * Supports optional lightness weight `kL` (default 1; pass `2` for CIEDE2000(2:1:1),
 * which dramatically improves robustness when faces tilt into uneven indoor shadows).
 */
export function deltaE2000(lab1: Lab, lab2: Lab, kL = 1): number {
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
    a: lab.a - whiteCenterLab.a * 0.72,
    b: lab.b - whiteCenterLab.b * 0.72,
  }
}

/**
 * Compute lighting-resilient perceptual distances from one RGB sticker sample
 * to all 6 center prototypes using CIEDE2000(2:1:1).
 */
function computeDistancesToPrototypes(
  sampleRgb: RGB,
  adaptedProtos: Record<Color, Lab>,
  whiteRawLab: Lab,
): Record<Color, number> {
  const sampleLab = adaptLabToWhitePoint(rgbToLab(sampleRgb), whiteRawLab)
  const dists = {} as Record<Color, number>
  for (const color of ALL_COLORS) {
    dists[color] = deltaE2000(sampleLab, adaptedProtos[color], 2.0)
  }
  return dists
}

function buildAdaptedPrototypes(centerPrototypes: Record<Color, RGB>): {
  whiteRawLab: Lab
  adaptedProtos: Record<Color, Lab>
} {
  const whiteRawLab = rgbToLab(centerPrototypes.W)
  const adaptedProtos = {} as Record<Color, Lab>
  for (const color of ALL_COLORS) {
    adaptedProtos[color] = adaptLabToWhitePoint(rgbToLab(centerPrototypes[color]), whiteRawLab)
  }
  return { whiteRawLab, adaptedProtos }
}

/**
 * Classify a single RGB sticker relative to the 6 scanned center RGB prototypes.
 */
export function classifyStickerRelative(
  sampleRgb: RGB,
  centerPrototypes: Record<Color, RGB>,
): StickerClassification {
  const { whiteRawLab, adaptedProtos } = buildAdaptedPrototypes(centerPrototypes)
  const dists = computeDistancesToPrototypes(sampleRgb, adaptedProtos, whiteRawLab)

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
    lowConfidence: confidence < 0.22 || bestDist > 26,
  }
}

/**
 * Exact minimum-cost balanced assignment (Successive Shortest Augmenting Path)
 * assigning 48 non-center stickers across 6 colors with exact capacity 8 each.
 * Runs in < 0.3ms and resolves borderline indoor lighting ties (e.g. shadowed Red vs Orange).
 */
function solveBalanced48Assignment(costMatrix: readonly (readonly number[])[]): number[] {
  const nStickers = costMatrix.length // 48
  const nColors = ALL_COLORS.length // 6
  const capacityPerColor = Math.floor(nStickers / nColors) // 8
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
      addEdge(STICKER_BASE + s, COLOR_BASE + c, 1, costMatrix[s][c])
    }
  }
  for (let c = 0; c < nColors; c++) {
    addEdge(COLOR_BASE + c, SINK, capacityPerColor, 0)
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
 * Classify all 54 scanned RGB samples using the 6 face center tiles as
 * live lighting-calibrated anchors, with safe global 9-per-color balancing
 * when borderline lighting ambiguity creates a small count imbalance.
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

  const { whiteRawLab, adaptedProtos } = buildAdaptedPrototypes(centerPrototypes)

  const stickers: Color[] = new Array(54)
  const details: StickerClassification[] = new Array(54)
  const lowConfidenceIndices: number[] = []
  const centerIndexSet = new Set<number>(ALL_FACES.map((f) => FACE_CENTER_INDEX[f]))

  const nonCenterIndices: number[] = []
  const costMatrix: number[][] = []
  const rawCounts: Record<Color, number> = { W: 0, Y: 0, G: 0, B: 0, R: 0, O: 0 }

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

    const dists = computeDistancesToPrototypes(samples54[i], adaptedProtos, whiteRawLab)
    const row = ALL_COLORS.map((c) => dists[c])
    nonCenterIndices.push(i)
    costMatrix.push(row)

    let bestColor: Color = 'W'
    let bestDist = Infinity
    let secondDist = Infinity
    for (const c of ALL_COLORS) {
      const d = dists[c]
      if (d < bestDist) {
        secondDist = bestDist
        bestDist = d
        bestColor = c
      } else if (d < secondDist) {
        secondDist = d
      }
    }

    const margin = Math.max(0, secondDist - bestDist)
    const confidence = secondDist > 0 ? Math.min(1, margin / (secondDist + 2)) : 1

    stickers[i] = bestColor
    rawCounts[bestColor]++
    details[i] = {
      color: bestColor,
      confidence,
      deltaE: bestDist,
      secondDeltaE: secondDist,
      lowConfidence: confidence < 0.22 || bestDist > 26,
    }
  }

  // If raw counts are slightly imbalanced due to lighting (e.g. 9 Orange / 7 Red),
  // solve exact min-cost 8-per-color assignment — ONLY accepting plausible reassignments!
  const needsBalance = ALL_COLORS.some((c) => rawCounts[c] !== 8)
  if (needsBalance && nonCenterIndices.length === 48) {
    const balancedColorIdxs = solveBalanced48Assignment(costMatrix)
    let changedCount = 0
    let maxPenalty = 0
    let maxNewCost = 0

    for (let k = 0; k < 48; k++) {
      const idx = nonCenterIndices[k]
      const assignedColor = ALL_COLORS[balancedColorIdxs[k]]
      if (assignedColor !== stickers[idx]) {
        changedCount++
        const newCost = costMatrix[k][balancedColorIdxs[k]]
        const penalty = newCost - details[idx].deltaE
        if (penalty > maxPenalty) maxPenalty = penalty
        if (newCost > maxNewCost) maxNewCost = newCost
      }
    }

    // Apply balanced assignment only when adjustments are genuine lighting ties
    // (never silently fake a broken scan where someone pointed at the wrong side or wall!)
    if (changedCount > 0 && changedCount <= 8 && maxPenalty <= 20 && maxNewCost <= 34) {
      for (let k = 0; k < 48; k++) {
        const idx = nonCenterIndices[k]
        const assignedColor = ALL_COLORS[balancedColorIdxs[k]]
        if (assignedColor !== stickers[idx]) {
          stickers[idx] = assignedColor
          const newCost = costMatrix[k][balancedColorIdxs[k]]
          details[idx] = {
            ...details[idx],
            color: assignedColor,
            deltaE: newCost,
            lowConfidence: true, // Always flag auto-balanced ties for 1-tap Review confirmation!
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
 * Background-aware live preview classifier: returns `color: null` ("?") when a reticle cell
 * sees black plastic, dark shadows, or dull non-cube backgrounds instead of flickering random colors!
 */
export function classifyLivePreviewCell(
  sampleRgb: RGB,
  partialCenters?: Partial<Record<Color, RGB>>,
): LivePreviewClassification {
  const rawLab = rgbToLab(sampleRgb)
  const rawChroma = Math.hypot(rawLab.a, rawLab.b)

  // Very dark patch (black cube frame / dark room / occluded lens) -> never guess a color
  if (rawLab.L < 14) {
    return { color: null, confidence: 0, deltaE: 99 }
  }

  const merged: Record<Color, RGB> = {
    ...DEFAULT_PREVIEW_PROTOTYPES,
    ...partialCenters,
  }
  const res = classifyStickerRelative(sampleRgb, merged)

  // Dull dark-to-mid gray / wood / shadow background that isn't White and isn't vivid enough
  if (res.color === 'W' && rawLab.L < 46 && rawChroma < 16) {
    return { color: null, confidence: 0, deltaE: res.deltaE }
  }

  // Far from all 6 cube colors (typical of beige walls, skin tones, wooden tables)
  if (res.deltaE > 36) {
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
 * rejecting black plastic borders/gaps and harsh specular white lamp glare spots!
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

  // Find 75th-percentile luminance & saturation to detect dark border edges and specular glare
  const sortedLums = pixels.map((p) => p.lum).sort((a, b) => a - b)
  const sortedSats = pixels.map((p) => p.sat).sort((a, b) => a - b)
  const p75Lum = sortedLums[Math.min(sortedLums.length - 1, Math.floor(sortedLums.length * 0.75))]
  const p75Sat = sortedSats[Math.min(sortedSats.length - 1, Math.floor(sortedSats.length * 0.75))]

  const darkBorderFloor = p75Lum >= 55 ? Math.max(30, p75Lum * 0.42) : -1
  const rejectGlare = p75Sat >= 38

  let filtered = pixels.filter((p) => {
    if (p.lum < darkBorderFloor) return false
    if (rejectGlare && p.lum > 235 && p.sat < 24) return false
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
