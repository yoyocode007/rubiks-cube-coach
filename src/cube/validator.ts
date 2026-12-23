import { applyMoves, createSolvedCube } from './cubeModel'
import {
  ALL_COLORS,
  ALL_FACES,
  COLOR_INFO,
  FACE_CENTER_INDEX,
  OPPOSITE_COLOR,
  type Color,
  type CubeState,
  type Move,
  type ValidationIssue,
  type ValidationResult,
} from './types'

/**
 * All 24 legal SO(3) whole-cube rotation sequences, mapped from their resulting
 * center-color signature "U,R,F,D,L,B" to the inverse moves that bring that
 * cube back into canonical orientation (U=Y, R=O, F=G, D=W, L=R, B=B).
 */
const ORIENTATION_TO_CANONICAL_MOVES: Map<string, Move[]> = (() => {
  const solved = createSolvedCube()
  const baseRotations: Move[][] = [
    [],
    ['x'],
    ["x'"],
    ['x2'],
    ['z'],
    ["z'"],
  ]
  const ySpins: Move[][] = [[], ['y'], ["y'"], ['y2']]

  const map = new Map<string, Move[]>()
  const sig = (s: CubeState) => ALL_FACES.map((f) => s[FACE_CENTER_INDEX[f]]).join('')

  // BFS over all 24 cube orientations to guarantee shortest canonicalizing sequence
  const queue: { state: CubeState; toCanonical: Move[] }[] = [{ state: solved, toCanonical: [] }]
  map.set(sig(solved), [])

  const gens: [Move, Move][] = [
    ['x', "x'"],
    ["x'", 'x'],
    ['y', "y'"],
    ["y'", 'y'],
    ['z', "z'"],
    ["z'", 'z'],
    ['x2', 'x2'],
    ['y2', 'y2'],
    ['z2', 'z2'],
  ]

  // Seed via BFS so every one of 24 orientations gets a minimal 0..2 move sequence
  let head = 0
  while (head < queue.length) {
    const cur = queue[head++]
    for (const [fwd, inv] of gens) {
      const nextState = applyMoves(cur.state, [fwd])
      const key = sig(nextState)
      if (!map.has(key)) {
        const toCanonical = [inv, ...cur.toCanonical]
        map.set(key, toCanonical)
        queue.push({ state: nextState, toCanonical })
      }
    }
  }

  // Sanity guard: verify 24 orientations discovered (reference baseRotations/ySpins unused otherwise)
  if (map.size !== baseRotations.length * ySpins.length) {
    throw new Error(`Expected 24 cube orientations, got ${map.size}`)
  }

  return map
})()

export function getCanonicalCenterSignature(state: CubeState): string {
  return ALL_FACES.map((f) => state[FACE_CENTER_INDEX[f]]).join('')
}

/**
 * Returns the shortest whole-cube rotation moves to orient any valid cube so
 * U=Yellow, R=Orange, F=Green, D=White, L=Red, B=Blue. Returns null if centers
 * do not match a valid Western Rubik's Cube chirality.
 */
export function findMovesToCanonicalOrientation(state: CubeState): Move[] | null {
  const moves = ORIENTATION_TO_CANONICAL_MOVES.get(getCanonicalCenterSignature(state))
  return moves ? [...moves] : null
}

/**
 * 12 edge slots as [primaryIndex, secondaryIndex]:
 * - U/D edges: U/D facelet first
 * - Middle edges: F/B facelet first
 */
export const EDGE_SLOTS: readonly [number, number][] = [
  [7, 19],  // UF
  [5, 10],  // UR
  [1, 46],  // UB
  [3, 37],  // UL
  [28, 25], // DF
  [32, 16], // DR
  [34, 52], // DB
  [30, 43], // DL
  [23, 12], // FR
  [21, 41], // FL
  [48, 14], // BR
  [50, 39], // BL
]

/**
 * 8 corner slots in strictly CLOCKWISE order looking from outside the cube,
 * starting at the U or D facelet: [udIndex, cw1Index, cw2Index].
 */
export const CORNER_SLOTS: readonly [number, number, number][] = [
  [8, 9, 20],   // UFR: U, R, F
  [6, 18, 38],  // UFL: U, F, L
  [0, 36, 47],  // UBL: U, L, B
  [2, 45, 11],  // UBR: U, B, R
  [29, 26, 15], // DFR: D, F, R
  [27, 44, 24], // DFL: D, L, F
  [33, 53, 42], // DBL: D, B, L
  [35, 17, 51], // DBR: D, R, B
]

const CANONICAL_SOLVED = createSolvedCube()

const SOLVED_EDGES: readonly [Color, Color][] = EDGE_SLOTS.map(
  ([a, b]) => [CANONICAL_SOLVED[a], CANONICAL_SOLVED[b]] as [Color, Color],
)

const SOLVED_CORNERS: readonly [Color, Color, Color][] = CORNER_SLOTS.map(
  ([a, b, c]) => [CANONICAL_SOLVED[a], CANONICAL_SOLVED[b], CANONICAL_SOLVED[c]] as [Color, Color, Color],
)

function permutationParity(perm: readonly number[]): number {
  const visited = new Array<boolean>(perm.length).fill(false)
  let swaps = 0
  for (let i = 0; i < perm.length; i++) {
    if (visited[i]) continue
    let len = 0
    let cur = i
    while (!visited[cur]) {
      visited[cur] = true
      cur = perm[cur]
      len++
    }
    if (len > 1) swaps += len - 1
  }
  return swaps % 2
}

export function validateCubeState(state: CubeState): ValidationResult {
  const colorCounts: Record<Color, number> = { W: 0, Y: 0, G: 0, B: 0, R: 0, O: 0 }
  const issues: ValidationIssue[] = []

  if (state.length !== 54) {
    issues.push({
      code: 'INVALID_LENGTH',
      title: 'Missing stickers',
      kidMessage: `A cube needs 54 stickers, but we only have ${state.length}.`,
      hint: 'Scan or paint all 6 sides of your cube.',
    })
    return { valid: false, issues, colorCounts }
  }

  for (const c of state) {
    if (c in colorCounts) colorCounts[c]++
  }

  // 1. Check centers are all distinct
  const centerIndices = ALL_FACES.map((f) => FACE_CENTER_INDEX[f])
  const centerColors = centerIndices.map((idx) => state[idx])
  const uniqueCenters = new Set(centerColors)
  if (uniqueCenters.size !== 6) {
    issues.push({
      code: 'DUPLICATE_CENTERS',
      title: 'Two middle stickers match!',
      kidMessage: 'Every side of a Rubik\'s Cube has its own different middle sticker color.',
      hint: 'Check the very center sticker on each of the 6 sides — none should repeat.',
      highlightIndices: centerIndices,
    })
    return { valid: false, issues, colorCounts }
  }

  // 2. Check opposite centers (W<->Y, G<->B, R<->O)
  const oppositeFacePairs: [number, number][] = [
    [FACE_CENTER_INDEX.U, FACE_CENTER_INDEX.D],
    [FACE_CENTER_INDEX.F, FACE_CENTER_INDEX.B],
    [FACE_CENTER_INDEX.R, FACE_CENTER_INDEX.L],
  ]
  for (const [i1, i2] of oppositeFacePairs) {
    if (OPPOSITE_COLOR[state[i1]] !== state[i2]) {
      issues.push({
        code: 'INVALID_OPPOSITE_CENTERS',
        title: 'Centers are on opposite sides!',
        kidMessage: `On a standard cube, ${COLOR_INFO[state[i1]].name} is always across from ${COLOR_INFO[OPPOSITE_COLOR[state[i1]]].name}, not ${COLOR_INFO[state[i2]].name}.`,
        hint: 'Check the center stickers — White is across from Yellow, Green across from Blue, and Red across from Orange.',
        highlightIndices: [i1, i2],
      })
      return { valid: false, issues, colorCounts }
    }
  }

  // 3. Check center chirality (matches one of 24 valid Western orientations)
  const toCanonical = findMovesToCanonicalOrientation(state)
  if (!toCanonical) {
    issues.push({
      code: 'INVALID_CENTER_CHIRALITY',
      title: 'Two sides got swapped!',
      kidMessage: 'Your middle stickers look mirrored — for example, Red and Orange might be on swapped sides.',
      hint: 'Hold Yellow on Top and Green in Front: Orange should be on the Right and Red on the Left.',
      highlightIndices: centerIndices,
    })
    return { valid: false, issues, colorCounts }
  }

  // 4. Check sticker counts (9 of each color)
  const tooMany: string[] = []
  const tooFew: string[] = []
  for (const c of ALL_COLORS) {
    if (colorCounts[c] > 9) {
      tooMany.push(`${COLOR_INFO[c].name} (${colorCounts[c]} instead of 9)`)
    } else if (colorCounts[c] < 9) {
      tooFew.push(`${COLOR_INFO[c].name} (${colorCounts[c]} instead of 9)`)
    }
  }
  if (tooMany.length > 0 || tooFew.length > 0) {
    issues.push({
      code: 'WRONG_COLOR_COUNT',
      title: 'Sticker counts don\'t add up to 9!',
      kidMessage: `Each color needs exactly 9 stickers. Too many: ${tooMany.join(', ') || 'none'}. Missing: ${tooFew.join(', ') || 'none'}.`,
      hint: 'Look closely at Red vs. Orange and White vs. Yellow — tap any wrong sticker to fix it!',
    })
    return { valid: false, issues, colorCounts }
  }

  // Canonicalize orientation so piece matching & parity math use fixed canonical colors
  const canon = applyMoves(state, toCanonical)

  // 5. Validate all 12 edges + compute edge permutation & flip parity
  const edgePerm: number[] = []
  const seenEdges = new Set<number>()
  let edgeFlipSum = 0

  for (let slotIdx = 0; slotIdx < EDGE_SLOTS.length; slotIdx++) {
    const [i0, i1] = EDGE_SLOTS[slotIdx]
    const c0 = canon[i0]
    const c1 = canon[i1]
    if (c0 === c1 || OPPOSITE_COLOR[c0] === c1) {
      issues.push({
        code: 'INVALID_EDGE',
        title: 'Impossible edge piece!',
        kidMessage: `An edge sticker can't have ${COLOR_INFO[c0].name} and ${COLOR_INFO[c1].name} together on the same edge piece.`,
        hint: 'Double-check the edge stickers where two sides meet — one of them was probably scanned as the wrong color.',
      })
      return { valid: false, issues, colorCounts }
    }

    let matchedPiece = -1
    let flip = 0
    for (let p = 0; p < SOLVED_EDGES.length; p++) {
      const [sp, ss] = SOLVED_EDGES[p]
      if (c0 === sp && c1 === ss) {
        matchedPiece = p
        flip = 0
        break
      }
      if (c0 === ss && c1 === sp) {
        matchedPiece = p
        flip = 1
        break
      }
    }

    if (matchedPiece === -1) {
      issues.push({
        code: 'INVALID_EDGE',
        title: 'Unknown edge piece!',
        kidMessage: `We couldn't match the ${COLOR_INFO[c0].name}-${COLOR_INFO[c1].name} edge piece.`,
        hint: 'Check your scanned edge stickers carefully and tap any mix-up to fix it.',
      })
      return { valid: false, issues, colorCounts }
    }
    if (seenEdges.has(matchedPiece)) {
      issues.push({
        code: 'DUPLICATE_PIECE',
        title: 'Duplicate edge piece!',
        kidMessage: `Two edge pieces both look like ${COLOR_INFO[c0].name}-${COLOR_INFO[c1].name}, which can't happen on a real cube.`,
        hint: 'Check all edges with those colors — one sticker is probably Red instead of Orange, or White instead of Yellow.',
      })
      return { valid: false, issues, colorCounts }
    }
    seenEdges.add(matchedPiece)
    edgePerm.push(matchedPiece)
    edgeFlipSum += flip
  }

  // 6. Validate all 8 corners + compute corner permutation & twist parity
  const cornerPerm: number[] = []
  const seenCorners = new Set<number>()
  let cornerTwistSum = 0

  for (let slotIdx = 0; slotIdx < CORNER_SLOTS.length; slotIdx++) {
    const [i0, i1, i2] = CORNER_SLOTS[slotIdx]
    const cols: [Color, Color, Color] = [canon[i0], canon[i1], canon[i2]]

    let matchedPiece = -1
    let twist = 0
    for (let p = 0; p < SOLVED_CORNERS.length; p++) {
      const [s0, s1, s2] = SOLVED_CORNERS[p]
      // Twist 0: [s0, s1, s2]
      // Twist 1 (120° CW): s0 moved to position 1 -> [s2, s0, s1]
      // Twist 2 (120° CCW): s0 moved to position 2 -> [s1, s2, s0]
      if (cols[0] === s0 && cols[1] === s1 && cols[2] === s2) {
        matchedPiece = p
        twist = 0
        break
      }
      if (cols[1] === s0 && cols[2] === s1 && cols[0] === s2) {
        matchedPiece = p
        twist = 1
        break
      }
      if (cols[2] === s0 && cols[0] === s1 && cols[1] === s2) {
        matchedPiece = p
        twist = 2
        break
      }
    }

    if (matchedPiece === -1) {
      issues.push({
        code: 'INVALID_CORNER',
        title: 'Impossible corner piece!',
        kidMessage: `A corner has ${COLOR_INFO[cols[0]].name}, ${COLOR_INFO[cols[1]].name}, and ${COLOR_INFO[cols[2]].name} in a combo that doesn't exist on a real cube.`,
        hint: 'Check the corner stickers on your cube — maybe one face was held rotated when scanned, or two similar colors got swapped.',
      })
      return { valid: false, issues, colorCounts }
    }
    if (seenCorners.has(matchedPiece)) {
      issues.push({
        code: 'DUPLICATE_PIECE',
        title: 'Duplicate corner piece!',
        kidMessage: `Two corners both have ${COLOR_INFO[cols[0]].name}-${COLOR_INFO[cols[1]].name}-${COLOR_INFO[cols[2]].name}!`,
        hint: 'Look at those corners on your real cube and tap the wrong sticker to fix it.',
      })
      return { valid: false, issues, colorCounts }
    }
    seenCorners.add(matchedPiece)
    cornerPerm.push(matchedPiece)
    cornerTwistSum += twist
  }

  // 7. Edge flip parity
  if (edgeFlipSum % 2 !== 0) {
    issues.push({
      code: 'EDGE_FLIP_PARITY',
      title: 'One edge looks flipped!',
      kidMessage: 'Almost! One edge piece looks flipped upside-down, which can only happen if a sticker was misread (or a piece popped out and was put back flipped).',
      hint: 'Double-check your edge stickers (especially Red vs. Orange and White vs. Yellow), or rescan the face you are unsure about.',
    })
  }

  // 8. Corner twist parity
  if (cornerTwistSum % 3 !== 0) {
    issues.push({
      code: 'CORNER_TWIST_PARITY',
      title: 'One corner looks twisted!',
      kidMessage: 'One corner on your scan looks twisted on its own! On a real cube, corners can only twist together unless someone twisted a corner by hand.',
      hint: 'Check your corner stickers for a scan mix-up — or check if one corner on your real cube got accidentally twisted!',
    })
  }

  // 9. Permutation parity
  const edgeParity = permutationParity(edgePerm)
  const cornerParity = permutationParity(cornerPerm)
  if ((edgeParity + cornerParity) % 2 !== 0) {
    issues.push({
      code: 'PERMUTATION_PARITY',
      title: 'Two pieces look swapped!',
      kidMessage: 'Two pieces on the scanned cube look swapped by themselves, which isn\'t possible just by turning the cube.',
      hint: 'Double-check whether a face was tilted the right way when scanning, or check for two similar colors (like Red & Orange) swapped.',
    })
  }

  return {
    valid: issues.length === 0,
    issues,
    colorCounts,
  }
}
