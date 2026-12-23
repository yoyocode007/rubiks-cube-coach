import { describe, expect, it } from 'vitest'
import {
  applyMoves,
  cloneCube,
  createRng,
  createScrambledCube,
  createSolvedCube,
} from '../cubeModel'
import type { Move } from '../types'
import { CORNER_SLOTS, EDGE_SLOTS, validateCubeState } from '../validator'

describe('validator parity & scan-error detection', () => {
  it('accepts solved cube, 100 random legal scrambles, and rotated orientations', () => {
    expect(validateCubeState(createSolvedCube()).valid).toBe(true)

    const rng = createRng(99)
    for (let i = 0; i < 100; i++) {
      const { state } = createScrambledCube(25, rng)
      const res = validateCubeState(state)
      expect(res.valid).toBe(true)
      expect(res.issues).toHaveLength(0)
    }

    // Arbitrary whole-cube orientations remain 100% legal
    const orientations: Move[][] = [['x'], ["x'"], ['y'], ["y'"], ['z'], ["z'"], ['x2'], ['z2'], ['x', 'y'], ['z', 'y2']]
    const { state: base } = createScrambledCube(20, createRng(12))
    for (const rot of orientations) {
      expect(validateCubeState(applyMoves(base, rot)).valid).toBe(true)
    }
  })

  it('rejects duplicate centers, bad opposite centers, and mirrored chirality', () => {
    // Duplicate centers
    const dupCenter = cloneCube(createSolvedCube())
    dupCenter[4] = 'G' // U center becomes Green too
    const dupRes = validateCubeState(dupCenter)
    expect(dupRes.valid).toBe(false)
    expect(dupRes.issues[0].code).toBe('DUPLICATE_CENTERS')

    // Opposite centers mismatch: swap U (Yellow) and F (Green) whole faces
    const badOpp = cloneCube(createSolvedCube())
    for (let i = 0; i < 9; i++) {
      badOpp[i] = 'G'
      badOpp[18 + i] = 'Y'
    }
    const oppRes = validateCubeState(badOpp)
    expect(oppRes.valid).toBe(false)
    expect(oppRes.issues[0].code).toBe('INVALID_OPPOSITE_CENTERS')

    // Mirrored chirality: swap entire R (Orange) and L (Red) faces
    const mirrored = cloneCube(createSolvedCube())
    for (let i = 0; i < 9; i++) {
      mirrored[9 + i] = 'R'
      mirrored[36 + i] = 'O'
    }
    const mirRes = validateCubeState(mirrored)
    expect(mirRes.valid).toBe(false)
    expect(mirRes.issues[0].code).toBe('INVALID_CENTER_CHIRALITY')
  })

  it('rejects wrong sticker counts with friendly message', () => {
    const bad = cloneCube(createSolvedCube())
    bad[0] = 'W' // 10 White, 8 Yellow
    const res = validateCubeState(bad)
    expect(res.valid).toBe(false)
    expect(res.issues[0].code).toBe('WRONG_COLOR_COUNT')
    expect(res.colorCounts.W).toBe(10)
    expect(res.colorCounts.Y).toBe(8)
  })

  it('detects impossible single edge flip (EDGE_FLIP_PARITY)', () => {
    const flipped = cloneCube(createSolvedCube())
    const [e0, e1] = EDGE_SLOTS[0] // UF edge: U[7]=Y, F[1]=G
    const tmp = flipped[e0]
    flipped[e0] = flipped[e1]
    flipped[e1] = tmp

    const res = validateCubeState(flipped)
    expect(res.valid).toBe(false)
    expect(res.issues.some((i) => i.code === 'EDGE_FLIP_PARITY')).toBe(true)
  })

  it('detects impossible single corner twist CW and CCW (CORNER_TWIST_PARITY)', () => {
    const [c0, c1, c2] = CORNER_SLOTS[0] // UFR

    // Twist +1 (CW)
    const cw = cloneCube(createSolvedCube())
    const a = cw[c0], b = cw[c1], c = cw[c2]
    cw[c0] = c
    cw[c1] = a
    cw[c2] = b
    expect(validateCubeState(cw).issues.some((i) => i.code === 'CORNER_TWIST_PARITY')).toBe(true)

    // Twist +2 (CCW)
    const ccw = cloneCube(createSolvedCube())
    ccw[c0] = b
    ccw[c1] = c
    ccw[c2] = a
    expect(validateCubeState(ccw).issues.some((i) => i.code === 'CORNER_TWIST_PARITY')).toBe(true)

    // Two corners twisted in opposite directions (+1 and +2) IS legal!
    const legalTwist = cloneCube(cw)
    const [d0, d1, d2] = CORNER_SLOTS[1] // UFL
    const x = legalTwist[d0], y = legalTwist[d1], z = legalTwist[d2]
    legalTwist[d0] = y
    legalTwist[d1] = z
    legalTwist[d2] = x
    expect(validateCubeState(legalTwist).valid).toBe(true)
  })

  it('detects impossible single edge swap or single corner swap (PERMUTATION_PARITY)', () => {
    // Swap two edges UF <-> UR
    const swapEdges = cloneCube(createSolvedCube())
    const [a0, a1] = EDGE_SLOTS[0]
    const [b0, b1] = EDGE_SLOTS[1]
    ;[swapEdges[a0], swapEdges[b0]] = [swapEdges[b0], swapEdges[a0]]
    ;[swapEdges[a1], swapEdges[b1]] = [swapEdges[b1], swapEdges[a1]]
    const edgeRes = validateCubeState(swapEdges)
    expect(edgeRes.valid).toBe(false)
    expect(edgeRes.issues.some((i) => i.code === 'PERMUTATION_PARITY')).toBe(true)

    // Swap two corners UFR <-> UFL too -> even parity -> VALID!
    const legalBoth = cloneCube(swapEdges)
    const [ca0, ca1, ca2] = CORNER_SLOTS[0]
    const [cb0, cb1, cb2] = CORNER_SLOTS[1]
    ;[legalBoth[ca0], legalBoth[cb0]] = [legalBoth[cb0], legalBoth[ca0]]
    ;[legalBoth[ca1], legalBoth[cb1]] = [legalBoth[cb1], legalBoth[ca1]]
    ;[legalBoth[ca2], legalBoth[cb2]] = [legalBoth[cb2], legalBoth[ca2]]
    expect(validateCubeState(legalBoth).valid).toBe(true)
  })

  it('detects impossible duplicate piece or impossible opposite-color edge', () => {
    // Swap one Yellow sticker on UF with one White sticker on DF -> White-Green & Yellow-Green... wait:
    // Swap F[1] (Green) with D[1] (White) -> UF becomes Yellow-White (impossible opposite colors!)
    const badEdge = cloneCube(createSolvedCube())
    badEdge[19] = 'W'
    badEdge[28] = 'G'
    const res = validateCubeState(badEdge)
    expect(res.valid).toBe(false)
    expect(res.issues.some((i) => i.code === 'INVALID_EDGE')).toBe(true)
  })
})
