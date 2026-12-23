import {
  ALL_FACES,
  DEFAULT_FACE_COLORS,
  FACE_OFFSET,
  type Color,
  type CubeState,
  type Face,
  type FaceMove,
  type Move,
  type MoveInfo,
} from './types'

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface FaceletGeometry {
  index: number
  face: Face
  row: number
  col: number
  pos: Vec3
  normal: Vec3
}

/**
 * Exact 3D right-handed coordinates (+x=R, +y=U, +z=F) for all 54 facelets.
 * Matches standard WCA net orientation AND Three.js 3D coordinates 1:1.
 */
export const FACELET_GEOMETRY: readonly FaceletGeometry[] = (() => {
  const list: FaceletGeometry[] = []
  for (const face of ALL_FACES) {
    const base = FACE_OFFSET[face]
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const index = base + row * 3 + col
        let pos: Vec3
        let normal: Vec3
        switch (face) {
          case 'U':
            pos = { x: col - 1, y: 1, z: row - 1 }
            normal = { x: 0, y: 1, z: 0 }
            break
          case 'D':
            pos = { x: col - 1, y: -1, z: 1 - row }
            normal = { x: 0, y: -1, z: 0 }
            break
          case 'F':
            pos = { x: col - 1, y: 1 - row, z: 1 }
            normal = { x: 0, y: 0, z: 1 }
            break
          case 'B':
            pos = { x: 1 - col, y: 1 - row, z: -1 }
            normal = { x: 0, y: 0, z: -1 }
            break
          case 'R':
            pos = { x: 1, y: 1 - row, z: 1 - col }
            normal = { x: 1, y: 0, z: 0 }
            break
          case 'L':
            pos = { x: -1, y: 1 - row, z: col - 1 }
            normal = { x: -1, y: 0, z: 0 }
            break
        }
        list[index] = { index, face, row, col, pos, normal }
      }
    }
  }
  return list
})()

function geoKey(pos: Vec3, normal: Vec3): string {
  return `${pos.x},${pos.y},${pos.z}|${normal.x},${normal.y},${normal.z}`
}

const GEO_TO_INDEX = new Map<string, number>()
for (const g of FACELET_GEOMETRY) {
  GEO_TO_INDEX.set(geoKey(g.pos, g.normal), g.index)
}

function rotateVecQuarter(v: Vec3, axis: 'x' | 'y' | 'z', turnsCCW: 1 | -1 | 2): Vec3 {
  let { x, y, z } = v
  const steps = turnsCCW === 2 ? 2 : turnsCCW === 1 ? 1 : 3
  for (let i = 0; i < steps; i++) {
    // +90 deg CCW looking from +axis toward origin (right-hand rule)
    if (axis === 'x') {
      const ny = -z
      const nz = y
      y = ny
      z = nz
    } else if (axis === 'y') {
      const nx = z
      const nz = -x
      x = nx
      z = nz
    } else {
      const nx = -y
      const ny = x
      x = nx
      y = ny
    }
  }
  return { x, y, z }
}

export const MOVE_INFO: Record<Move, MoveInfo> = {
  R: {
    move: 'R',
    kidCue: 'Right Side UP',
    shortCue: 'Right Up',
    voiceCue: 'Turn the right side up',
    isWholeCube: false,
    axis: 'x',
    layer: 1,
    angleRad: -Math.PI / 2,
  },
  "R'": {
    move: "R'",
    kidCue: 'Right Side DOWN',
    shortCue: 'Right Down',
    voiceCue: 'Turn the right side down',
    isWholeCube: false,
    axis: 'x',
    layer: 1,
    angleRad: Math.PI / 2,
  },
  R2: {
    move: 'R2',
    kidCue: 'Right Side TWICE (180°)',
    shortCue: 'Right Twice',
    voiceCue: 'Turn the right side twice',
    isWholeCube: false,
    axis: 'x',
    layer: 1,
    angleRad: Math.PI,
  },
  L: {
    move: 'L',
    kidCue: 'Left Side DOWN',
    shortCue: 'Left Down',
    voiceCue: 'Turn the left side down',
    isWholeCube: false,
    axis: 'x',
    layer: -1,
    angleRad: Math.PI / 2,
  },
  "L'": {
    move: "L'",
    kidCue: 'Left Side UP',
    shortCue: 'Left Up',
    voiceCue: 'Turn the left side up',
    isWholeCube: false,
    axis: 'x',
    layer: -1,
    angleRad: -Math.PI / 2,
  },
  L2: {
    move: 'L2',
    kidCue: 'Left Side TWICE (180°)',
    shortCue: 'Left Twice',
    voiceCue: 'Turn the left side twice',
    isWholeCube: false,
    axis: 'x',
    layer: -1,
    angleRad: Math.PI,
  },
  U: {
    move: 'U',
    kidCue: 'Top to the LEFT',
    shortCue: 'Top Left',
    voiceCue: 'Push the top layer to the left',
    isWholeCube: false,
    axis: 'y',
    layer: 1,
    angleRad: -Math.PI / 2,
  },
  "U'": {
    move: "U'",
    kidCue: 'Top to the RIGHT',
    shortCue: 'Top Right',
    voiceCue: 'Push the top layer to the right',
    isWholeCube: false,
    axis: 'y',
    layer: 1,
    angleRad: Math.PI / 2,
  },
  U2: {
    move: 'U2',
    kidCue: 'Top TWICE (180°)',
    shortCue: 'Top Twice',
    voiceCue: 'Turn the top layer twice',
    isWholeCube: false,
    axis: 'y',
    layer: 1,
    angleRad: Math.PI,
  },
  D: {
    move: 'D',
    kidCue: 'Bottom to the RIGHT',
    shortCue: 'Bottom Right',
    voiceCue: 'Turn the bottom layer to the right',
    isWholeCube: false,
    axis: 'y',
    layer: -1,
    angleRad: Math.PI / 2,
  },
  "D'": {
    move: "D'",
    kidCue: 'Bottom to the LEFT',
    shortCue: 'Bottom Left',
    voiceCue: 'Turn the bottom layer to the left',
    isWholeCube: false,
    axis: 'y',
    layer: -1,
    angleRad: -Math.PI / 2,
  },
  D2: {
    move: 'D2',
    kidCue: 'Bottom TWICE (180°)',
    shortCue: 'Bottom Twice',
    voiceCue: 'Turn the bottom layer twice',
    isWholeCube: false,
    axis: 'y',
    layer: -1,
    angleRad: Math.PI,
  },
  F: {
    move: 'F',
    kidCue: 'Front Clockwise (Right)',
    shortCue: 'Front CW',
    voiceCue: 'Turn the front face clockwise',
    isWholeCube: false,
    axis: 'z',
    layer: 1,
    angleRad: -Math.PI / 2,
  },
  "F'": {
    move: "F'",
    kidCue: 'Front Counter-Clockwise (Left)',
    shortCue: 'Front CCW',
    voiceCue: 'Turn the front face counter-clockwise',
    isWholeCube: false,
    axis: 'z',
    layer: 1,
    angleRad: Math.PI / 2,
  },
  F2: {
    move: 'F2',
    kidCue: 'Front TWICE (180°)',
    shortCue: 'Front Twice',
    voiceCue: 'Turn the front face twice',
    isWholeCube: false,
    axis: 'z',
    layer: 1,
    angleRad: Math.PI,
  },
  B: {
    move: 'B',
    kidCue: 'Back to the LEFT',
    shortCue: 'Back CW',
    voiceCue: 'Turn the back face to the left',
    isWholeCube: false,
    axis: 'z',
    layer: -1,
    angleRad: Math.PI / 2,
  },
  "B'": {
    move: "B'",
    kidCue: 'Back to the RIGHT',
    shortCue: 'Back CCW',
    voiceCue: 'Turn the back face to the right',
    isWholeCube: false,
    axis: 'z',
    layer: -1,
    angleRad: -Math.PI / 2,
  },
  B2: {
    move: 'B2',
    kidCue: 'Back TWICE (180°)',
    shortCue: 'Back Twice',
    voiceCue: 'Turn the back face twice',
    isWholeCube: false,
    axis: 'z',
    layer: -1,
    angleRad: Math.PI,
  },
  E: {
    move: 'E',
    kidCue: 'Middle Row to the RIGHT (Delicious Sandwich!)',
    shortCue: 'Middle Right',
    voiceCue: 'Turn the middle horizontal row to the right',
    isWholeCube: false,
    axis: 'y',
    layer: 0,
    angleRad: Math.PI / 2,
  },
  "E'": {
    move: "E'",
    kidCue: 'Middle Row to the LEFT (Delicious Sandwich!)',
    shortCue: 'Middle Left',
    voiceCue: 'Turn the middle horizontal row to the left',
    isWholeCube: false,
    axis: 'y',
    layer: 0,
    angleRad: -Math.PI / 2,
  },
  E2: {
    move: 'E2',
    kidCue: 'Middle Row TWICE (180°)',
    shortCue: 'Middle Twice',
    voiceCue: 'Turn the middle horizontal row twice',
    isWholeCube: false,
    axis: 'y',
    layer: 0,
    angleRad: Math.PI,
  },
  M: {
    move: 'M',
    kidCue: 'Middle Column DOWN',
    shortCue: 'Center Down',
    voiceCue: 'Pull the middle column down toward you',
    isWholeCube: false,
    axis: 'x',
    layer: 0,
    angleRad: Math.PI / 2,
  },
  "M'": {
    move: "M'",
    kidCue: 'Middle Column UP',
    shortCue: 'Center Up',
    voiceCue: 'Push the middle column up away from you',
    isWholeCube: false,
    axis: 'x',
    layer: 0,
    angleRad: -Math.PI / 2,
  },
  M2: {
    move: 'M2',
    kidCue: 'Middle Column TWICE (180°)',
    shortCue: 'Center Twice',
    voiceCue: 'Turn the middle column twice',
    isWholeCube: false,
    axis: 'x',
    layer: 0,
    angleRad: Math.PI,
  },
  y: {
    move: 'y',
    kidCue: 'Turn Whole Cube LEFT (Right side comes to Front)',
    shortCue: 'Cube Left',
    voiceCue: 'Turn the whole cube to your left so the right side faces you',
    isWholeCube: true,
    axis: 'y',
    layer: null,
    angleRad: -Math.PI / 2,
  },
  "y'": {
    move: "y'",
    kidCue: 'Turn Whole Cube RIGHT (Left side comes to Front)',
    shortCue: 'Cube Right',
    voiceCue: 'Turn the whole cube to your right so the left side faces you',
    isWholeCube: true,
    axis: 'y',
    layer: null,
    angleRad: Math.PI / 2,
  },
  y2: {
    move: 'y2',
    kidCue: 'Turn Whole Cube AROUND (Back comes to Front)',
    shortCue: 'Cube 180°',
    voiceCue: 'Turn the whole cube around so the back faces you',
    isWholeCube: true,
    axis: 'y',
    layer: null,
    angleRad: Math.PI,
  },
  x: {
    move: 'x',
    kidCue: 'Tilt Whole Cube UP (Bottom comes to Front)',
    shortCue: 'Tilt Up',
    voiceCue: 'Tilt the whole cube up so the bottom faces you',
    isWholeCube: true,
    axis: 'x',
    layer: null,
    angleRad: -Math.PI / 2,
  },
  "x'": {
    move: "x'",
    kidCue: 'Tilt Whole Cube DOWN (Top comes to Front)',
    shortCue: 'Tilt Down',
    voiceCue: 'Tilt the whole cube toward you so the top faces you',
    isWholeCube: true,
    axis: 'x',
    layer: null,
    angleRad: Math.PI / 2,
  },
  x2: {
    move: 'x2',
    kidCue: 'Flip Cube Upside-Down (Top & Bottom swap)',
    shortCue: 'Flip Over',
    voiceCue: 'Flip the whole cube upside down',
    isWholeCube: true,
    axis: 'x',
    layer: null,
    angleRad: Math.PI,
  },
  z: {
    move: 'z',
    kidCue: 'Roll Whole Cube Clockwise',
    shortCue: 'Roll CW',
    voiceCue: 'Roll the whole cube clockwise to the right',
    isWholeCube: true,
    axis: 'z',
    layer: null,
    angleRad: -Math.PI / 2,
  },
  "z'": {
    move: "z'",
    kidCue: 'Roll Whole Cube Counter-Clockwise',
    shortCue: 'Roll CCW',
    voiceCue: 'Roll the whole cube counter-clockwise to the left',
    isWholeCube: true,
    axis: 'z',
    layer: null,
    angleRad: Math.PI / 2,
  },
  z2: {
    move: 'z2',
    kidCue: 'Flip Cube Upside-Down! (Top & Bottom swap)',
    shortCue: 'Flip Over',
    voiceCue: 'Flip the whole cube upside down so the bottom comes to the top',
    isWholeCube: true,
    axis: 'z',
    layer: null,
    angleRad: Math.PI,
  },
}

/**
 * Precomputed exact 54-sticker permutation table for every move:
 * newState[dest] = oldState[perm[dest]]  (Wait: storing destForSrc[src] = dest makes applyMove super clear!)
 */
const MOVE_DEST_FOR_SRC: Record<Move, Uint8Array> = (() => {
  const table = {} as Record<Move, Uint8Array>
  for (const move of Object.keys(MOVE_INFO) as Move[]) {
    const info = MOVE_INFO[move]
    const turnsCCW: 1 | -1 | 2 =
      Math.abs(Math.abs(info.angleRad) - Math.PI) < 0.01
        ? 2
        : info.angleRad > 0
          ? 1
          : -1
    const destForSrc = new Uint8Array(54)
    for (const g of FACELET_GEOMETRY) {
      const inSlice = info.layer === null || g.pos[info.axis] === info.layer
      if (!inSlice) {
        destForSrc[g.index] = g.index
      } else {
        const newPos = rotateVecQuarter(g.pos, info.axis, turnsCCW)
        const newNormal = rotateVecQuarter(g.normal, info.axis, turnsCCW)
        const dest = GEO_TO_INDEX.get(geoKey(newPos, newNormal))
        if (dest === undefined) {
          throw new Error(`Invalid geometry mapping for move ${move} at index ${g.index}`)
        }
        destForSrc[g.index] = dest
      }
    }
    table[move] = destForSrc
  }
  return table
})()

export function createSolvedCube(faceColors: Record<Face, Color> = DEFAULT_FACE_COLORS): CubeState {
  const stickers: Color[] = new Array(54)
  for (const face of ALL_FACES) {
    const base = FACE_OFFSET[face]
    const c = faceColors[face]
    for (let i = 0; i < 9; i++) {
      stickers[base + i] = c
    }
  }
  return stickers
}

export function cloneCube(state: CubeState): Color[] {
  return [...state]
}

export function applyMove(state: CubeState, move: Move): CubeState {
  const destForSrc = MOVE_DEST_FOR_SRC[move]
  const next: Color[] = new Array(54)
  for (let src = 0; src < 54; src++) {
    next[destForSrc[src]] = state[src]
  }
  return next
}

export function applyMoves(state: CubeState, moves: readonly Move[]): CubeState {
  let cur = state
  for (const m of moves) {
    cur = applyMove(cur, m)
  }
  return cur
}

export function invertMove(move: Move): Move {
  if (move.endsWith('2')) return move
  if (move.endsWith("'")) return move.slice(0, -1) as Move
  return `${move}'` as Move
}

export function invertMoves(moves: readonly Move[]): Move[] {
  return [...moves].reverse().map(invertMove)
}

export function isSolved(state: CubeState): boolean {
  for (const face of ALL_FACES) {
    const base = FACE_OFFSET[face]
    const center = state[base + 4]
    for (let i = 0; i < 9; i++) {
      if (state[base + i] !== center) return false
    }
  }
  return true
}

export function statesEqual(a: CubeState, b: CubeState): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
}

export function getFaceStickers(state: CubeState, face: Face): Color[] {
  const base = FACE_OFFSET[face]
  return state.slice(base, base + 9)
}

export function setSticker(state: CubeState, index: number, color: Color): CubeState {
  const next = [...state]
  next[index] = color
  return next
}

export const BASIC_FACE_MOVES: readonly FaceMove[] = [
  'U', "U'", 'U2',
  'D', "D'", 'D2',
  'R', "R'", 'R2',
  'L', "L'", 'L2',
  'F', "F'", 'F2',
  'B', "B'", 'B2',
]

function moveAxisGroup(m: FaceMove): number {
  const f = m[0]
  if (f === 'U' || f === 'D') return 0
  if (f === 'R' || f === 'L') return 1
  return 2
}

/**
 * Deterministic PRNG (Mulberry32) so tests & practice scrambles can be reproducible.
 */
export function createRng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function generateScrambleMoves(length = 25, rng: () => number = Math.random): FaceMove[] {
  const moves: FaceMove[] = []
  let prevFace = ''
  let prevPrevFace = ''
  let prevAxis = -1
  for (let i = 0; i < length; i++) {
    const candidates = BASIC_FACE_MOVES.filter((m) => {
      const f = m[0]
      if (f === prevFace) return false
      if (moveAxisGroup(m) === prevAxis && f === prevPrevFace) return false
      return true
    })
    const pick = candidates[Math.floor(rng() * candidates.length)]
    moves.push(pick)
    prevPrevFace = prevFace
    prevFace = pick[0]
    prevAxis = moveAxisGroup(pick)
  }
  return moves
}

export function createScrambledCube(length = 25, rng: () => number = Math.random): {
  state: CubeState
  scramble: FaceMove[]
} {
  const scramble = generateScrambleMoves(length, rng)
  return {
    state: applyMoves(createSolvedCube(), scramble),
    scramble,
  }
}

export function parseMoveSequence(seq: string): Move[] {
  const trimmed = seq.trim()
  if (!trimmed) return []
  const tokens = trimmed.split(/\s+/)
  const out: Move[] = []
  for (const tok of tokens) {
    if (!(tok in MOVE_INFO)) {
      throw new Error(`Unknown cube move: "${tok}"`)
    }
    out.push(tok as Move)
  }
  return out
}

/**
 * Compute the 3D cubie coordinate keys ("x,y,z") affected by a move, or find cubies by colors.
 */
export function findCubieCoordsByColors(state: CubeState, targetColors: readonly Color[]): string[] {
  const sortedTarget = [...targetColors].sort().join('')
  const byCubie = new Map<string, Color[]>()
  for (const g of FACELET_GEOMETRY) {
    const key = `${g.pos.x},${g.pos.y},${g.pos.z}`
    const arr = byCubie.get(key)
    if (arr) {
      arr.push(state[g.index])
    } else {
      byCubie.set(key, [state[g.index]])
    }
  }
  const matches: string[] = []
  for (const [key, cols] of byCubie.entries()) {
    if (cols.length === targetColors.length && [...cols].sort().join('') === sortedTarget) {
      matches.push(key)
    }
  }
  return matches
}
