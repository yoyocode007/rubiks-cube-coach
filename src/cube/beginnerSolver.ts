import {
  applyMoves,
  createRng,
  createScrambledCube,
  findCubieCoordsByColors,
  isSolved,
} from './cubeModel'
import {
  COLOR_INFO,
  FACE_CENTER_INDEX,
  type BeginnerStageId,
  type CoachingStep,
  type Color,
  type CubeState,
  type Move,
  type SolvePlan,
} from './types'
import { validateCubeState } from './validator'

export const STAGE_NAMES: Record<BeginnerStageId, string> = {
  1: 'The Daisy',
  2: 'White Cross',
  3: 'White Corners',
  4: 'Middle Layer Edges',
  5: 'Yellow Cross',
  6: 'Yellow Edges',
  7: 'Yellow Corners',
}

const RIGHT_TRIGGER: Move[] = ['R', 'U', "R'", "U'"]
const LEFT_TRIGGER: Move[] = ["L'", "U'", 'L', 'U']
const YELLOW_CROSS_ALG: Move[] = ['F', 'R', 'U', "R'", "U'", "F'"]
const SUNE_ALG: Move[] = ['R', 'U', "R'", 'U', 'R', 'U2', "R'"]
const NIKLAS_ALG: Move[] = ['U', 'R', "U'", "L'", 'U', "R'", "U'", 'L']

const SAFETY_MAX_ITERATIONS = 40

/**
 * Find minimal whole-cube rotation (0 or 1 move) that places Yellow center on U (index 4).
 */
export function findMovesToYellowOnTop(state: CubeState): Move[] {
  const candidates: Move[][] = [[], ['x'], ["x'"], ['z'], ["z'"], ['z2']]
  for (const seq of candidates) {
    if (applyMoves(state, seq)[FACE_CENTER_INDEX.U] === 'Y') {
      return seq
    }
  }
  return []
}

// ---------- Stage Completion Predicates (assume Yellow center on U, White on D) ----------

export function countDaisyPetals(s: CubeState): number {
  let count = 0
  if (s[1] === 'W') count++
  if (s[3] === 'W') count++
  if (s[5] === 'W') count++
  if (s[7] === 'W') count++
  return count
}

export function isWhiteCrossSolved(s: CubeState): boolean {
  return (
    s[28] === 'W' && s[25] === s[22] && // DF
    s[32] === 'W' && s[16] === s[13] && // DR
    s[34] === 'W' && s[52] === s[49] && // DB
    s[30] === 'W' && s[43] === s[40]    // DL
  )
}

export function countSolvedWhiteCrossEdges(s: CubeState): number {
  let c = 0
  if (s[28] === 'W' && s[25] === s[22]) c++
  if (s[32] === 'W' && s[16] === s[13]) c++
  if (s[34] === 'W' && s[52] === s[49]) c++
  if (s[30] === 'W' && s[43] === s[40]) c++
  return c
}

export function isReadyForWhiteCrossStage(s: CubeState): boolean {
  if (isWhiteCrossSolved(s)) return false
  // All 4 white edges are either already solved in D cross OR sitting as white petals on U
  return countDaisyPetals(s) + countSolvedWhiteCrossEdges(s) === 4
}

export function isWhiteLayerSolved(s: CubeState): boolean {
  if (!isWhiteCrossSolved(s)) return false
  return (
    s[29] === 'W' && s[26] === s[22] && s[15] === s[13] && // DFR
    s[27] === 'W' && s[24] === s[22] && s[44] === s[40] && // DFL
    s[35] === 'W' && s[17] === s[13] && s[51] === s[49] && // DBR
    s[33] === 'W' && s[53] === s[49] && s[42] === s[40]    // DBL
  )
}

export function isMiddleLayerSolved(s: CubeState): boolean {
  if (!isWhiteLayerSolved(s)) return false
  return (
    s[23] === s[22] && s[12] === s[13] && // FR
    s[21] === s[22] && s[41] === s[40] && // FL
    s[48] === s[49] && s[14] === s[13] && // BR
    s[50] === s[49] && s[39] === s[40]    // BL
  )
}

export function isYellowCrossSolved(s: CubeState): boolean {
  if (!isMiddleLayerSolved(s)) return false
  return s[1] === 'Y' && s[3] === 'Y' && s[5] === 'Y' && s[7] === 'Y'
}

export function isYellowEdgesSolved(s: CubeState): boolean {
  if (!isYellowCrossSolved(s)) return false
  return (
    s[19] === s[22] &&
    s[10] === s[13] &&
    s[46] === s[49] &&
    s[37] === s[40]
  )
}

export function detectBeginnerStage(rawState: CubeState): {
  stage: BeginnerStageId | 8
  stageName: string
  message: string
} {
  if (isSolved(rawState)) {
    return {
      stage: 8,
      stageName: 'Solved!',
      message: 'Woohoo! Your cube is ALREADY completely solved!',
    }
  }

  const orientMoves = findMovesToYellowOnTop(rawState)
  const s = applyMoves(rawState, orientMoves)

  if (isYellowEdgesSolved(s)) {
    return {
      stage: 7,
      stageName: STAGE_NAMES[7],
      message: 'Amazing! Your Yellow Cross and Yellow Edges are done — you are on the final step: Step 7 (Yellow Corners)!',
    }
  }
  if (isYellowCrossSolved(s)) {
    return {
      stage: 6,
      stageName: STAGE_NAMES[6],
      message: 'Awesome progress! You have the Yellow Cross — you are on Step 6: Yellow Edges!',
    }
  }
  if (isMiddleLayerSolved(s)) {
    return {
      stage: 5,
      stageName: STAGE_NAMES[5],
      message: 'Way to go! Your bottom two layers are completely solved — you are on Step 5: Yellow Cross!',
    }
  }
  if (isWhiteLayerSolved(s)) {
    return {
      stage: 4,
      stageName: STAGE_NAMES[4],
      message: 'Nice work! Your whole White bottom layer is solved — you are on Step 4: Middle Layer Edges!',
    }
  }
  if (isWhiteCrossSolved(s)) {
    return {
      stage: 3,
      stageName: STAGE_NAMES[3],
      message: 'Great job! Your White Cross is solved — you are on Step 3: White Corners!',
    }
  }
  if (isReadyForWhiteCrossStage(s)) {
    return {
      stage: 2,
      stageName: STAGE_NAMES[2],
      message: 'Your Daisy petals are ready! You are on Step 2: White Cross!',
    }
  }
  return {
    stage: 1,
    stageName: STAGE_NAMES[1],
    message: 'Let\'s start at Step 1: The Daisy — putting 4 White petals around the Yellow center!',
  }
}

// ---------- Helpers for Builder ----------

interface SolverContext {
  state: CubeState
  steps: CoachingStep[]
  stepCounter: number
}

function pushStep(
  ctx: SolverContext,
  data: Omit<CoachingStep, 'id' | 'beforeState' | 'afterState'> & { moves: Move[] },
): void {
  if (data.moves.length === 0) return
  const beforeState = ctx.state
  const afterState = applyMoves(beforeState, data.moves)
  ctx.stepCounter++
  ctx.steps.push({
    id: `step-${ctx.stepCounter}`,
    ...data,
    beforeState,
    afterState,
  })
  ctx.state = afterState
}

function uTurns(times: number): Move[] {
  const n = ((times % 4) + 4) % 4
  if (n === 1) return ['U']
  if (n === 2) return ['U2']
  if (n === 3) return ["U'"]
  return []
}

function yTurns(times: number): Move[] {
  const n = ((times % 4) + 4) % 4
  if (n === 1) return ['y']
  if (n === 2) return ['y2']
  if (n === 3) return ["y'"]
  return []
}

function dTurns(times: number): Move[] {
  const n = ((times % 4) + 4) % 4
  if (n === 1) return ['D']
  if (n === 2) return ['D2']
  if (n === 3) return ["D'"]
  return []
}

function rotateUUntilSlotOpen(state: CubeState, uSlotIndex: 1 | 3 | 5 | 7): Move[] {
  for (let t = 0; t < 4; t++) {
    const seq = uTurns(t)
    const next = applyMoves(state, seq)
    if (next[uSlotIndex] !== 'W') return seq
  }
  return []
}

// ---------- Stage 1: The Daisy ----------

function solveStage1Daisy(ctx: SolverContext): void {
  if (isWhiteCrossSolved(ctx.state) || isReadyForWhiteCrossStage(ctx.state)) return

  let guard = 0
  while (countDaisyPetals(ctx.state) < 4) {
    if (++guard > SAFETY_MAX_ITERATIONS) {
      throw new Error('Stage 1 (Daisy) exceeded safety iteration limit')
    }
    const s = ctx.state

    // Search for a white edge not yet a petal on U, scanning all 4 y-rotations so we act on Front/Right
    let acted = false

    // Priority 1: Middle layer white edge (1 move up after opening top slot!)
    for (let y = 0; y < 4 && !acted; y++) {
      const ySeq = yTurns(y)
      const r = applyMoves(s, ySeq)
      if (r[23] === 'W') {
        // FR edge, white on Front -> goes straight to U[5] with R!
        const openU = rotateUUntilSlotOpen(r, 5)
        const moves = [...ySeq, ...openU, 'R' as Move]
        pushStep(ctx, {
          stage: 1,
          stageName: STAGE_NAMES[1],
          title: 'Lift a White petal up from the middle',
          explanation:
            openU.length > 0
              ? 'First turn the Top layer so an empty spot is on the right, then turn the Right side UP to bring the White petal to the Yellow center.'
              : 'Turn the Right side UP to lift that White sticker right next to the Yellow center!',
          kidTip: 'Watch the White sticker ride up onto the Yellow top like an elevator.',
          voiceIntro: 'Let us lift a white petal from the middle layer up to the yellow center.',
          moves,
          highlightCubies: ['1,0,1'],
        })
        acted = true
      } else if (r[12] === 'W') {
        // FR edge, white on Right -> goes straight to U[7] with F'!
        const openU = rotateUUntilSlotOpen(r, 7)
        const moves = [...ySeq, ...openU, "F'" as Move]
        pushStep(ctx, {
          stage: 1,
          stageName: STAGE_NAMES[1],
          title: 'Swing a White petal up from the side',
          explanation:
            openU.length > 0
              ? 'Move an empty spot to the front of the Top layer, then turn the Front face counter-clockwise to lift the White petal up.'
              : 'Turn the Front face counter-clockwise to swing that White petal right onto the Yellow top!',
          kidTip: 'Make sure you never knock off a White petal you already placed.',
          voiceIntro: 'Let us swing this side white sticker up onto the daisy.',
          moves,
          highlightCubies: ['1,0,1'],
        })
        acted = true
      }
    }

    // Priority 2: Bottom layer with White facing Down (DF with D[1] === 'W') -> F2!
    for (let y = 0; y < 4 && !acted; y++) {
      const ySeq = yTurns(y)
      const r = applyMoves(s, ySeq)
      if (r[28] === 'W') {
        const openU = rotateUUntilSlotOpen(r, 7)
        const moves = [...ySeq, ...openU, 'F2' as Move]
        pushStep(ctx, {
          stage: 1,
          stageName: STAGE_NAMES[1],
          title: 'Flip a bottom White edge straight up',
          explanation:
            openU.length > 0
              ? 'Line up an open spot at the front of the Top layer, then turn the Front face TWICE (180°) to bring the bottom White sticker straight to the top.'
              : 'Turn the Front face TWICE (180°) to bring that bottom White sticker right up to the Daisy!',
          kidTip: 'A double turn (180°) sends a bottom edge straight to the top!',
          voiceIntro: 'There is a white edge hiding on the bottom. Let us flip it straight up to the daisy.',
          moves,
          highlightCubies: ['0,-1,1'],
        })
        acted = true
      }
    }

    // Priority 3: Bottom layer flipped (DF with F[7] === 'W') -> open U[7], F, open U[3], L'
    for (let y = 0; y < 4 && !acted; y++) {
      const ySeq = yTurns(y)
      const r = applyMoves(s, ySeq)
      if (r[25] === 'W') {
        const open1 = rotateUUntilSlotOpen(r, 7)
        const afterF = applyMoves(r, [...open1, 'F'])
        const open2 = rotateUUntilSlotOpen(afterF, 3)
        const moves: Move[] = [...ySeq, ...open1, 'F', ...open2, "L'"]
        pushStep(ctx, {
          stage: 1,
          stageName: STAGE_NAMES[1],
          title: 'Unflip a bottom White edge',
          explanation:
            'This bottom White sticker is facing forward instead of down. Turn the Front face once to move it to the middle layer, then lift the Left side UP to put it on the Daisy.',
          kidTip: 'If a White sticker faces you on the bottom, move it to the middle first, then straight up!',
          voiceIntro: 'This white edge is flipped on the bottom. Let us move it to the middle and lift it up.',
          moves,
          highlightCubies: ['0,-1,1'],
        })
        acted = true
      }
    }

    // Priority 4: Top layer flipped (UF with F[1] === 'W') -> F, open U[5], R
    for (let y = 0; y < 4 && !acted; y++) {
      const ySeq = yTurns(y)
      const r = applyMoves(s, ySeq)
      if (r[19] === 'W') {
        const afterF = applyMoves(r, ['F'])
        const open2 = rotateUUntilSlotOpen(afterF, 5)
        const moves: Move[] = [...ySeq, 'F', ...open2, 'R']
        pushStep(ctx, {
          stage: 1,
          stageName: STAGE_NAMES[1],
          title: 'Flip a top White sticker face-up',
          explanation:
            'This White edge is already on top, just flipped sideways! Turn the Front face once to put it in the middle, make room on top if needed, then turn the Right side UP.',
          kidTip: 'Front once, make room, Right UP — your flipped petal pops right into place!',
          voiceIntro: 'This top edge has white facing sideways. Let us flip it onto the yellow top.',
          moves,
          highlightCubies: ['0,1,1'],
        })
        acted = true
      }
    }

    if (!acted) {
      throw new Error('Stage 1 (Daisy) could not locate remaining white edge')
    }
  }
}

// ---------- Stage 2: White Cross ----------

function solveStage2WhiteCross(ctx: SolverContext): void {
  if (isWhiteCrossSolved(ctx.state)) return

  let guard = 0
  while (!isWhiteCrossSolved(ctx.state)) {
    if (++guard > SAFETY_MAX_ITERATIONS) {
      throw new Error('Stage 2 (White Cross) exceeded safety iteration limit')
    }
    const s = ctx.state
    let acted = false

    // Find any white petal on U (`U[7]`, `U[5]`, `U[1]`, `U[3]`) and match its side color to its center, then F2
    for (let y = 0; y < 4 && !acted; y++) {
      const ySeq = yTurns(y)
      const rotated = applyMoves(s, ySeq)
      const frontCenter = rotated[22]
      // Check if Front's D cross edge is already solved; if not, bring matching white petal to UF
      if (rotated[28] === 'W' && rotated[25] === frontCenter) continue

      for (let u = 0; u < 4; u++) {
        const uSeq = uTurns(u)
        const aligned = applyMoves(rotated, uSeq)
        if (aligned[7] === 'W' && aligned[19] === frontCenter) {
          const colorName = COLOR_INFO[frontCenter].name
          const moves: Move[] = [...ySeq, ...uSeq, 'F2']
          pushStep(ctx, {
            stage: 2,
            stageName: STAGE_NAMES[2],
            title: `Match ${colorName} petal and flip it down`,
            explanation: `Turn the Top layer until the White petal with ${colorName} lines up over the ${colorName} center, then turn the Front face TWICE (180°) to send it down to the White Cross!`,
            kidTip: `Always match the side color (${colorName} on ${colorName}) BEFORE flipping twice!`,
            voiceIntro: `Match the white and ${colorName} petal to the ${colorName} center, then flip the front face twice.`,
            moves,
            highlightCubies: findCubieCoordsByColors(s, ['W', frontCenter]),
          })
          acted = true
          break
        }
      }
    }

    if (!acted) {
      // Fallback: shouldn't happen after Stage 1, but re-run Stage 1 if a white edge is misplaced
      solveStage1Daisy(ctx)
    }
  }
}

// ---------- Stage 3: White Corners ----------

function cornerColorsAt(s: CubeState, indices: readonly [number, number, number]): Color[] {
  return [s[indices[0]], s[indices[1]], s[indices[2]]]
}

function sameColorSet(a: readonly Color[], b: readonly Color[]): boolean {
  if (a.length !== b.length) return false
  const sa = [...a].sort()
  const sb = [...b].sort()
  return sa.every((c, idx) => c === sb[idx])
}

function solveStage3WhiteCorners(ctx: SolverContext): void {
  if (isWhiteLayerSolved(ctx.state)) return

  let guard = 0
  while (!isWhiteLayerSolved(ctx.state)) {
    if (++guard > SAFETY_MAX_ITERATIONS) {
      throw new Error('Stage 3 (White Corners) exceeded safety iteration limit')
    }
    const s = ctx.state

    // Look for any White corner in the U layer: UFR(8,9,20), UFL(6,18,38), UBL(0,36,47), UBR(2,45,11)
    const uCorners: readonly [number, number, number][] = [
      [8, 9, 20],
      [6, 18, 38],
      [0, 36, 47],
      [2, 45, 11],
    ]
    const foundTopCorner = uCorners.find((idxs) => cornerColorsAt(s, idxs).includes('W'))

    if (foundTopCorner) {
      const pieceColors = cornerColorsAt(s, foundTopCorner)
      const sideColors = pieceColors.filter((c) => c !== 'W')
      const [c1, c2] = sideColors
      const pieceLabel = `White-${COLOR_INFO[c1].name}-${COLOR_INFO[c2].name}`

      // Rotate whole cube (y) so the piece's home slot is at DFR (F center & R center match c1, c2)
      let homeY = 0
      for (let y = 0; y < 4; y++) {
        const r = applyMoves(s, yTurns(y))
        if (sameColorSet([r[22], r[13]], sideColors)) {
          homeY = y
          break
        }
      }
      const ySeq = yTurns(homeY)
      const afterY = applyMoves(s, ySeq)

      // Turn U so the piece sits at UFR directly above DFR
      let alignU = 0
      for (let u = 0; u < 4; u++) {
        const r = applyMoves(afterY, uTurns(u))
        if (sameColorSet(cornerColorsAt(r, [8, 9, 20]), pieceColors)) {
          alignU = u
          break
        }
      }
      const uSeq = uTurns(alignU)
      const ready = applyMoves(afterY, uSeq)

      if (ready[9] === 'W') {
        // White faces Right -> 1x Right Trigger!
        pushStep(ctx, {
          stage: 3,
          stageName: STAGE_NAMES[3],
          title: `Drop ${pieceLabel} corner in (1× Right Trigger)`,
          explanation: `Line the ${pieceLabel} corner above its home slot between the ${COLOR_INFO[ready[22]].name} and ${COLOR_INFO[ready[13]].name} centers. White is facing RIGHT, so 1 Right Trigger drops it straight in!`,
          kidTip: 'Right Trigger: Right UP, Top LEFT, Right DOWN, Top RIGHT!',
          voiceIntro: `Line up the ${pieceLabel} corner on the front right, then do the Right Trigger once.`,
          algorithmName: 'Right Trigger',
          moves: [...ySeq, ...uSeq, ...RIGHT_TRIGGER],
          highlightCubies: findCubieCoordsByColors(s, pieceColors),
        })
      } else if (ready[20] === 'W') {
        // White faces Front -> rotate y so corner is at UFL with White facing Left, then 1x Left Trigger!
        const combinedY = yTurns((homeY + 1) % 4)
        // Recompute uSeq cleanly on combinedY frame so corner lands at UFL
        const afterCombinedY = applyMoves(s, combinedY)
        let alignLeftU = 0
        for (let u = 0; u < 4; u++) {
          const r = applyMoves(afterCombinedY, uTurns(u))
          if (sameColorSet(cornerColorsAt(r, [6, 18, 38]), pieceColors)) {
            alignLeftU = u
            break
          }
        }
        pushStep(ctx, {
          stage: 3,
          stageName: STAGE_NAMES[3],
          title: `Drop ${pieceLabel} corner in (1× Left Trigger)`,
          explanation: `Hold the ${pieceLabel} corner on the front-left above its home slot. White is facing LEFT, so 1 Left Trigger drops it cleanly into the bottom!`,
          kidTip: 'Left Trigger: Left UP, Top RIGHT, Left DOWN, Top LEFT!',
          voiceIntro: `Put the ${pieceLabel} corner on the front left, then do the Left Trigger once.`,
          algorithmName: 'Left Trigger',
          moves: [...combinedY, ...uTurns(alignLeftU), ...LEFT_TRIGGER],
          highlightCubies: findCubieCoordsByColors(s, pieceColors),
        })
      } else {
        // White faces Up (U[8] === 'W') -> 3x Right Trigger!
        pushStep(ctx, {
          stage: 3,
          stageName: STAGE_NAMES[3],
          title: `Flip & drop ${pieceLabel} corner (3× Right Trigger)`,
          explanation: `White is pointing straight UP on top! Line the ${pieceLabel} corner above its home slot and do the Right Trigger 3 times in a row until it clicks neatly into the bottom.`,
          kidTip: 'White on top always takes 3 Right Triggers — count "1, 2, 3" as you go!',
          voiceIntro: `White is pointing up on the ${pieceLabel} corner. Line it up on the front right and do the Right Trigger 3 times.`,
          algorithmName: 'Right Trigger × 3',
          moves: [...ySeq, ...uSeq, ...RIGHT_TRIGGER, ...RIGHT_TRIGGER, ...RIGHT_TRIGGER],
          highlightCubies: findCubieCoordsByColors(s, pieceColors),
        })
      }
    } else {
      // No White corner on U -> pop an unsolved bottom corner out from DFR using 1x Right Trigger
      let popY = 0
      for (let y = 0; y < 4; y++) {
        const r = applyMoves(s, yTurns(y))
        const dfrSolved = r[29] === 'W' && r[26] === r[22] && r[15] === r[13]
        if (!dfrSolved) {
          popY = y
          break
        }
      }
      const ySeq = yTurns(popY)
      pushStep(ctx, {
        stage: 3,
        stageName: STAGE_NAMES[3],
        title: 'Pop a stuck bottom corner up to the top',
        explanation:
          'A White corner is stuck in the bottom layer in the wrong spot or twisted. Hold it on the front-right and do 1 Right Trigger to pop it up to the top layer!',
        kidTip: 'Anytime a corner is stuck on the bottom, 1 Right Trigger lifts it right back out.',
        voiceIntro: 'A white corner is stuck in the bottom layer. Put it on the front right and do one Right Trigger to pop it up.',
        algorithmName: 'Right Trigger',
        moves: [...ySeq, ...RIGHT_TRIGGER],
        highlightCubies: ['1,-1,1'],
      })
    }
  }
}

// ---------- Stage 4: Middle Layer Edges ----------

function solveStage4MiddleEdges(ctx: SolverContext): void {
  if (isMiddleLayerSolved(ctx.state)) return

  let guard = 0
  while (!isMiddleLayerSolved(ctx.state)) {
    if (++guard > SAFETY_MAX_ITERATIONS) {
      throw new Error('Stage 4 (Middle Layer Edges) exceeded safety iteration limit')
    }
    const s = ctx.state

    // Look for a U-layer edge with NO Yellow sticker
    const uEdges: readonly [number, number][] = [
      [7, 19], // UF
      [5, 10], // UR
      [1, 46], // UB
      [3, 37], // UL
    ]
    const nonYellowEdge = uEdges.find(([uIdx, sideIdx]) => s[uIdx] !== 'Y' && s[sideIdx] !== 'Y')

    if (nonYellowEdge) {
      const topColor = s[nonYellowEdge[0]]
      const sideColor = s[nonYellowEdge[1]]
      const edgeName = `${COLOR_INFO[sideColor].name}-${COLOR_INFO[topColor].name}`

      // Rotate whole cube (y) so Front center matches sideColor
      let targetY = 0
      for (let y = 0; y < 4; y++) {
        if (applyMoves(s, yTurns(y))[22] === sideColor) {
          targetY = y
          break
        }
      }
      const ySeq = yTurns(targetY)
      const afterY = applyMoves(s, ySeq)

      // Turn U so that exact edge is at UF (F[1] === sideColor and U[7] === topColor)
      let alignU = 0
      for (let u = 0; u < 4; u++) {
        const r = applyMoves(afterY, uTurns(u))
        if (r[19] === sideColor && r[7] === topColor) {
          alignU = u
          break
        }
      }
      const uSeq = uTurns(alignU)
      const aligned = applyMoves(afterY, uSeq)

      if (topColor === aligned[13]) {
        // Needs to go RIGHT (into FR): U + Right Trigger + y + Left Trigger
        pushStep(ctx, {
          stage: 4,
          stageName: STAGE_NAMES[4],
          title: `Slide ${edgeName} edge to the RIGHT`,
          explanation: `Match ${COLOR_INFO[sideColor].name} on the front to make an upside-down T. Since ${COLOR_INFO[topColor].name} is on the RIGHT, turn Top away (LEFT), do the Right Trigger, turn the cube LEFT, and do the Left Trigger!`,
          kidTip: 'Going RIGHT? Push Top AWAY first, Right Trigger, turn cube, Left Trigger!',
          voiceIntro: `Match the ${edgeName} edge on front. It goes to the right: top left, Right Trigger, turn the cube left, then Left Trigger.`,
          algorithmName: 'Middle Edge Right',
          moves: [...ySeq, ...uSeq, 'U', ...RIGHT_TRIGGER, 'y', ...LEFT_TRIGGER],
          highlightCubies: findCubieCoordsByColors(s, [sideColor, topColor]),
        })
      } else {
        // Needs to go LEFT (into FL): U' + Left Trigger + y' + Right Trigger
        pushStep(ctx, {
          stage: 4,
          stageName: STAGE_NAMES[4],
          title: `Slide ${edgeName} edge to the LEFT`,
          explanation: `Match ${COLOR_INFO[sideColor].name} on the front to make an upside-down T. Since ${COLOR_INFO[topColor].name} is on the LEFT, turn Top away (RIGHT), do the Left Trigger, turn the cube RIGHT, and do the Right Trigger!`,
          kidTip: 'Going LEFT? Push Top AWAY first, Left Trigger, turn cube, Right Trigger!',
          voiceIntro: `Match the ${edgeName} edge on front. It goes to the left: top right, Left Trigger, turn the cube right, then Right Trigger.`,
          algorithmName: 'Middle Edge Left',
          moves: [...ySeq, ...uSeq, "U'", ...LEFT_TRIGGER, "y'", ...RIGHT_TRIGGER],
          highlightCubies: findCubieCoordsByColors(s, [sideColor, topColor]),
        })
      }
    } else {
      // All top edges contain Yellow -> pop an unsolved middle edge out of FR!
      let popY = 0
      for (let y = 0; y < 4; y++) {
        const r = applyMoves(s, yTurns(y))
        const frSolved = r[23] === r[22] && r[12] === r[13]
        if (!frSolved) {
          popY = y
          break
        }
      }
      const ySeq = yTurns(popY)
      pushStep(ctx, {
        stage: 4,
        stageName: STAGE_NAMES[4],
        title: 'Pop a stuck middle edge up to the top',
        explanation:
          'A middle edge is stuck in the wrong slot or flipped! Put it on the front-right and run the Right Move (Right Trigger, turn cube left, Left Trigger) to pop it out onto the top layer.',
        kidTip: 'Once it pops onto the top layer, you can slide it back in the right way!',
        voiceIntro: 'A middle edge is stuck in the wrong spot. Hold it on the front right and do Right Trigger, turn cube left, then Left Trigger to pop it out.',
        algorithmName: 'Pop Middle Edge',
        moves: [...ySeq, 'U', ...RIGHT_TRIGGER, 'y', ...LEFT_TRIGGER],
        highlightCubies: ['1,0,1'],
      })
    }
  }
}

// ---------- Stage 5: Yellow Cross ----------

function solveStage5YellowCross(ctx: SolverContext): void {
  if (isYellowCrossSolved(ctx.state)) return

  let guard = 0
  while (!isYellowCrossSolved(ctx.state)) {
    if (++guard > SAFETY_MAX_ITERATIONS) {
      throw new Error('Stage 5 (Yellow Cross) exceeded safety iteration limit')
    }
    const s = ctx.state
    const ub = s[1] === 'Y'
    const ul = s[3] === 'Y'
    const ur = s[5] === 'Y'
    const uf = s[7] === 'Y'

    if (ul && ur && !ub && !uf) {
      // Horizontal Bar -> F + Right Trigger + F' = Cross!
      pushStep(ctx, {
        stage: 5,
        stageName: STAGE_NAMES[5],
        title: 'Turn the Yellow Bar into the Yellow Cross!',
        explanation:
          'You have a horizontal Yellow Bar across the middle! Keep it going left-to-right and do Front Clockwise, Right Trigger, then Front Counter-Clockwise.',
        kidTip: 'Always hold the Yellow Bar horizontally (like a minus sign —), never up and down!',
        voiceIntro: 'You have the horizontal yellow bar. Do front clockwise, Right Trigger, then front counter-clockwise to make the yellow cross.',
        algorithmName: "F + Right Trigger + F'",
        moves: YELLOW_CROSS_ALG,
        highlightCubies: ['0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
      })
    } else if (ub && uf && !ul && !ur) {
      // Vertical Bar -> turn U to make it Horizontal, then F + Right Trigger + F'!
      pushStep(ctx, {
        stage: 5,
        stageName: STAGE_NAMES[5],
        title: 'Turn the Bar flat, then make the Yellow Cross!',
        explanation:
          'Your Yellow Bar is pointing up-and-down. Turn the Top once so the bar lies flat left-to-right, then do Front Clockwise, Right Trigger, Front Counter-Clockwise!',
        kidTip: 'Flatten the bar horizontally first, then F + Right Trigger + F prime!',
        voiceIntro: 'Turn the top layer so the yellow bar is flat left to right, then do front clockwise, Right Trigger, front counter-clockwise.',
        algorithmName: "U + F + Right Trigger + F'",
        moves: ['U', ...YELLOW_CROSS_ALG],
        highlightCubies: ['0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
      })
    } else if ((ub && ul) || (ul && uf) || (uf && ur) || (ur && ub)) {
      // L-Shape -> rotate U so it sits at Back & Left (9 o'clock / 12 o'clock: U[1] & U[3])
      let alignU = 0
      for (let u = 0; u < 4; u++) {
        const r = applyMoves(s, uTurns(u))
        if (r[1] === 'Y' && r[3] === 'Y') {
          alignU = u
          break
        }
      }
      pushStep(ctx, {
        stage: 5,
        stageName: STAGE_NAMES[5],
        title: 'Turn the Yellow L-Shape into a Yellow Bar',
        explanation:
          'You have the Yellow L-Shape! Turn the Top so the L points to the back-left corner (like 9 o\'clock on a clock), then do Front Clockwise, Right Trigger, Front Counter-Clockwise.',
        kidTip: 'Think "9 o\'clock" — back and left! One move turns the L-Shape into a horizontal Bar.',
        voiceIntro: 'Line up the yellow L shape at the back and left like 9 o clock, then do front clockwise, Right Trigger, front counter-clockwise.',
        algorithmName: "F + Right Trigger + F'",
        moves: [...uTurns(alignU), ...YELLOW_CROSS_ALG],
        highlightCubies: ['0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
      })
    } else {
      // Dot -> F + Right Trigger + F' turns Dot into L-Shape!
      pushStep(ctx, {
        stage: 5,
        stageName: STAGE_NAMES[5],
        title: 'Turn the Yellow Dot into an L-Shape',
        explanation:
          'Right now only the Yellow center dot is facing up — no problem! Do Front Clockwise, Right Trigger, Front Counter-Clockwise to grow an L-Shape.',
        kidTip: 'Every Yellow Cross goes in order: Dot → L-Shape → Bar → Cross!',
        voiceIntro: 'You have just the yellow dot. Do front clockwise, Right Trigger, front counter-clockwise to turn it into an L shape.',
        algorithmName: "F + Right Trigger + F'",
        moves: YELLOW_CROSS_ALG,
        highlightCubies: ['0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
      })
    }
  }
}

// ---------- Stage 6: Yellow Edges ----------

function getMatchedYellowEdgeFaces(s: CubeState): { f: boolean; r: boolean; b: boolean; l: boolean; count: number } {
  const f = s[19] === s[22]
  const r = s[10] === s[13]
  const b = s[46] === s[49]
  const l = s[37] === s[40]
  return { f, r, b, l, count: Number(f) + Number(r) + Number(b) + Number(l) }
}

function solveStage6YellowEdges(ctx: SolverContext): void {
  if (isYellowEdgesSolved(ctx.state)) return

  let guard = 0
  while (!isYellowEdgesSolved(ctx.state)) {
    if (++guard > SAFETY_MAX_ITERATIONS) {
      throw new Error('Stage 6 (Yellow Edges) exceeded safety iteration limit')
    }
    const s = ctx.state

    // Find best U turn maximizing matched side edges
    let bestU = 0
    let bestCount = -1
    for (let u = 0; u < 4; u++) {
      const m = getMatchedYellowEdgeFaces(applyMoves(s, uTurns(u)))
      if (m.count > bestCount) {
        bestCount = m.count
        bestU = u
      }
    }

    if (bestCount === 4) {
      pushStep(ctx, {
        stage: 6,
        stageName: STAGE_NAMES[6],
        title: 'Line up all 4 Yellow Cross edges!',
        explanation: 'All 4 edges are already in the right order — just turn the Top layer to match every side color to its center!',
        kidTip: 'Check all 4 sides — every color matches its center!',
        voiceIntro: 'Turn the top layer to snap all four yellow cross edges into place.',
        moves: uTurns(bestU),
        highlightCubies: ['0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
      })
      break
    }

    const aligned = applyMoves(s, uTurns(bestU))
    const m = getMatchedYellowEdgeFaces(aligned)
    const isAdjacent = (m.b && m.r) || (m.r && m.f) || (m.f && m.l) || (m.l && m.b)

    if (isAdjacent) {
      // Rotate whole cube so the 2 matching edges are in Back and Right
      let alignY = 0
      for (let y = 0; y < 4; y++) {
        const rm = getMatchedYellowEdgeFaces(applyMoves(aligned, yTurns(y)))
        if (rm.b && rm.r) {
          alignY = y
          break
        }
      }
      pushStep(ctx, {
        stage: 6,
        stageName: STAGE_NAMES[6],
        title: 'Swap the Front & Left edges (Sune!)',
        explanation:
          'Two matching edges are right next to each other! Put those two matching sides in the BACK and on the RIGHT, then do the Sune pattern (Up, Left, Down, Left, Up, Left-Left, Down) plus one last Top Left turn!',
        kidTip: 'Good edges go in BACK and RIGHT! Rhythm: "Up, Left, Down, Left, Up, Left-Left, Down, Left!"',
        voiceIntro: 'Put the two matching edges in the back and on the right, then do the Sune move and one final top left turn.',
        algorithmName: 'Sune + U',
        moves: [...uTurns(bestU), ...yTurns(alignY), ...SUNE_ALG, 'U'],
        highlightCubies: ['0,1,1', '-1,1,0'],
      })
    } else {
      // 2 Opposite edges match -> do Sune once to turn into Adjacent case!
      pushStep(ctx, {
        stage: 6,
        stageName: STAGE_NAMES[6],
        title: 'Switch opposite edges into neighbors (Sune!)',
        explanation:
          'Your two matching edges are across from each other (opposite sides). Do the Sune move once from here — that puts two matching edges right next to each other!',
        kidTip: 'Opposite matches? Just do Sune once, then match two neighbors!',
        voiceIntro: 'Your two matching edges are across from each other. Do Sune once to bring two matching edges next to each other.',
        algorithmName: 'Sune',
        moves: [...uTurns(bestU), ...SUNE_ALG],
        highlightCubies: ['0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
      })
    }
  }
}

// ---------- Stage 7: Yellow Corners (7a Position + 7b Flip & Twist Home) ----------

function isTopCornerInRightSpot(
  s: CubeState,
  cornerIndices: readonly [number, number, number],
  expectedCenters: readonly [Color, Color, Color],
): boolean {
  return sameColorSet(cornerColorsAt(s, cornerIndices), expectedCenters)
}

function getPositionedTopCorners(s: CubeState): {
  ufr: boolean
  ufl: boolean
  ubl: boolean
  ubr: boolean
  count: number
} {
  const u = s[4]
  const r = s[13]
  const f = s[22]
  const l = s[40]
  const b = s[49]
  const ufr = isTopCornerInRightSpot(s, [8, 9, 20], [u, r, f])
  const ufl = isTopCornerInRightSpot(s, [6, 18, 38], [u, f, l])
  const ubl = isTopCornerInRightSpot(s, [0, 36, 47], [u, l, b])
  const ubr = isTopCornerInRightSpot(s, [2, 45, 11], [u, b, r])
  return { ufr, ufl, ubl, ubr, count: Number(ufr) + Number(ufl) + Number(ubl) + Number(ubr) }
}

function solveStage7YellowCorners(ctx: SolverContext): void {
  if (isSolved(ctx.state)) return

  // Part 7a: Put all 4 Yellow corners in their correct spots (even if twisted) using Niklas
  let guard = 0
  while (getPositionedTopCorners(ctx.state).count < 4) {
    if (++guard > SAFETY_MAX_ITERATIONS) {
      throw new Error('Stage 7a (Position Yellow Corners) exceeded safety iteration limit')
    }
    const s = ctx.state
    const pos = getPositionedTopCorners(s)

    if (pos.count === 0) {
      pushStep(ctx, {
        stage: 7,
        stageName: STAGE_NAMES[7],
        title: 'Cycle corners to find a matching corner',
        explanation:
          'None of the 4 top corners are in their matching spot yet. Do the Corner Switcher move (Niklas) once — it will put at least 1 corner into its home spot!',
        kidTip: 'Corner Switcher rhythm: Top Left, Right Up, Top Right, Left Up, Top Left, Right Down, Top Right, Left Down!',
        voiceIntro: 'No top corners match their spot yet. Do the Corner Switcher move once to lock one corner into place.',
        algorithmName: 'Corner Switcher (Niklas)',
        moves: NIKLAS_ALG,
        highlightCubies: ['1,1,1', '-1,1,1', '-1,1,-1', '1,1,-1'],
      })
    } else {
      // Exactly 1 good corner -> put it at UFR (front-right), then apply Niklas
      let alignY = 0
      for (let y = 0; y < 4; y++) {
        if (getPositionedTopCorners(applyMoves(s, yTurns(y))).ufr) {
          alignY = y
          break
        }
      }
      pushStep(ctx, {
        stage: 7,
        stageName: STAGE_NAMES[7],
        title: 'Lock the good corner on Front-Right & cycle the rest',
        explanation:
          'You found a corner in its matching spot! Hold that good corner at the FRONT-RIGHT, then do the Corner Switcher move to cycle the other 3 corners into place.',
        kidTip: 'The Front-Right corner stays SAFE while the other 3 corners trade spots!',
        voiceIntro: 'Hold the matching corner on the front right, then do the Corner Switcher move.',
        algorithmName: 'Corner Switcher (Niklas)',
        moves: [...yTurns(alignY), ...NIKLAS_ALG],
        highlightCubies: ['1,1,1', '-1,1,1', '-1,1,-1', '1,1,-1'],
      })
    }
  }

  // Check if all 4 corners already have Yellow facing UP
  const check = ctx.state
  if (check[0] === 'Y' && check[2] === 'Y' && check[6] === 'Y' && check[8] === 'Y') {
    return
  }

  // Part 7b: Flip cube upside-down (z2: White on TOP, Yellow on BOTTOM) and twist each Yellow corner using Right Trigger!
  pushStep(ctx, {
    stage: 7,
    stageName: STAGE_NAMES[7],
    title: 'Flip your cube upside-down!',
    explanation:
      'Time for the grand finale! Flip the whole cube upside-down so WHITE is on TOP and YELLOW is on the BOTTOM. We are going to twist each Yellow corner with the Right Trigger you already mastered!',
    kidTip: 'Important rule for the grand finale: keep holding the same front side and ONLY turn the BOTTOM layer between corners!',
    voiceIntro: 'Grand finale time! Flip the whole cube upside down so White is on top and Yellow is on the bottom.',
    moves: ['z2'],
    highlightCubies: ['1,-1,1', '-1,-1,1', '-1,-1,-1', '1,-1,-1'],
  })

  guard = 0
  while (!(ctx.state[27] === 'Y' && ctx.state[29] === 'Y' && ctx.state[33] === 'Y' && ctx.state[35] === 'Y')) {
    if (++guard > SAFETY_MAX_ITERATIONS) {
      throw new Error('Stage 7b (Twist Yellow Corners) exceeded safety iteration limit')
    }
    const s = ctx.state

    // Rotate ONLY D layer to bring an unsolved Yellow corner into DFR (D[2] !== 'Y')
    if (s[29] === 'Y') {
      let shiftD = 1
      for (let d = 1; d < 4; d++) {
        if (applyMoves(s, dTurns(d))[29] !== 'Y') {
          shiftD = d
          break
        }
      }
      pushStep(ctx, {
        stage: 7,
        stageName: STAGE_NAMES[7],
        title: 'Turn ONLY the Bottom layer to the next corner',
        explanation:
          'That corner is done! DO NOT turn the whole cube — turn ONLY the BOTTOM layer to slide the next twisted Yellow corner into the front-right spot.',
        kidTip: 'Don\'t worry if the top looks scrambled right now — it will magically fix itself on the very last corner!',
        voiceIntro: 'Great! Now turn only the bottom layer to bring the next yellow corner to the front right. Do not turn the whole cube.',
        moves: dTurns(shiftD),
        highlightCubies: ['1,-1,1'],
      })
      continue
    }

    // D[2] !== 'Y': if R[6] (index 15) === 'Y' -> 2x Right Trigger; if F[8] (index 26) === 'Y' -> 4x Right Trigger
    const reps = s[15] === 'Y' ? 2 : 4
    const trigMoves: Move[] = []
    for (let i = 0; i < reps; i++) trigMoves.push(...RIGHT_TRIGGER)

    pushStep(ctx, {
      stage: 7,
      stageName: STAGE_NAMES[7],
      title: `Twist Yellow corner home (${reps}× Right Trigger)`,
      explanation: `Do the Right Trigger ${reps} times until the Yellow sticker on the front-right corner points straight DOWN! Don't forget the very last Top-Right turn on each trigger.`,
      kidTip: 'Always finish all 4 moves of the Right Trigger (Up, Left, Down, Right) — even when Yellow already points down!',
      voiceIntro: `Do the Right Trigger ${reps} times to twist this corner so yellow faces down.`,
      algorithmName: `Right Trigger × ${reps}`,
      moves: trigMoves,
      highlightCubies: ['1,-1,1'],
    })
  }

  // Final D alignment turn so bottom Yellow layer matches the middle layer!
  if (!isSolved(ctx.state)) {
    for (let d = 1; d < 4; d++) {
      const seq = dTurns(d)
      if (isSolved(applyMoves(ctx.state, seq))) {
        pushStep(ctx, {
          stage: 7,
          stageName: STAGE_NAMES[7],
          title: 'Final Victory Turn!',
          explanation: 'Turn the Bottom layer one last time to line up all the colors — YOU SOLVED THE RUBIK\'S CUBE!!',
          kidTip: 'Celebration time! Every single side is solved!',
          voiceIntro: 'One last turn of the bottom layer, and you solved the Rubik\'s Cube! Awesome job!',
          moves: seq,
          highlightCubies: ['1,-1,1', '-1,-1,1', '-1,-1,-1', '1,-1,-1', '0,-1,1', '1,-1,0', '0,-1,-1', '-1,-1,0'],
        })
        break
      }
    }
  }
}

/**
 * Deterministic 7-Step Beginner's Method Solver.
 * Guarantees 100% solve success on EVERY valid 3x3 cube state using only
 * kid-friendly Beginner's Method algorithms (Daisy -> Cross -> Corners -> Middle -> Yellow Cross -> Sune -> Niklas -> Right Trigger finish).
 */
export function solveBeginnerMethod(initialState: CubeState): SolvePlan {
  const validation = validateCubeState(initialState)
  if (!validation.valid) {
    throw new Error(
      `Cannot solve invalid cube state: ${validation.issues.map((i) => i.code).join(', ')}`,
    )
  }

  const detected = detectBeginnerStage(initialState)
  if (detected.stage === 8) {
    return {
      alreadySolved: true,
      detectedStage: 8,
      detectedStageName: detected.stageName,
      detectedMessage: detected.message,
      steps: [],
      totalMoves: 0,
      finalState: initialState,
    }
  }

  const ctx: SolverContext = {
    state: initialState,
    steps: [],
    stepCounter: 0,
  }

  // Stage 0: Orient cube so Yellow center is on Top (U) if not already
  const orientMoves = findMovesToYellowOnTop(ctx.state)
  if (orientMoves.length > 0) {
    pushStep(ctx, {
      stage: 0,
      stageName: 'Hold Yellow on Top',
      title: 'Put the Yellow center on TOP!',
      explanation:
        'Before we start, turn the whole cube so the YELLOW center sticker is pointing straight UP and the WHITE center is on the bottom.',
      kidTip: 'The center stickers never move — Yellow on Top is our home base!',
      voiceIntro: 'First, turn your whole cube so the yellow center sticker is on top.',
      moves: orientMoves,
      highlightCubies: ['0,1,0', '0,-1,0'],
    })
  }

  // Execute Beginner's Method stages sequentially (each skips cleanly if already satisfied)
  solveStage1Daisy(ctx)
  solveStage2WhiteCross(ctx)
  solveStage3WhiteCorners(ctx)
  solveStage4MiddleEdges(ctx)
  solveStage5YellowCross(ctx)
  solveStage6YellowEdges(ctx)
  solveStage7YellowCorners(ctx)

  if (!isSolved(ctx.state)) {
    throw new Error('Beginner solver finished without reaching a solved cube state')
  }

  const totalMoves = ctx.steps.reduce((acc, st) => acc + st.moves.length, 0)

  return {
    alreadySolved: false,
    detectedStage: detected.stage,
    detectedStageName: detected.stageName,
    detectedMessage: detected.message,
    steps: ctx.steps,
    totalMoves,
    finalState: ctx.state,
  }
}

/**
 * Generates a realistic, guaranteed-legal practice scramble positioned right at the start of `targetStage`.
 */
export function generatePracticeCubeForStage(
  targetStage: BeginnerStageId,
  seed = Date.now(),
): CubeState {
  const rng = createRng(seed)
  for (let attempt = 0; attempt < 30; attempt++) {
    const { state: scrambled } = createScrambledCube(24, rng)
    const ctx: SolverContext = { state: scrambled, steps: [], stepCounter: 0 }

    if (targetStage >= 2) solveStage1Daisy(ctx)
    if (targetStage >= 3) solveStage2WhiteCross(ctx)
    if (targetStage >= 4) solveStage3WhiteCorners(ctx)
    if (targetStage >= 5) solveStage4MiddleEdges(ctx)
    if (targetStage >= 6) solveStage5YellowCross(ctx)
    if (targetStage >= 7) solveStage6YellowEdges(ctx)

    const detected = detectBeginnerStage(ctx.state)
    if (detected.stage === targetStage) {
      return ctx.state
    }
  }
  // Deterministic guaranteed fallback if rare lucky skip occurred 30 times
  const { state: fallback } = createScrambledCube(25, createRng(1337 + targetStage * 97))
  const ctx: SolverContext = { state: fallback, steps: [], stepCounter: 0 }
  if (targetStage >= 2) solveStage1Daisy(ctx)
  if (targetStage >= 3) solveStage2WhiteCross(ctx)
  if (targetStage >= 4) solveStage3WhiteCorners(ctx)
  if (targetStage >= 5) solveStage4MiddleEdges(ctx)
  if (targetStage >= 6) solveStage5YellowCross(ctx)
  if (targetStage >= 7) solveStage6YellowEdges(ctx)
  return ctx.state
}
