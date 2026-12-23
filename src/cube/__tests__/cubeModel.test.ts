import { describe, expect, it } from 'vitest'
import {
  applyMove,
  applyMoves,
  createRng,
  createScrambledCube,
  createSolvedCube,
  invertMove,
  invertMoves,
  isSolved,
  MOVE_INFO,
  parseMoveSequence,
  statesEqual,
} from '../cubeModel'
import type { Move } from '../types'

describe('cubeModel mechanics & exact inverses', () => {
  it('starts in canonical solved state (Yellow on Top, White on Bottom, Green in Front, Orange Right)', () => {
    const cube = createSolvedCube()
    expect(cube).toHaveLength(54)
    expect(isSolved(cube)).toBe(true)
    expect(cube[4]).toBe('Y')   // U center
    expect(cube[13]).toBe('O')  // R center
    expect(cube[22]).toBe('G')  // F center
    expect(cube[31]).toBe('W')  // D center
    expect(cube[40]).toBe('R')  // L center
    expect(cube[49]).toBe('B')  // B center
  })

  it('satisfies M followed by M\' = identity for every single move and rotation', () => {
    const solved = createSolvedCube()
    const rng = createRng(42)
    const { state: scrambled } = createScrambledCube(20, rng)

    for (const move of Object.keys(MOVE_INFO) as Move[]) {
      const inv = invertMove(move)
      expect(statesEqual(applyMoves(solved, [move, inv]), solved)).toBe(true)
      expect(statesEqual(applyMoves(scrambled, [move, inv]), scrambled)).toBe(true)
      expect(statesEqual(applyMoves(scrambled, [inv, move]), scrambled)).toBe(true)
    }
  })

  it('has exact order 4 for quarter turns and order 2 for double turns', () => {
    const solved = createSolvedCube()
    for (const move of Object.keys(MOVE_INFO) as Move[]) {
      const isDouble = move.endsWith('2')
      const order = isDouble ? 2 : 4
      let cur = solved
      for (let i = 1; i < order; i++) {
        cur = applyMove(cur, move)
        expect(statesEqual(cur, solved)).toBe(false)
      }
      cur = applyMove(cur, move)
      expect(statesEqual(cur, solved)).toBe(true)
    }
  })

  it('matches physical 3D face directions for R, U, F, L, D, B', () => {
    const solved = createSolvedCube()

    // R ("Right Side UP"): Front right column (Green) moves to Up right column (U[2,5,8])
    const afterR = applyMove(solved, 'R')
    expect([afterR[2], afterR[5], afterR[8]]).toEqual(['G', 'G', 'G'])
    // White right column moves to Front right column (F[2,5,8] = indices 20,23,26)
    expect([afterR[20], afterR[23], afterR[26]]).toEqual(['W', 'W', 'W'])

    // U ("Top to the LEFT"): Right top row (Orange) moves to Front top row (F[0,1,2] = 18,19,20)
    const afterU = applyMove(solved, 'U')
    expect([afterU[18], afterU[19], afterU[20]]).toEqual(['O', 'O', 'O'])
    // Front top row (Green) moves to Left top row (L[0,1,2] = 36,37,38)
    expect([afterU[36], afterU[37], afterU[38]]).toEqual(['G', 'G', 'G'])

    // F ("Front Clockwise"): Up bottom row (Yellow) moves to Right left column (R[0,3,6] = 9,12,15)
    const afterF = applyMove(solved, 'F')
    expect([afterF[9], afterF[12], afterF[15]]).toEqual(['Y', 'Y', 'Y'])

    // z2 ("Flip upside-down"): White moves to U, Yellow to D, Green stays Front, Red moves Right, Orange Left
    const afterZ2 = applyMove(solved, 'z2')
    expect(afterZ2[4]).toBe('W')
    expect(afterZ2[31]).toBe('Y')
    expect(afterZ2[22]).toBe('G')
    expect(afterZ2[13]).toBe('R')
    expect(afterZ2[40]).toBe('O')

    // E ("Delicious Sandwich RIGHT", follows D): Front middle row (Green) moves to Right middle row (R[3,4,5]=12,13,14)
    const afterE = applyMove(solved, 'E')
    expect([afterE[12], afterE[13], afterE[14]]).toEqual(['G', 'G', 'G'])
    // E' ("Delicious Sandwich LEFT"): Front middle row (Green) moves to Left middle row (L[3,4,5]=39,40,41)
    const afterEp = applyMove(solved, "E'")
    expect([afterEp[39], afterEp[40], afterEp[41]]).toEqual(['G', 'G', 'G'])

    // M ("Middle Column DOWN", follows L): Top middle column (Yellow) moves to Front middle column (F[1,4,7]=19,22,25)
    const afterM = applyMove(solved, 'M')
    expect([afterM[19], afterM[22], afterM[25]]).toEqual(['Y', 'Y', 'Y'])
    // M' ("Middle Column UP"): Front middle column (Green) moves to Top middle column (U[1,4,7]=1,4,7)
    const afterMp = applyMove(solved, "M'")
    expect([afterMp[1], afterMp[4], afterMp[7]]).toEqual(['G', 'G', 'G'])
  })

  it('satisfies classic Rubik & EasiestSolve group orders (Triggers=6, Sune=6, Aa-Perm=3, Ub-Perm=3, RU=105)', () => {
    const solved = createSolvedCube()

    // (R U R' U')^6 === identity
    const rt = parseMoveSequence("R U R' U'")
    let cur = solved
    for (let i = 0; i < 6; i++) cur = applyMoves(cur, rt)
    expect(statesEqual(cur, solved)).toBe(true)

    // EasiestSolve Step 6 Yellow Fish (Sune): (R U R' U R U2 R')^6 === identity
    const sune = parseMoveSequence("R U R' U R U2 R'")
    cur = solved
    for (let i = 0; i < 6; i++) cur = applyMoves(cur, sune)
    expect(statesEqual(cur, solved)).toBe(true)

    // EasiestSolve Step 7 Thumbs Up (Aa-Perm): (R' F R' B2 R F' R' B2 R2)^3 === identity
    const aaPerm = parseMoveSequence("R' F R' B2 R F' R' B2 R2")
    cur = solved
    for (let i = 0; i < 3; i++) cur = applyMoves(cur, aaPerm)
    expect(statesEqual(cur, solved)).toBe(true)

    // EasiestSolve Step 8 Finish Him! (Ub-Perm): (R2 U R U R' U' R' U' R' U R')^3 === identity
    const ubPerm = parseMoveSequence("R2 U R U R' U' R' U' R' U R'")
    cur = solved
    for (let i = 0; i < 3; i++) cur = applyMoves(cur, ubPerm)
    expect(statesEqual(cur, solved)).toBe(true)

    // (R U)^105 === identity
    cur = solved
    for (let i = 0; i < 105; i++) cur = applyMoves(cur, ['R', 'U'])
    expect(statesEqual(cur, solved)).toBe(true)
  })

  it('inverts arbitrary random scrambles cleanly back to solved', () => {
    const rng = createRng(2026)
    for (let i = 0; i < 50; i++) {
      const { state, scramble } = createScrambledCube(30, rng)
      const back = applyMoves(state, invertMoves(scramble))
      expect(isSolved(back)).toBe(true)
    }
  })
})
