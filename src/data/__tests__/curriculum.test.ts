import { describe, expect, it } from 'vitest'
import { countDaisyPetals, isYellowCrossSolved, isYellowEdgesSolved } from '../../cube/beginnerSolver'
import { applyMoves, isSolved } from '../../cube/cubeModel'
import { validateCubeState } from '../../cube/validator'
import { CURRICULUM_STAGES } from '../curriculum'

describe('7-Step Curriculum interactive case cards', () => {
  it('contains all 7 stages and every case setupState is 100% mathematically legal', () => {
    expect(CURRICULUM_STAGES).toHaveLength(7)
    for (let i = 0; i < 7; i++) {
      expect(CURRICULUM_STAGES[i].id).toBe(i + 1)
      expect(CURRICULUM_STAGES[i].cases.length).toBeGreaterThanOrEqual(2)
      for (const c of CURRICULUM_STAGES[i].cases) {
        const v = validateCubeState(c.setupState)
        expect(v.valid, `Case ${c.id} has invalid setupState: ${JSON.stringify(v.issues)}`).toBe(true)
        expect(c.demoMoves.length).toBeGreaterThan(0)
      }
    }
  })

  it('verifies Stage 1 Daisy cases end with 4 white petals on top', () => {
    const stage1 = CURRICULUM_STAGES[0]
    for (const c of stage1.cases) {
      expect(countDaisyPetals(c.setupState)).toBeLessThan(4)
      const after = applyMoves(c.setupState, c.demoMoves)
      expect(countDaisyPetals(after)).toBe(4)
    }
  })

  it('verifies Stage 5 Yellow Cross cases match exact Bar, L-shape (9 o\'clock), and Dot patterns', () => {
    const stage5 = CURRICULUM_STAGES[4]
    const bar = stage5.cases.find((c) => c.id === 'yc-bar')!
    const lshape = stage5.cases.find((c) => c.id === 'yc-lshape')!
    const dot = stage5.cases.find((c) => c.id === 'yc-dot')!

    // Horizontal Bar: U[3] & U[5] yellow, U[1] & U[7] not yellow
    expect(bar.setupState[3]).toBe('Y')
    expect(bar.setupState[5]).toBe('Y')
    expect(bar.setupState[1]).not.toBe('Y')
    expect(bar.setupState[7]).not.toBe('Y')
    expect(isYellowCrossSolved(applyMoves(bar.setupState, bar.demoMoves))).toBe(true)

    // L-Shape at 9 o'clock: U[1] & U[3] yellow, U[5] & U[7] not yellow
    expect(lshape.setupState[1]).toBe('Y')
    expect(lshape.setupState[3]).toBe('Y')
    expect(lshape.setupState[5]).not.toBe('Y')
    expect(lshape.setupState[7]).not.toBe('Y')
    expect(isYellowCrossSolved(applyMoves(lshape.setupState, lshape.demoMoves))).toBe(true)

    // Dot: 0 yellow edges on U
    expect([dot.setupState[1], dot.setupState[3], dot.setupState[5], dot.setupState[7]].filter((c) => c === 'Y')).toHaveLength(0)
    expect(isYellowCrossSolved(applyMoves(dot.setupState, dot.demoMoves))).toBe(true)
  })

  it('verifies Stage 6 Yellow Edges Adjacent and Opposite cases match exact descriptions and solve edges', () => {
    const stage6 = CURRICULUM_STAGES[5]
    const adj = stage6.cases.find((c) => c.id === 'ye-adj')!
    const opp = stage6.cases.find((c) => c.id === 'ye-opp')!

    // Adjacent: Back & Right match, Front & Left swapped
    expect(adj.setupState[46]).toBe(adj.setupState[49]) // B matches
    expect(adj.setupState[10]).toBe(adj.setupState[13]) // R matches
    expect(adj.setupState[19]).not.toBe(adj.setupState[22]) // F doesn't match
    expect(isYellowEdgesSolved(applyMoves(adj.setupState, adj.demoMoves))).toBe(true)

    // Opposite: Front & Back match, Left & Right swapped
    expect(opp.setupState[19]).toBe(opp.setupState[22])
    expect(opp.setupState[46]).toBe(opp.setupState[49])
    expect(opp.setupState[10]).not.toBe(opp.setupState[13])
    expect(opp.setupState[37]).not.toBe(opp.setupState[40])
    expect(isYellowEdgesSolved(applyMoves(opp.setupState, opp.demoMoves))).toBe(true)
  })

  it('verifies Stages 2, 3, 4, 7 demoMoves reach a completely solved goal state', () => {
    for (const stage of CURRICULUM_STAGES) {
      if (stage.id === 1) continue
      for (const c of stage.cases) {
        const after = applyMoves(c.setupState, c.demoMoves)
        expect(isSolved(after), `Stage ${stage.id} case ${c.id} did not reach solved state`).toBe(true)
      }
    }
  })
})
