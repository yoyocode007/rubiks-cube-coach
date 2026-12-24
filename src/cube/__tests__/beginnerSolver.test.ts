import { describe, expect, it } from 'vitest'
import {
  detectBeginnerStage,
  generatePracticeCubeForStage,
  solveBeginnerMethod,
} from '../beginnerSolver'
import {
  applyMoves,
  createRng,
  createScrambledCube,
  createSolvedCube,
  isSolved,
  parseMoveSequence,
  statesEqual,
} from '../cubeModel'
import { FACE_CENTER_INDEX, type BeginnerStageId, type CubeState, type Move } from '../types'

function assertPlanSolvesCleanly(initial: CubeState): void {
  const plan = solveBeginnerMethod(initial)
  let cur = initial
  let lastStage = 0

  for (const step of plan.steps) {
    expect(step.moves.length).toBeGreaterThan(0)
    expect(statesEqual(cur, step.beforeState)).toBe(true)
    expect(step.stage).toBeGreaterThanOrEqual(lastStage)
    lastStage = step.stage
    cur = applyMoves(cur, step.moves)
    expect(statesEqual(cur, step.afterState)).toBe(true)
  }

  expect(isSolved(cur)).toBe(true)
  expect(statesEqual(cur, plan.finalState)).toBe(true)
}

describe('Deterministic 8-Step EasiestSolve Beginner Solver', () => {
  it('achieves 100% solve success across 1,500 random legal scrambles without looping', () => {
    const rng = createRng(20261223)
    const TOTAL = 1500
    let maxMoves = 0
    let totalMovesSum = 0

    for (let i = 0; i < TOTAL; i++) {
      const scrambleLen = 20 + (i % 15)
      const { state } = createScrambledCube(scrambleLen, rng)
      const plan = solveBeginnerMethod(state)

      expect(plan.alreadySolved).toBe(false)
      expect(isSolved(plan.finalState)).toBe(true)

      // Independently replay every move from the initial state to prove zero hallucination
      const allMoves = plan.steps.flatMap((s) => s.moves)
      expect(allMoves.length).toBe(plan.totalMoves)
      expect(isSolved(applyMoves(state, allMoves))).toBe(true)

      // Verify monotonic stage progression and step snapshots on sampled runs
      if (i % 10 === 0) {
        assertPlanSolvesCleanly(state)
      }

      if (plan.totalMoves > maxMoves) maxMoves = plan.totalMoves
      totalMovesSum += plan.totalMoves
    }

    const avgMoves = totalMovesSum / TOTAL
    // EasiestSolve method with explicit Step 4 ABCs + Fix Your Whites averages ~120-210 moves, never loops
    expect(avgMoves).toBeGreaterThan(40)
    expect(avgMoves).toBeLessThan(260)
    expect(maxMoves).toBeLessThan(380)
  }, 30000)

  it('handles already solved cube cleanly (stage 9 = Solved)', () => {
    const solved = createSolvedCube()
    const plan = solveBeginnerMethod(solved)
    expect(plan.alreadySolved).toBe(true)
    expect(plan.detectedStage).toBe(9)
    expect(plan.steps).toHaveLength(0)
    expect(plan.totalMoves).toBe(0)
  })

  it('solves classic tricky patterns: Superflip, Checkerboard, single moves, and arbitrary starting rotations', () => {
    const solved = createSolvedCube()

    // Classic 20-move Superflip (all 12 edges flipped in place)
    const superflip = applyMoves(
      solved,
      parseMoveSequence("U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2"),
    )
    assertPlanSolvesCleanly(superflip)

    // Checkerboard
    const checkerboard = applyMoves(solved, parseMoveSequence('R2 L2 U2 D2 F2 B2'))
    assertPlanSolvesCleanly(checkerboard)

    // 1-move away from solved
    for (const m of ['R', "R'", 'U', "U'", 'F', "F'", 'D', "D'", 'L', "L'", 'B', "B'"] as Move[]) {
      assertPlanSolvesCleanly(applyMoves(solved, [m]))
    }

    // Starting with non-standard center orientation (White on top, Green on top, Red on top, etc.)
    const { state: scrambled } = createScrambledCube(24, createRng(555))
    const rotations: Move[][] = [['x'], ["x'"], ['z'], ["z'"], ['z2'], ['x', 'y'], ['z', 'y2']]
    for (const rot of rotations) {
      const rotated = applyMoves(scrambled, rot)
      const plan = solveBeginnerMethod(rotated)
      expect(plan.steps[0].stage).toBe(0) // Guides kid to put Yellow on top first!
      assertPlanSolvesCleanly(rotated)
    }
  })

  it('detects every EasiestSolve stage 1..8 accurately and orients practice cubes for each step', () => {
    const stages: BeginnerStageId[] = [1, 2, 3, 4, 5, 6, 7, 8]
    for (const stage of stages) {
      const practiceCube = generatePracticeCubeForStage(stage, 1000 + stage * 13)
      const detected = detectBeginnerStage(practiceCube)
      expect(detected.stage).toBe(stage)

      // Check authentic EasiestSolve holding orientation for each practice stage:
      if (stage === 3) {
        // Step 3 Lost Dogs: White Plus on TOP!
        expect(practiceCube[FACE_CENTER_INDEX.U]).toBe('W')
      } else if (stage === 4) {
        // Step 4 ABC's: Yellow in FRONT, White in BACK!
        expect(practiceCube[FACE_CENTER_INDEX.F]).toBe('Y')
        expect(practiceCube[FACE_CENTER_INDEX.B]).toBe('W')
      } else {
        // Steps 1, 2, 5, 6, 7, 8: Yellow on TOP!
        expect(practiceCube[FACE_CENTER_INDEX.U]).toBe('Y')
      }

      const plan = solveBeginnerMethod(practiceCube)
      expect(plan.detectedStage).toBe(stage)
      // Must start coaching directly at the detected stage (no unnecessary regressions or orientation resets!)
      expect(plan.steps[0].stage).toBe(stage)
      assertPlanSolvesCleanly(practiceCube)
    }
  })

  it('detects mid-Stage-2 cube (2 White Plus edges done, 2 Daisy petals left) without undoing completed edges', () => {
    const solved = createSolvedCube()
    const halfCross = applyMoves(solved, parseMoveSequence('F2 R2 U'))
    const detected = detectBeginnerStage(halfCross)
    expect(detected.stage).toBe(2)

    const plan = solveBeginnerMethod(halfCross)
    expect(plan.steps[0].stage).toBe(2)
    assertPlanSolvesCleanly(halfCross)
  })

  it('solves all 7 Yellow-Plus states via EasiestSolve 4 Ocean Friends (Fish, Turtle, Crab, Starfish) in 1–3 rounds without looping', () => {
    // Generate all 7 non-solved Yellow-Plus OLL cases reachable from solved via U and Sune
    const sune = parseMoveSequence("R U R' U R U2 R'")
    const visited = new Map<string, CubeState>()
    const queue: CubeState[] = [createSolvedCube()]
    const keyOf = (s: CubeState) => [0, 2, 6, 8, 9, 11, 18, 20, 36, 38, 45, 47].map((i) => (s[i] === 'Y' ? 'Y' : '.')).join('')
    visited.set(keyOf(queue[0]), queue[0])
    while (queue.length > 0) {
      const cur = queue.shift()!
      for (const seq of [['U'] as Move[], sune]) {
        const nxt = applyMoves(cur, seq)
        const k = keyOf(nxt)
        if (!visited.has(k)) {
          visited.set(k, nxt)
          queue.push(nxt)
        }
      }
    }

    const seenCreatures = new Set<string>()
    for (const st of visited.values()) {
      const yCorners = [st[0], st[2], st[6], st[8]].filter((c) => c === 'Y').length
      if (yCorners === 4) continue
      const plan = solveBeginnerMethod(st)
      const s6Steps = plan.steps.filter((step) => step.stage === 6)
      expect(s6Steps.length).toBeGreaterThanOrEqual(1)
      expect(s6Steps.length).toBeLessThanOrEqual(3)
      const firstTitle = s6Steps[0].title
      if (firstTitle.includes('Fish')) seenCreatures.add('Fish')
      if (firstTitle.includes('Turtle')) seenCreatures.add('Turtle')
      if (firstTitle.includes('Crab')) seenCreatures.add('Crab')
      if (firstTitle.includes('Starfish')) seenCreatures.add('Starfish')
      assertPlanSolvesCleanly(st)
    }

    expect([...seenCreatures].sort()).toEqual(['Crab', 'Fish', 'Starfish', 'Turtle'])
  })
})
