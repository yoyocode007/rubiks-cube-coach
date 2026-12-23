import { describe, expect, it } from 'vitest'
import {
  countDaisyPetals,
  countSolvedWhiteCrossEdges,
  detectBeginnerStage,
  isMiddleLayerSolved,
  isWhiteCrossSolved,
  isWhiteLayerSolved,
  isYellowCrossSolved,
  isYellowEdgesSolved,
} from '../../cube/beginnerSolver'
import { applyMoves, isSolved, parseMoveSequence } from '../../cube/cubeModel'
import { getVisibleFaceletsForStage } from '../../cube/stageMask'
import { validateCubeState } from '../../cube/validator'
import { CURRICULUM_STAGES } from '../curriculum'

describe('7-Step Curriculum stage accuracy & pedagogical progression', () => {
  it('contains all 7 stages and every case setupState is 100% mathematically legal', () => {
    expect(CURRICULUM_STAGES).toHaveLength(7)
    for (let i = 0; i < 7; i++) {
      expect(CURRICULUM_STAGES[i].id).toBe(i + 1)
      expect(CURRICULUM_STAGES[i].cases.length).toBeGreaterThanOrEqual(2)
      for (const c of CURRICULUM_STAGES[i].cases) {
        const v = validateCubeState(c.setupState)
        expect(v.valid, `Case ${c.id} has invalid setupState: ${JSON.stringify(v.issues)}`).toBe(true)
        expect(c.demoMoves.length).toBeGreaterThan(0)
        if (c.moveNotes) {
          expect(c.moveNotes.length, `Case ${c.id} moveNotes length mismatch`).toBe(c.demoMoves.length)
        }
      }
    }
  })

  it('never prematurely solves the entire cube in Steps 1 through 6', () => {
    for (const stage of CURRICULUM_STAGES) {
      if (stage.id === 7) continue
      for (const c of stage.cases) {
        const after = applyMoves(c.setupState, c.demoMoves)
        expect(
          isSolved(after),
          `Stage ${stage.id} case ${c.id} must NOT solve the entire cube prematurely!`,
        ).toBe(false)
      }
    }
  })

  it('Stage 1 (Daisy): builds a 4-petal Daisy from a non-Daisy cube without solving the White Cross', () => {
    const stage1 = CURRICULUM_STAGES[0]
    for (const c of stage1.cases) {
      expect(countDaisyPetals(c.setupState), `${c.id} should start with < 4 petals`).toBeLessThan(4)
      const after = applyMoves(c.setupState, c.demoMoves)
      expect(countDaisyPetals(after), `${c.id} must finish with 4 White petals`).toBe(4)
      expect(isWhiteCrossSolved(after)).toBe(false)
    }
  })

  it('Stage 2 (White Cross): EVERY case starts from a real 4-petal Daisy (0 solved bottom cross edges), and default case builds the full White Cross!', () => {
    const stage2 = CURRICULUM_STAGES[1]
    for (const c of stage2.cases) {
      expect(countDaisyPetals(c.setupState), `${c.id} must start from a full 4-petal Daisy`).toBe(4)
      expect(countSolvedWhiteCrossEdges(c.setupState), `${c.id} must start with 0 White Cross edges solved`).toBe(0)
      expect(detectBeginnerStage(c.setupState).stage).toBe(2)
    }

    // Default case 0 must complete the ENTIRE White Cross (all 4 petals) without solving the rest of the cube!
    const fullCross = stage2.cases[0]
    expect(fullCross.id).toBe('cross-full-4')
    const afterFull = applyMoves(fullCross.setupState, fullCross.demoMoves)
    expect(isWhiteCrossSolved(afterFull)).toBe(true)
    expect(isWhiteLayerSolved(afterFull)).toBe(false)
    expect(isSolved(afterFull)).toBe(false)
    expect(detectBeginnerStage(afterFull).stage).toBe(3)

    // Single-petal cases drop exactly 1 petal from the Daisy to the White Cross
    for (const singleId of ['cross-match-flip', 'cross-already-matched']) {
      const c = stage2.cases.find((x) => x.id === singleId)!
      const after = applyMoves(c.setupState, c.demoMoves)
      expect(countSolvedWhiteCrossEdges(after)).toBe(1)
      expect(countDaisyPetals(after)).toBe(3)
    }
  })

  it('Stage 3 (White Corners): starts from solved White Cross only and finishes the White Layer only', () => {
    const stage3 = CURRICULUM_STAGES[2]
    for (const c of stage3.cases) {
      expect(isWhiteCrossSolved(c.setupState), `${c.id} must start with solved White Cross`).toBe(true)
      expect(isWhiteLayerSolved(c.setupState)).toBe(false)
      const after = applyMoves(c.setupState, c.demoMoves)
      expect(isWhiteLayerSolved(after), `${c.id} must finish the White bottom layer`).toBe(true)
      expect(isMiddleLayerSolved(after), `${c.id} must NOT already have middle layer solved`).toBe(false)
    }
  })

  it('Stage 4 (Middle Layer Edges): starts from solved White Layer only and finishes Bottom 2 Layers only', () => {
    const stage4 = CURRICULUM_STAGES[3]
    for (const c of stage4.cases) {
      expect(isWhiteLayerSolved(c.setupState), `${c.id} must start with solved White Layer`).toBe(true)
      expect(isMiddleLayerSolved(c.setupState)).toBe(false)
      const after = applyMoves(c.setupState, c.demoMoves)
      expect(isMiddleLayerSolved(after), `${c.id} must finish the Middle Layer`).toBe(true)
      expect(isYellowCrossSolved(after), `${c.id} must NOT already have Yellow Cross solved`).toBe(false)
    }
  })

  it('Stage 5 (Yellow Cross): matches exact Bar, 9 o\'clock L-Shape, and Dot on a real F2L cube and builds Yellow Cross only', () => {
    const stage5 = CURRICULUM_STAGES[4]
    const bar = stage5.cases.find((c) => c.id === 'yc-bar')!
    const lshape = stage5.cases.find((c) => c.id === 'yc-lshape')!
    const dot = stage5.cases.find((c) => c.id === 'yc-dot')!

    for (const c of stage5.cases) {
      expect(isMiddleLayerSolved(c.setupState)).toBe(true)
      expect(isYellowCrossSolved(c.setupState)).toBe(false)
    }

    // Horizontal Bar
    expect(bar.setupState[3]).toBe('Y')
    expect(bar.setupState[5]).toBe('Y')
    expect(bar.setupState[1]).not.toBe('Y')
    expect(bar.setupState[7]).not.toBe('Y')
    expect(isYellowCrossSolved(applyMoves(bar.setupState, bar.demoMoves))).toBe(true)

    // L-Shape at 9 o'clock
    expect(lshape.setupState[1]).toBe('Y')
    expect(lshape.setupState[3]).toBe('Y')
    expect(lshape.setupState[5]).not.toBe('Y')
    expect(lshape.setupState[7]).not.toBe('Y')
    expect(isYellowCrossSolved(applyMoves(lshape.setupState, lshape.demoMoves))).toBe(true)

    // Dot
    expect([dot.setupState[1], dot.setupState[3], dot.setupState[5], dot.setupState[7]].filter((c) => c === 'Y')).toHaveLength(0)
    expect(isYellowCrossSolved(applyMoves(dot.setupState, dot.demoMoves))).toBe(true)
  })

  it('Stage 6 (Yellow Edges): matches exact Adjacent and Opposite cases and aligns Yellow Edges without solving corners', () => {
    const stage6 = CURRICULUM_STAGES[5]
    const adj = stage6.cases.find((c) => c.id === 'ye-adj')!
    const opp = stage6.cases.find((c) => c.id === 'ye-opp')!

    expect(adj.setupState[46]).toBe(adj.setupState[49])
    expect(adj.setupState[10]).toBe(adj.setupState[13])
    expect(adj.setupState[19]).not.toBe(adj.setupState[22])
    const afterAdj = applyMoves(adj.setupState, adj.demoMoves)
    expect(isYellowEdgesSolved(afterAdj)).toBe(true)
    expect(isSolved(afterAdj)).toBe(false)

    expect(opp.setupState[19]).toBe(opp.setupState[22])
    expect(opp.setupState[46]).toBe(opp.setupState[49])
    expect(opp.setupState[10]).not.toBe(opp.setupState[13])
    const afterOpp = applyMoves(opp.setupState, opp.demoMoves)
    expect(isYellowEdgesSolved(afterOpp)).toBe(true)
    expect(isSolved(afterOpp)).toBe(false)
  })

  it('Stage 7 (Yellow Corners): Part A positions corners (still twisted), Part B Grand Finale solves the entire cube!', () => {
    const stage7 = CURRICULUM_STAGES[6]
    const partA = stage7.cases.find((c) => c.id === 'yc-one-good')!
    const partB = stage7.cases.find((c) => c.id === 'yc-twist-finale')!

    const afterA = applyMoves(partA.setupState, partA.demoMoves)
    expect(isYellowEdgesSolved(afterA)).toBe(true)
    expect(isSolved(afterA)).toBe(false)

    expect(isSolved(partB.setupState)).toBe(false)
    const afterB = applyMoves(partB.setupState, partB.demoMoves)
    expect(isSolved(afterB)).toBe(true)
  })

  it('stageMask keeps exact piece-count visibility invariant across arbitrary moves and flips', () => {
    const base = CURRICULUM_STAGES[1].cases[0].setupState
    const turned = applyMoves(base, parseMoveSequence('R U F2 y z2'))

    const countVisible = (mask: boolean[]) => mask.filter(Boolean).length

    expect(countVisible(getVisibleFaceletsForStage(base, 1))).toBe(14)
    expect(countVisible(getVisibleFaceletsForStage(turned, 1))).toBe(14)
    expect(countVisible(getVisibleFaceletsForStage(base, 2))).toBe(14)
    expect(countVisible(getVisibleFaceletsForStage(base, 3))).toBe(26)
    expect(countVisible(getVisibleFaceletsForStage(base, 4))).toBe(34)
    expect(countVisible(getVisibleFaceletsForStage(base, 5))).toBe(38)
    expect(countVisible(getVisibleFaceletsForStage(base, 6))).toBe(42)
    expect(countVisible(getVisibleFaceletsForStage(base, 7))).toBe(54)
  })
})
