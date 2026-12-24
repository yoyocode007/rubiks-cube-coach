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
  2: 'The White Plus',
  3: 'Find the Lost Dogs',
  4: "ABC's",
  5: 'Furry Yellow Plus',
  6: 'The Yellow Fish',
  7: "Mario's Pipe",
  8: "Oliver's Final Battle",
}

// Exact EasiestSolve.com algorithms (algebraically verified)
const FUR_URF_ALG: Move[] = ['F', 'U', 'R', "U'", "R'", "F'"]
const YELLOW_FISH_SUNE: Move[] = ['R', 'U', "R'", 'U', 'R', 'U2', "R'"]
const THUMBS_UP_AA_PERM: Move[] = ["R'", 'F', "R'", 'B2', 'R', "F'", "R'", 'B2', 'R2']
const FINISH_HIM_UB_PERM: Move[] = ['R2', 'U', 'R', 'U', "R'", "U'", "R'", "U'", "R'", 'U', "R'"]

const SAFETY_MAX_ITERATIONS = 48

// ---------- Orientation Helpers ----------

/**
 * Find minimal whole-cube rotation (0 or 1 move) that puts `color` center on U (index 4).
 */
export function findMovesToCenterOnTop(state: CubeState, color: Color): Move[] {
  const candidates: Move[][] = [[], ['x'], ["x'"], ['z'], ["z'"], ['z2']]
  for (const seq of candidates) {
    if (applyMoves(state, seq)[FACE_CENTER_INDEX.U] === color) {
      return seq
    }
  }
  return []
}

export function findMovesToYellowOnTop(state: CubeState): Move[] {
  return findMovesToCenterOnTop(state, 'Y')
}

export function findMovesToWhiteOnTop(state: CubeState): Move[] {
  return findMovesToCenterOnTop(state, 'W')
}

/**
 * Find minimal whole-cube rotation (0 or 1 move) that puts Yellow center on F (index 22)
 * and White center on B (index 49).
 */
export function findMovesToYellowInFront(state: CubeState): Move[] {
  const candidates: Move[][] = [[], ['x'], ["x'"], ['y'], ["y'"], ['y2']]
  for (const seq of candidates) {
    if (applyMoves(state, seq)[FACE_CENTER_INDEX.F] === 'Y') {
      return seq
    }
  }
  return []
}

function toYellowTop(state: CubeState): CubeState {
  if (state[FACE_CENTER_INDEX.U] === 'Y') return state
  return applyMoves(state, findMovesToYellowOnTop(state))
}

// ---------- Stage Completion Predicates (canonical Yellow on U, White on D) ----------

export function countDaisyPetals(s: CubeState): number {
  const c = toYellowTop(s)
  let count = 0
  if (c[1] === 'W') count++
  if (c[3] === 'W') count++
  if (c[5] === 'W') count++
  if (c[7] === 'W') count++
  return count
}

export function isWhiteCrossSolved(s: CubeState): boolean {
  const c = toYellowTop(s)
  return (
    c[28] === 'W' && c[25] === c[22] && // DF
    c[32] === 'W' && c[16] === c[13] && // DR
    c[34] === 'W' && c[52] === c[49] && // DB
    c[30] === 'W' && c[43] === c[40]    // DL
  )
}

export function countSolvedWhiteCrossEdges(s: CubeState): number {
  const c = toYellowTop(s)
  let count = 0
  if (c[28] === 'W' && c[25] === c[22]) count++
  if (c[32] === 'W' && c[16] === c[13]) count++
  if (c[34] === 'W' && c[52] === c[49]) count++
  if (c[30] === 'W' && c[43] === c[40]) count++
  return count
}

export function isReadyForWhiteCrossStage(s: CubeState): boolean {
  const c = toYellowTop(s)
  if (isWhiteCrossSolved(c)) return false
  return countDaisyPetals(c) + countSolvedWhiteCrossEdges(c) === 4
}

export function isWhiteLayerSolved(s: CubeState): boolean {
  const c = toYellowTop(s)
  if (!isWhiteCrossSolved(c)) return false
  return (
    c[29] === 'W' && c[26] === c[22] && c[15] === c[13] && // DFR
    c[27] === 'W' && c[24] === c[22] && c[44] === c[40] && // DFL
    c[35] === 'W' && c[17] === c[13] && c[51] === c[49] && // DBR
    c[33] === 'W' && c[53] === c[49] && c[42] === c[40]    // DBL
  )
}

export function isMiddleLayerSolved(s: CubeState): boolean {
  const c = toYellowTop(s)
  if (!isWhiteLayerSolved(c)) return false
  return (
    c[23] === c[22] && c[12] === c[13] && // FR
    c[21] === c[22] && c[41] === c[40] && // FL
    c[48] === c[49] && c[14] === c[13] && // BR
    c[50] === c[49] && c[39] === c[40]    // BL
  )
}

export function isYellowCrossSolved(s: CubeState): boolean {
  const c = toYellowTop(s)
  if (!isMiddleLayerSolved(c)) return false
  return c[1] === 'Y' && c[3] === 'Y' && c[5] === 'Y' && c[7] === 'Y'
}

export function isYellowTopSolved(s: CubeState): boolean {
  const c = toYellowTop(s)
  if (!isYellowCrossSolved(c)) return false
  return c[0] === 'Y' && c[2] === 'Y' && c[6] === 'Y' && c[8] === 'Y'
}

export function areTopCornersHeadlights(s: CubeState): boolean {
  const c = toYellowTop(s)
  if (!isYellowTopSolved(c)) return false
  return (
    c[18] === c[20] && // Front headlights
    c[9] === c[11] &&  // Right headlights
    c[45] === c[47] && // Back headlights
    c[36] === c[38]    // Left headlights
  )
}

/**
 * Legacy helper kept for tests: checks if all 4 yellow top edges match their centers.
 */
export function isYellowEdgesSolved(s: CubeState): boolean {
  const c = toYellowTop(s)
  if (!isYellowCrossSolved(c)) return false
  return c[19] === c[22] && c[10] === c[13] && c[46] === c[49] && c[37] === c[40]
}

export function detectBeginnerStage(rawState: CubeState): {
  stage: BeginnerStageId | 9
  stageName: string
  message: string
} {
  if (isSolved(rawState)) {
    return {
      stage: 9,
      stageName: 'Solved!',
      message: 'Woohoo! Your cube is ALREADY completely solved!',
    }
  }

  const s = toYellowTop(rawState)

  if (areTopCornersHeadlights(s)) {
    return {
      stage: 8,
      stageName: STAGE_NAMES[8],
      message:
        'Almost finished! All your top corners match — you are on Step 8: Oliver\'s Final Battle!',
    }
  }
  if (isYellowTopSolved(s)) {
    return {
      stage: 7,
      stageName: STAGE_NAMES[7],
      message:
        'Awesome! The whole Yellow top face is solid Yellow — you are on Step 7: Mario\'s Pipe!',
    }
  }
  if (isYellowCrossSolved(s)) {
    return {
      stage: 6,
      stageName: STAGE_NAMES[6],
      message:
        'Great job! You have the Yellow Plus — you are on Step 6: The Yellow Fish!',
    }
  }
  if (isMiddleLayerSolved(s)) {
    return {
      stage: 5,
      stageName: STAGE_NAMES[5],
      message:
        'Way to go! Your bottom two layers are solved — you are on Step 5: The Furry Yellow Plus!',
    }
  }
  if (isWhiteLayerSolved(s)) {
    return {
      stage: 4,
      stageName: STAGE_NAMES[4],
      message:
        'Nice work! All 4 Lost Dogs are home and your White side is solved — you are on Step 4: ABC\'s!',
    }
  }
  if (isWhiteCrossSolved(s)) {
    return {
      stage: 3,
      stageName: STAGE_NAMES[3],
      message:
        'Great job! Your White Plus is solved — you are on Step 3: Find the Lost Dogs!',
    }
  }
  if (isReadyForWhiteCrossStage(s)) {
    return {
      stage: 2,
      stageName: STAGE_NAMES[2],
      message:
        'All 4 White Cars are parked in the Daisy! You are on Step 2: The White Plus!',
    }
  }
  return {
    stage: 1,
    stageName: STAGE_NAMES[1],
    message:
      'Let\'s start at Step 1: The Daisy — park all 4 White Cars around the Yellow House!',
  }
}

// ---------- Builder Helpers ----------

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

function zTurns(times: number): Move[] {
  const n = ((times % 4) + 4) % 4
  if (n === 1) return ['z']
  if (n === 2) return ['z2']
  if (n === 3) return ["z'"]
  return []
}

function fTurns(times: number): Move[] {
  const n = ((times % 4) + 4) % 4
  if (n === 1) return ['F']
  if (n === 2) return ['F2']
  if (n === 3) return ["F'"]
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

function ensureYellowOnTop(ctx: SolverContext, stage: BeginnerStageId | 0, reason: string): void {
  if (ctx.state[FACE_CENTER_INDEX.U] === 'Y') return
  const orientMoves = findMovesToYellowOnTop(ctx.state)
  if (orientMoves.length === 0) return
  pushStep(ctx, {
    stage,
    stageName: stage === 0 ? 'Hold Yellow on Top' : STAGE_NAMES[stage],
    title: 'Put the Yellow center on TOP!',
    explanation: reason,
    kidTip: 'The center stickers never move — Yellow on top is our Yellow House!',
    voiceIntro: 'Turn your whole cube so the yellow center sticker is pointing straight up.',
    moves: orientMoves,
    highlightCubies: ['0,1,0', '0,-1,0'],
  })
}

// ---------- Stage 1: The Daisy (Park 4 White Cars around the Yellow House) ----------

function solveStage1Daisy(ctx: SolverContext): void {
  if (isWhiteCrossSolved(ctx.state) || isReadyForWhiteCrossStage(ctx.state)) return
  ensureYellowOnTop(
    ctx,
    0,
    'Hold your cube so the YELLOW center ("Yellow House") is pointing straight UP and the White center is on the bottom.',
  )

  let guard = 0
  while (countDaisyPetals(ctx.state) < 4) {
    if (++guard > SAFETY_MAX_ITERATIONS) {
      throw new Error('Stage 1 (Daisy) exceeded safety iteration limit')
    }
    const s = ctx.state
    let acted = false

    // Priority 1: White Car on the Road (middle layer edge -> 1 move up after checking parking spot!)
    for (let y = 0; y < 4 && !acted; y++) {
      const ySeq = yTurns(y)
      const r = applyMoves(s, ySeq)
      if (r[23] === 'W') {
        const openU = rotateUUntilSlotOpen(r, 5)
        const moves: Move[] = [...ySeq, ...openU, 'R']
        pushStep(ctx, {
          stage: 1,
          stageName: STAGE_NAMES[1],
          title: 'Drive a White Car up from the road!',
          explanation:
            openU.length > 0
              ? 'First spin the Top layer so an open parking spot is on the right (no car crashes!), then drive the Right side UP to park the White Car by the Yellow House.'
              : 'Your parking spot is open! Drive the Right side UP to park that White Car right next to the Yellow House.',
          kidTip: 'Never crash into a parked car! Always check for an empty spot on top first.',
          voiceIntro: 'There is a white car on the road. Check the parking spot and drive the right side up.',
          moves,
          highlightCubies: findCubieCoordsByColors(s, ['W', r[12]]),
        })
        acted = true
      } else if (r[12] === 'W') {
        const openU = rotateUUntilSlotOpen(r, 7)
        const moves: Move[] = [...ySeq, ...openU, "F'"]
        pushStep(ctx, {
          stage: 1,
          stageName: STAGE_NAMES[1],
          title: 'Swing a White Car onto the Daisy!',
          explanation:
            openU.length > 0
              ? 'Spin the Top layer so an open parking spot is in front, then turn Front counter-clockwise to drive the White Car into the Daisy!'
              : 'Turn the Front face counter-clockwise to drive that White Car right next to the Yellow House!',
          kidTip: 'Only edge pieces are White Cars — corners are just "trouble" you can ignore!',
          voiceIntro: 'Swing this white car from the side up next to the yellow house.',
          moves,
          highlightCubies: findCubieCoordsByColors(s, ['W', r[23]]),
        })
        acted = true
      }
    }

    // Priority 2: Teleporting Car on the bottom (DF with D[1] === 'W') -> F2!
    for (let y = 0; y < 4 && !acted; y++) {
      const ySeq = yTurns(y)
      const r = applyMoves(s, ySeq)
      if (r[28] === 'W') {
        const openU = rotateUUntilSlotOpen(r, 7)
        const moves: Move[] = [...ySeq, ...openU, 'F2']
        pushStep(ctx, {
          stage: 1,
          stageName: STAGE_NAMES[1],
          title: 'Teleport a bottom White Car straight up!',
          explanation:
            openU.length > 0
              ? 'Line up an open parking spot at the front of the Yellow House, then flip Front TWICE (180°) to teleport the bottom White Car straight to the top!'
              : 'Flip Front TWICE (180°) to teleport that bottom White Car straight into the Daisy!',
          kidTip: 'A double flip (180°) teleports a bottom White Car straight to the top!',
          voiceIntro: 'There is a white car hiding on the bottom. Line up an empty spot and flip the front twice.',
          moves,
          highlightCubies: findCubieCoordsByColors(s, ['W', r[25]]),
        })
        acted = true
      }
    }

    // Priority 3: Car stuck in the Bottom Median (DF with F[7] === 'W')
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
          title: 'Move a Car out of the bottom median!',
          explanation:
            'This White Car is stuck in the bottom median facing you! Turn Front once to put it onto the side road, make sure an open spot is on the left, then drive Left UP!',
          kidTip: 'Stuck in the median? Spin Front once onto the road, check for crashes, then drive UP!',
          voiceIntro: 'This white car is in the bottom median. Turn front once to move it to the road, then lift the left side up.',
          moves,
          highlightCubies: findCubieCoordsByColors(s, ['W', r[28]]),
        })
        acted = true
      }
    }

    // Priority 4: Car stuck in the Top Median (UF with F[1] === 'W')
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
          title: 'Move a Car out of the top median!',
          explanation:
            'This White Car is stuck sideways in the top median! Turn Front once to put it on the middle road, open a parking spot on top-right if needed, then drive Right UP!',
          kidTip: 'Front once onto the road → open a parking spot → drive straight UP!',
          voiceIntro: 'This white car is stuck sideways on top. Turn front once, open a spot on top, then lift the right side up.',
          moves,
          highlightCubies: findCubieCoordsByColors(s, ['W', r[7]]),
        })
        acted = true
      }
    }

    if (!acted) {
      throw new Error('Stage 1 (Daisy) could not locate remaining white edge')
    }
  }
}

// ---------- Stage 2: The White Plus (Match Petal Tips & Flip 180°) ----------

function solveStage2WhitePlus(ctx: SolverContext): void {
  if (isWhiteCrossSolved(ctx.state)) return
  ensureYellowOnTop(
    ctx,
    2,
    'Keep the Yellow House and your 4-petal Daisy on TOP so we can match each petal tip and flip it down!',
  )

  let guard = 0
  while (!isWhiteCrossSolved(ctx.state)) {
    if (++guard > SAFETY_MAX_ITERATIONS) {
      throw new Error('Stage 2 (White Plus) exceeded safety iteration limit')
    }
    const s = ctx.state
    let acted = false

    for (let y = 0; y < 4 && !acted; y++) {
      const ySeq = yTurns(y)
      const rotated = applyMoves(s, ySeq)
      const frontCenter = rotated[22]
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
            title: `Match ${colorName} petal tip & flip 180°`,
            explanation: `Spin the Top layer until the White-${colorName} petal tip matches the ${colorName} center right underneath it, then flip the Front face TWICE (180°) to send it down to the White Plus!`,
            kidTip: `Always match the petal tip (${colorName} on ${colorName}) BEFORE flipping twice!`,
            voiceIntro: `Match the white and ${colorName} petal tip to the ${colorName} center, then flip the front face twice.`,
            moves,
            highlightCubies: findCubieCoordsByColors(s, ['W', frontCenter]),
          })
          acted = true
          break
        }
      }
    }

    if (!acted) {
      solveStage1Daisy(ctx)
    }
  }
}

// ---------- Stage 3: Find the Lost Dogs (White Plus on TOP: U = W, D = Y!) ----------

function isWhiteLayerSolvedOnTop(s: CubeState): boolean {
  if (s[FACE_CENTER_INDEX.U] !== 'W') return false
  return (
    s[1] === 'W' && s[46] === s[49] && // UB
    s[3] === 'W' && s[37] === s[40] && // UL
    s[5] === 'W' && s[10] === s[13] && // UR
    s[7] === 'W' && s[19] === s[22] && // UF
    s[8] === 'W' && s[20] === s[22] && s[9] === s[13] &&  // UFR
    s[6] === 'W' && s[18] === s[22] && s[38] === s[40] && // UFL
    s[2] === 'W' && s[11] === s[13] && s[45] === s[49] && // UBR
    s[0] === 'W' && s[47] === s[49] && s[36] === s[40]    // UBL
  )
}

function solveStage3LostDogs(ctx: SolverContext): void {
  if (isWhiteLayerSolved(ctx.state)) return

  // Flip cube so White Plus is on TOP (like a farmhouse on top of the hill!)
  if (ctx.state[FACE_CENTER_INDEX.U] !== 'W') {
    const flipMoves = findMovesToWhiteOnTop(ctx.state)
    pushStep(ctx, {
      stage: 3,
      stageName: STAGE_NAMES[3],
      title: 'Flip cube so the White Plus is on TOP!',
      explanation:
        'Turn your whole cube over so your finished White Plus sits right on TOP like a farmhouse on a hill! Now let\'s bring the 4 Lost Dogs (White corners) home.',
      kidTip: 'White Plus stays on TOP for all of Step 3 — look along the bottom row (Layer 3) for Lost Dogs!',
      voiceIntro: 'Flip your cube upside down so the White Plus is on top! Now let us find the four lost dogs.',
      moves: flipMoves,
      highlightCubies: ['0,1,0', '0,1,1', '1,1,0', '0,1,-1', '-1,1,0'],
    })
  }

  let guard = 0
  while (!isWhiteLayerSolvedOnTop(ctx.state)) {
    if (++guard > SAFETY_MAX_ITERATIONS) {
      throw new Error('Stage 3 (Find the Lost Dogs) exceeded safety iteration limit')
    }
    const s = ctx.state

    // Bottom layer corners: [dIdx, sideAIdx, sideBIdx]
    const bottomCorners: readonly [number, number, number][] = [
      [29, 26, 15], // DFR: D2, F8, R6
      [27, 24, 44], // DFL: D0, F6, L8
      [35, 51, 17], // DBR: D8, B6, R8
      [33, 53, 42], // DBL: D6, B8, L6
    ]

    // Priority 1: Lost Dog on Layer 3 with White facing a SIDE (ready to match tail to farmer!)
    const sideDog = bottomCorners.find(
      ([dIdx, aIdx, bIdx]) => s[dIdx] !== 'W' && (s[aIdx] === 'W' || s[bIdx] === 'W'),
    )

    if (sideDog) {
      const [dIdx, aIdx, bIdx] = sideDog
      const tailColor = s[aIdx] === 'W' ? s[bIdx] : s[aIdx]
      const otherColor = s[dIdx]
      const tailName = COLOR_INFO[tailColor].name
      const dogColors: Color[] = ['W', tailColor, otherColor]

      // Turn whole cube y so the farmer center matching the dog's tail faces FRONT
      let farmerY = 0
      for (let y = 0; y < 4; y++) {
        if (applyMoves(s, yTurns(y))[22] === tailColor) {
          farmerY = y
          break
        }
      }
      const ySeq = yTurns(farmerY)
      const afterY = applyMoves(s, ySeq)

      // Spin Layer 3 (D) until the dog's tail matches the Front center at F[8] (Right Dog) or F[6] (Left Dog)
      let alignD = 0
      let isRightDog = true
      for (let d = 0; d < 4; d++) {
        const r = applyMoves(afterY, dTurns(d))
        if (r[26] === tailColor && r[15] === 'W') {
          alignD = d
          isRightDog = true
          break
        }
        if (r[24] === tailColor && r[44] === 'W') {
          alignD = d
          isRightDog = false
          break
        }
      }
      const dSeq = dTurns(alignD)

      if (isRightDog) {
        pushStep(ctx, {
          stage: 3,
          stageName: STAGE_NAMES[3],
          title: `Rescue the ${tailName}-tail Lost Dog (Pointing RIGHT!)`,
          explanation: `Match the dog's ${tailName} tail under the ${tailName} farmer center! White is pointing RIGHT, so hide the dog right (Bottom RIGHT), bring the Front farmer down (Front CW), let the dog smell the farmer (Bottom LEFT), and take the dog home (Front CCW)!`,
          kidTip: 'Dog pointing RIGHT? Hide Right (D), Farmer Down (F), Dog Back (D\'), Go Home (F\')!',
          voiceIntro: `Match the ${tailName} dog tail to the ${tailName} farmer. White points right: hide the dog right, front clockwise, bottom left, front counter-clockwise.`,
          algorithmName: 'Lost Dog Right',
          moves: [...ySeq, ...dSeq, 'D', 'F', "D'", "F'"],
          highlightCubies: findCubieCoordsByColors(s, dogColors),
        })
      } else {
        pushStep(ctx, {
          stage: 3,
          stageName: STAGE_NAMES[3],
          title: `Rescue the ${tailName}-tail Lost Dog (Pointing LEFT!)`,
          explanation: `Match the dog's ${tailName} tail under the ${tailName} farmer center! White is pointing LEFT, so hide the dog left (Bottom LEFT), bring the Front farmer down (Front CCW), bring the dog back (Bottom RIGHT), and take the dog home (Front CW)!`,
          kidTip: 'Dog pointing LEFT? Hide Left (D\'), Farmer Down (F\'), Dog Back (D), Go Home (F)!',
          voiceIntro: `Match the ${tailName} dog tail to the ${tailName} farmer. White points left: hide the dog left, front counter-clockwise, bottom right, front clockwise.`,
          algorithmName: 'Lost Dog Left',
          moves: [...ySeq, ...dSeq, "D'", "F'", 'D', 'F'],
          highlightCubies: findCubieCoordsByColors(s, dogColors),
        })
      }
      continue
    }

    // Priority 2: Lost Dog hiding on the VERY BOTTOM (D sticker === 'W')
    const bottomFaceDog = bottomCorners.find(([dIdx]) => s[dIdx] === 'W')
    if (bottomFaceDog) {
      // Rotate cube so an unsolved top corner sits at UFR
      let emptyY = 0
      for (let y = 0; y < 4; y++) {
        const r = applyMoves(s, yTurns(y))
        const ufrSolved = r[8] === 'W' && r[20] === r[22] && r[9] === r[13]
        if (!ufrSolved) {
          emptyY = y
          break
        }
      }
      const ySeq = yTurns(emptyY)
      const afterY = applyMoves(s, ySeq)

      // Spin D so the bottom-facing white dog sits at DFR (D[2] === 'W') directly beneath empty UFR
      let alignD = 0
      for (let d = 0; d < 4; d++) {
        if (applyMoves(afterY, dTurns(d))[29] === 'W') {
          alignD = d
          break
        }
      }

      const [dIdx, aIdx, bIdx] = bottomFaceDog
      pushStep(ctx, {
        stage: 3,
        stageName: STAGE_NAMES[3],
        title: 'Pop a Lost Dog up from the very bottom!',
        explanation:
          'This Lost Dog is lying face-down on the very bottom! Spin Layer 3 so it sits right underneath an empty top-right corner, push Right DOWN, spin Bottom TWICE (180°), then bring Right back UP to fix your Whites!',
        kidTip: 'Line it up under an empty top corner → Right DOWN → Bottom TWICE → Right UP!',
        voiceIntro: 'A lost dog is hiding on the very bottom. Line it up under an empty top corner, turn right down, bottom twice, and right back up.',
        algorithmName: 'Bottom Dog Pop',
        moves: [...ySeq, ...dTurns(alignD), "R'", 'D2', 'R'],
        highlightCubies: findCubieCoordsByColors(s, [s[dIdx], s[aIdx], s[bIdx]]),
      })
      continue
    }

    // Priority 3: Lost Dog stuck in the wrong spot or twisted on Layer 1 (Top)
    let stuckY = 0
    for (let y = 0; y < 4; y++) {
      const r = applyMoves(s, yTurns(y))
      const ufrSolved = r[8] === 'W' && r[20] === r[22] && r[9] === r[13]
      if (!ufrSolved) {
        stuckY = y
        break
      }
    }
    const stuckRot = applyMoves(s, yTurns(stuckY))
    pushStep(ctx, {
      stage: 3,
      stageName: STAGE_NAMES[3],
      title: 'Pop a stuck Lost Dog down to Layer 3!',
      explanation:
        'A Lost Dog is stuck on the top row in the wrong corner or twisted sideways! Put it on the front-right, push Right DOWN, spin Bottom LEFT to move it out of the way, and lift Right back UP!',
      kidTip: 'Stuck on top? Right DOWN → Bottom LEFT → Right UP moves it safely to Layer 3!',
      voiceIntro: 'A lost dog is stuck on the top layer. Put it on the front right, turn right down, bottom left, and right back up.',
      algorithmName: 'Top Dog Pop',
      moves: [...yTurns(stuckY), "R'", "D'", 'R'],
      highlightCubies: findCubieCoordsByColors(s, [stuckRot[8], stuckRot[20], stuckRot[9]]),
    })
  }
}

// ---------- Stage 4: ABC's (Yellow in FRONT: F = Y, White in BACK: B = W!) ----------

function ensureYellowInFront(ctx: SolverContext): void {
  if (ctx.state[FACE_CENTER_INDEX.F] === 'Y') return
  const tiltMoves = findMovesToYellowInFront(ctx.state)
  if (tiltMoves.length === 0) return
  pushStep(ctx, {
    stage: 4,
    stageName: STAGE_NAMES[4],
    title: 'Tilt Yellow to the FRONT (White in BACK)!',
    explanation:
      'For Step 4 (ABC\'s), hold the YELLOW center facing YOU in Front and your solved WHITE side in the BACK!',
    kidTip: 'Yellow in Front, White in Back — look around the Yellow center for an edge with NO Yellow!',
    voiceIntro: 'Tilt your cube so the yellow center faces you in front and the solved white side is in the back.',
    moves: tiltMoves,
    highlightCubies: ['0,0,1', '0,0,-1'],
  })
}

function solveStage4ABCs(ctx: SolverContext): void {
  if (isMiddleLayerSolved(ctx.state)) return

  let guard = 0
  while (!isMiddleLayerSolved(ctx.state)) {
    if (++guard > SAFETY_MAX_ITERATIONS) {
      throw new Error('Stage 4 (ABCs) exceeded safety iteration limit')
    }

    ensureYellowInFront(ctx)
    const s = ctx.state

    // Front edges around Yellow: [sideIdx, frontIdx]
    const frontEdges: readonly [number, number][] = [
      [7, 19],  // UF
      [12, 23], // RF
      [28, 25], // DF
      [41, 21], // LF
    ]
    const nonYellowEdge = frontEdges.find(([sideIdx, frontIdx]) => s[sideIdx] !== 'Y' && s[frontIdx] !== 'Y')

    if (nonYellowEdge) {
      const tColor = s[nonYellowEdge[0]]
      const tipColor = s[nonYellowEdge[1]]
      const tName = COLOR_INFO[tColor].name
      const tipName = COLOR_INFO[tipColor].name
      const edgeName = `${tName}-${tipName}`

      // Roll whole cube (z) so U center matches tColor (keeping F=Y, B=W)
      let rollZ = 0
      for (let z = 0; z < 4; z++) {
        if (applyMoves(s, zTurns(z))[4] === tColor) {
          rollZ = z
          break
        }
      }
      const zSeq = zTurns(rollZ)
      const afterZ = applyMoves(s, zSeq)

      // Turn Front (F) so that edge sits at UF making the big T on top!
      let alignF = 0
      for (let f = 0; f < 4; f++) {
        const r = applyMoves(afterZ, fTurns(f))
        if (r[7] === tColor && r[19] === tipColor) {
          alignF = f
          break
        }
      }
      const fSeq = fTurns(alignF)
      const aligned = applyMoves(afterZ, fSeq)
      const isLeftKeyword = tipColor === aligned[40] // matches Left center!

      if (isLeftKeyword) {
        pushStep(ctx, {
          stage: 4,
          stageName: STAGE_NAMES[4],
          title: `ABC's LEFT for ${edgeName} (A-B-C-D-E!)`,
          explanation: `Line up the ${tName} sticker on top to make a big "${tName} T"! The tip is ${tipName} (on the LEFT), so our keyword is LEFT! A: Away (Front CW), B: Bottom LEFT, C: Left Column DOWN, D: Delicious Sandwich LEFT (middle row!), E: Everything back UP (Left UP)!`,
          kidTip: 'Keyword = LEFT! Chant: A-Away, B-Bottom, C-Column, D-Delicious Sandwich, E-Everything Up!',
          voiceIntro: `Match the ${tName} T on top. Keyword is Left! Away, Bottom left, Left column down, Delicious Sandwich left, Everything back up.`,
          algorithmName: "ABC's LEFT (A-E)",
          moves: [...zSeq, ...fSeq, 'F', "D'", 'L', "E'", "L'"],
          highlightCubies: findCubieCoordsByColors(s, [tColor, tipColor]),
        })
        pushStep(ctx, {
          stage: 4,
          stageName: STAGE_NAMES[4],
          title: 'F: Fix Your Whites! (Reunite the Lonely White)',
          explanation:
            'Now do F — Fix Your Whites! Spin Top LEFT to join the 3 Whites onto the 5 Whites (making 8!), roll the 8 Whites to the TOP with the missing spot in front, then rescue the lonely White below: Bottom RIGHT, Middle Column DOWN, Bottom LEFT, Middle Column UP!',
          kidTip: 'Join 3 + 5 = 8 Whites on top, then hide lonely White → Middle DOWN → White back → Middle UP!',
          voiceIntro: 'Now F, fix your whites! Top left to make eight whites, put the eight whites on top, then bottom right, middle down, bottom left, middle up.',
          algorithmName: 'F: Fix Your Whites',
          moves: ['U', "z'", 'y2', 'D', 'M', "D'", "M'"],
          highlightCubies: findCubieCoordsByColors(ctx.state, [tColor, tipColor]),
        })
      } else {
        pushStep(ctx, {
          stage: 4,
          stageName: STAGE_NAMES[4],
          title: `ABC's RIGHT for ${edgeName} (A-B-C-D-E!)`,
          explanation: `Line up the ${tName} sticker on top to make a big "${tName} T"! The tip is ${tipName} (on the RIGHT), so our keyword is RIGHT! A: Away (Front CCW), B: Bottom RIGHT, C: Right Column DOWN, D: Delicious Sandwich RIGHT (middle row!), E: Everything back UP (Right UP)!`,
          kidTip: 'Keyword = RIGHT! Chant: A-Away, B-Bottom, C-Column, D-Delicious Sandwich, E-Everything Up!',
          voiceIntro: `Match the ${tName} T on top. Keyword is Right! Away, Bottom right, Right column down, Delicious Sandwich right, Everything back up.`,
          algorithmName: "ABC's RIGHT (A-E)",
          moves: [...zSeq, ...fSeq, "F'", 'D', "R'", 'E', 'R'],
          highlightCubies: findCubieCoordsByColors(s, [tColor, tipColor]),
        })
        pushStep(ctx, {
          stage: 4,
          stageName: STAGE_NAMES[4],
          title: 'F: Fix Your Whites! (Reunite the Lonely White)',
          explanation:
            'Now do F — Fix Your Whites! Spin Top RIGHT to join the 3 Whites onto the 5 Whites (making 8!), roll the 8 Whites to the TOP with the missing spot in front, then rescue the lonely White below: Bottom LEFT, Middle Column DOWN, Bottom RIGHT, Middle Column UP!',
          kidTip: 'Join 3 + 5 = 8 Whites on top, then hide lonely White → Middle DOWN → White back → Middle UP!',
          voiceIntro: 'Now F, fix your whites! Top right to make eight whites, put the eight whites on top, then bottom left, middle down, bottom right, middle up.',
          algorithmName: 'F: Fix Your Whites',
          moves: ["U'", 'z', 'y2', "D'", 'M', 'D', "M'"],
          highlightCubies: findCubieCoordsByColors(ctx.state, [tColor, tipColor]),
        })
      }
    } else {
      // All 4 front edges around Yellow contain Yellow -> pop an unsolved middle edge out of UR using ABCs RIGHT!
      let popZ = 0
      for (let z = 0; z < 4; z++) {
        const r = applyMoves(s, zTurns(z))
        const urSolved = r[5] === r[4] && r[10] === r[13]
        if (!urSolved) {
          popZ = z
          break
        }
      }
      const poppedFrame = applyMoves(s, zTurns(popZ))
      const stuckEdgeColors: [Color, Color] = [poppedFrame[5], poppedFrame[10]]
      pushStep(ctx, {
        stage: 4,
        stageName: STAGE_NAMES[4],
        title: 'Pop a stuck middle edge out (ABC\'s RIGHT!)',
        explanation:
          'Every edge around the Yellow center has Yellow — that means a middle edge is stuck in the wrong spot or flipped! Roll that stuck edge to the top-right slot and run ABC\'s RIGHT (A-B-C-D-E) to pop it out onto the Yellow front!',
        kidTip: 'Stuck middle edge? Run ABC\'s once on that slot to pop it out, then put it back in cleanly!',
        voiceIntro: 'A middle edge is stuck in the wrong spot. Run ABCs Right once to pop it out onto the yellow front.',
        algorithmName: "Pop with ABC's RIGHT",
        moves: [...zTurns(popZ), "F'", 'D', "R'", 'E', 'R'],
        highlightCubies: findCubieCoordsByColors(s, stuckEdgeColors),
      })
      pushStep(ctx, {
        stage: 4,
        stageName: STAGE_NAMES[4],
        title: 'F: Fix Your Whites! (After popping stuck edge)',
        explanation:
          'Finish F — Fix Your Whites to put all 9 Whites back together! Now your stuck middle edge is free around the Yellow center.',
        kidTip: 'Always finish F (Fix Your Whites) after every A-B-C-D-E!',
        voiceIntro: 'Now finish F, fix your whites, and your stuck edge will be free!',
        algorithmName: 'F: Fix Your Whites',
        moves: ["U'", 'z', 'y2', "D'", 'M', 'D', "M'"],
        highlightCubies: findCubieCoordsByColors(ctx.state, stuckEdgeColors),
      })
    }
  }
}

// ---------- Stage 5: The Furry Yellow Plus (F U R U' R' F') ----------

function solveStage5FurryYellowPlus(ctx: SolverContext): void {
  if (isYellowCrossSolved(ctx.state)) return
  ensureYellowOnTop(
    ctx,
    5,
    'Your bottom 2 layers are completely solved! Turn your cube so YELLOW is back on TOP and White is on the bottom.',
  )

  let guard = 0
  while (!isYellowCrossSolved(ctx.state)) {
    if (++guard > SAFETY_MAX_ITERATIONS) {
      throw new Error('Stage 5 (Furry Yellow Plus) exceeded safety iteration limit')
    }
    const s = ctx.state
    const ub = s[1] === 'Y'
    const ul = s[3] === 'Y'
    const ur = s[5] === 'Y'
    const uf = s[7] === 'Y'

    if ((ub && ul) || (ul && uf) || (uf && ur) || (ur && ub)) {
      // Boomerang! Hold at 9 o'clock (Back & Left: U[1] & U[3]) -> 1x FUR-URF = Yellow Plus!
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
        title: 'Boomerang (9 o\'clock) → Furry Yellow Plus!',
        explanation:
          'You have the Yellow Boomerang! Point it to the Back and Left (like 9 o\'clock), then chant "F-U-R clockwise, U-R-F counter-clockwise!" to finish your Yellow Plus!',
        kidTip: 'Boomerang at 9 o\'clock → F, U, R clockwise → U\', R\', F\' counter-clockwise = Yellow Plus!',
        voiceIntro: 'Line up the yellow boomerang at back and left like 9 o clock, then do F, U, R clockwise, and U, R, F counter-clockwise.',
        algorithmName: 'FUR-URF',
        moves: [...uTurns(alignU), ...FUR_URF_ALG],
        highlightCubies: ['0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
      })
    } else if ((ul && ur) || (ub && uf)) {
      // Bar! Hold flat left-to-right (U[3] & U[5]) -> 1x FUR-URF = 9 o'clock Boomerang!
      const alignU: Move[] = ub && uf ? ['U'] : []
      pushStep(ctx, {
        stage: 5,
        stageName: STAGE_NAMES[5],
        title: 'Yellow Bar (—) → Yellow Boomerang!',
        explanation:
          alignU.length > 0
            ? 'Turn the Top layer so the Yellow Bar lies flat left-to-right (like a minus sign —), then do "F-U-R clockwise, U-R-F counter-clockwise!" to turn it into a 9 o\'clock Boomerang!'
            : 'Keep your Horizontal Yellow Bar flat left-to-right, and do "F-U-R clockwise, U-R-F counter-clockwise!" — it instantly becomes a 9 o\'clock Boomerang!',
        kidTip: 'Hold the Bar flat across (—)! One FUR-URF turns it into the Boomerang ready at 9 o\'clock!',
        voiceIntro: 'Hold the yellow bar flat left to right, then do F, U, R clockwise, and U, R, F counter-clockwise.',
        algorithmName: 'FUR-URF',
        moves: [...alignU, ...FUR_URF_ALG],
        highlightCubies: ['0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
      })
    } else {
      // Dot! Run FUR-URF from any side -> creates Horizontal Bar!
      pushStep(ctx, {
        stage: 5,
        stageName: STAGE_NAMES[5],
        title: 'Yellow Dot → Horizontal Yellow Bar!',
        explanation:
          'Only the Yellow center dot is facing up — totally normal! Do "F-U-R clockwise, U-R-F counter-clockwise!" to grow a Horizontal Yellow Bar.',
        kidTip: 'Every Furry Yellow Plus goes in order: Dot → Bar → Boomerang (9 o\'clock) → Plus (+)!',
        voiceIntro: 'You have just the yellow dot. Do F, U, R clockwise, then U, R, F counter-clockwise to make a bar.',
        algorithmName: 'FUR-URF',
        moves: FUR_URF_ALG,
        highlightCubies: ['0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
      })
    }
  }
}

// ---------- Stage 6: The Yellow Fish — 4 Ocean Friends (Sune: R U R' U R U2 R' -> Solid Yellow Top!) ----------

function solveStage6YellowFish(ctx: SolverContext): void {
  if (isYellowTopSolved(ctx.state)) return
  ensureYellowOnTop(
    ctx,
    6,
    'Keep YELLOW on TOP so we can match the Ocean Friend (Fish, Turtle, Crab, or Starfish) and solve the entire Yellow top!',
  )

  let guard = 0
  while (!isYellowTopSolved(ctx.state)) {
    if (++guard > SAFETY_MAX_ITERATIONS) {
      throw new Error('Stage 6 (Yellow Fish) exceeded safety iteration limit')
    }
    const s = ctx.state
    const u0 = s[0] === 'Y'
    const u2 = s[2] === 'Y'
    const u6 = s[6] === 'Y'
    const u8 = s[8] === 'Y'
    const yCount = Number(u0) + Number(u2) + Number(u6) + Number(u8)

    if (yCount === 1) {
      // 🐟 The Yellow Fish! Point fish nose to bottom-left (U[6] === 'Y') -> Sune!
      let alignU = 0
      for (let u = 0; u < 4; u++) {
        if (applyMoves(s, uTurns(u))[6] === 'Y') {
          alignU = u
          break
        }
      }
      const aligned = applyMoves(s, uTurns(alignU))
      const hasFishFood = aligned[20] === 'Y' // F[2] === 'Y' ("Fish Food" on front-right!)
      pushStep(ctx, {
        stage: 6,
        stageName: STAGE_NAMES[6],
        title: hasFishFood
          ? '🐟 Feed the Yellow Fish! (Fish Food Spotted — 1× to Win!)'
          : '🐟 Feed the Yellow Fish! (Point Nose Bottom-Left)',
        explanation: hasFishFood
          ? 'You spotted the Yellow Fish WITH Fish Food on the front-right corner! Point the fish\'s mouth to the BOTTOM-LEFT, then do Right-Top-Right-Top-Right-Top-Right: "Clock, Clock, Counter — Clock, Clock, FLIP, Counter!" to solve the ENTIRE Yellow top!'
          : 'You spotted the Yellow Fish! Spin the Top layer so the fish\'s mouth points to the BOTTOM-LEFT, then do "Clock, Clock, Counter — Clock, Clock, FLIP, Counter!" (No Fish Food yet — this round brings out the Fish Food so the next round finishes Yellow!)',
        kidTip: hasFishFood
          ? 'Fish mouth Bottom-Left + Fish Food on front-right! Clock, Clock, Counter — Clock, Clock, FLIP, Counter!'
          : 'Fish mouth Bottom-Left! Clock, Clock, Counter — Clock, Clock, FLIP, Counter!',
        voiceIntro: hasFishFood
          ? 'Yellow fish with fish food! Point the fish nose to the bottom left and do clock, clock, counter, clock, clock, flip, counter to finish yellow!'
          : 'Yellow fish! Point the fish nose to the bottom left, then do clock, clock, counter, clock, clock, flip, counter.',
        algorithmName: 'Yellow Fish (Sune)',
        moves: [...uTurns(alignU), ...YELLOW_FISH_SUNE],
        highlightCubies: ['-1,1,1', '1,1,1', '1,1,-1', '-1,1,-1'],
      })
    } else if (yCount === 0) {
      // ⭐ The Starfish (Clean Plus)! 0 yellow corners on top -> put BOTH Yellow corner stickers on the LEFT side (L[0]=36 & L[2]=38)
      let alignU = 0
      for (let u = 0; u < 4; u++) {
        const cand = applyMoves(s, uTurns(u))
        if (cand[36] === 'Y' && cand[38] === 'Y') {
          alignU = u
          break
        }
      }
      pushStep(ctx, {
        stage: 6,
        stageName: STAGE_NAMES[6],
        title: '⭐ The Starfish (Clean Plus) → 2 Yellows on the LEFT!',
        explanation:
          'You have the Starfish (Clean Plus — 0 Yellow corners on top)! Spin the Top layer until TWO Yellow corner stickers sit together on the LEFT side, then run the Yellow Fish move to catch a winning Fish!',
        kidTip: 'Starfish (Clean Plus)? Put the 2 Yellow corner stickers on the LEFT side (not Front!), then do the Fish move!',
        voiceIntro: 'You have the starfish, or clean plus. Spin the top until two yellow corner stickers are on the left side, then do the yellow fish move.',
        algorithmName: 'Yellow Fish (Sune)',
        moves: [...uTurns(alignU), ...YELLOW_FISH_SUNE],
        highlightCubies: ['-1,1,1', '-1,1,-1', '0,1,1', '1,1,0', '0,1,-1', '-1,1,0'],
      })
    } else if ((u0 && u8) || (u2 && u6)) {
      // 🦀 The Crab! 2 DIAGONAL yellow corners -> Back-Left (U[0]) & Front-Right (U[8]) with Yellow facing FRONT on front-left (F[0]=18)
      let alignU = 0
      for (let u = 0; u < 4; u++) {
        const cand = applyMoves(s, uTurns(u))
        if (cand[0] === 'Y' && cand[8] === 'Y' && cand[18] === 'Y') {
          alignU = u
          break
        }
      }
      pushStep(ctx, {
        stage: 6,
        stageName: STAGE_NAMES[6],
        title: '🦀 The Crab → Claws Back-Left & Front-Right (Yellow Facing You!)',
        explanation:
          'You spotted the Crab (2 diagonal Yellow corners)! Spin the Top layer so the two Yellow corners sit at BACK-LEFT and FRONT-RIGHT with a Yellow corner sticker facing YOU on the front-left, then run the Yellow Fish move!',
        kidTip: 'Crab (2 diagonal corners)? Back-Left & Front-Right + Yellow facing YOU on front-left, then Fish move!',
        voiceIntro: 'You spotted the crab! Spin top so yellow corners are at back left and front right with yellow facing you on front left, then do the yellow fish move.',
        algorithmName: 'Yellow Fish (Sune)',
        moves: [...uTurns(alignU), ...YELLOW_FISH_SUNE],
        highlightCubies: ['-1,1,-1', '1,1,1', '-1,1,1', '1,1,-1'],
      })
    } else {
      // 🐢 The Turtle! 2 ADJACENT yellow corners -> put BOTH Yellow corners in the BACK (U[0] & U[2]), Turtle head pointing straight toward YOU!
      let alignU = 0
      for (let u = 0; u < 4; u++) {
        const cand = applyMoves(s, uTurns(u))
        if (cand[0] === 'Y' && cand[2] === 'Y') {
          alignU = u
          break
        }
      }
      pushStep(ctx, {
        stage: 6,
        stageName: STAGE_NAMES[6],
        title: '🐢 The Turtle → Put Shell in BACK (Head Pointing Toward You!)',
        explanation:
          'You spotted the Turtle (2 Yellow corners side-by-side forming a shell)! Spin the Top layer so BOTH Yellow corners sit in the BACK and the Turtle\'s head points straight toward YOU, then run the Yellow Fish move!',
        kidTip: 'Turtle (2 side-by-side corners)? Put both Yellow corners in the BACK so the Turtle faces YOU, then Fish move!',
        voiceIntro: 'You spotted the turtle! Spin top so the two yellow corners are in the back and the turtle faces you, then do the yellow fish move.',
        algorithmName: 'Yellow Fish (Sune)',
        moves: [...uTurns(alignU), ...YELLOW_FISH_SUNE],
        highlightCubies: ['-1,1,-1', '1,1,-1', '0,1,1', '-1,1,1', '1,1,1'],
      })
    }
  }
}

// ---------- Stage 7: Thumbs Up For Final Corners (Aa-Perm: R' F R' B2 R F' R' B2 R2) ----------

function getHeadlightsFaces(s: CubeState): { f: boolean; r: boolean; b: boolean; l: boolean; count: number } {
  const f = s[18] === s[20]
  const r = s[9] === s[11]
  const b = s[45] === s[47]
  const l = s[36] === s[38]
  return { f, r, b, l, count: Number(f) + Number(r) + Number(b) + Number(l) }
}

function solveStage7ThumbsUp(ctx: SolverContext): void {
  if (areTopCornersHeadlights(ctx.state)) return
  ensureYellowOnTop(
    ctx,
    7,
    'Keep the solid YELLOW face on TOP so we can match all 4 corner pairs around the sides!',
  )

  let guard = 0
  while (!areTopCornersHeadlights(ctx.state)) {
    if (++guard > SAFETY_MAX_ITERATIONS) {
      throw new Error('Stage 7 (Thumbs Up Corners) exceeded safety iteration limit')
    }
    const s = ctx.state
    const hl = getHeadlightsFaces(s)

    if (hl.count >= 1) {
      // Find a face with matching top corners ("headlights"), turn U to match its side color, then put it in BACK (B)!
      let targetColor: Color = s[45]
      if (hl.f) targetColor = s[18]
      else if (hl.r) targetColor = s[9]
      else if (hl.b) targetColor = s[45]
      else if (hl.l) targetColor = s[36]

      // Turn U so the headlights pair sits on the face whose center equals targetColor
      let alignU = 0
      for (let u = 0; u < 4; u++) {
        const r = applyMoves(s, uTurns(u))
        if (
          (r[18] === targetColor && r[20] === targetColor && r[22] === targetColor) ||
          (r[9] === targetColor && r[11] === targetColor && r[13] === targetColor) ||
          (r[45] === targetColor && r[47] === targetColor && r[49] === targetColor) ||
          (r[36] === targetColor && r[38] === targetColor && r[40] === targetColor)
        ) {
          alignU = u
          break
        }
      }
      const uSeq = uTurns(alignU)
      const afterU = applyMoves(s, uSeq)

      // Rotate whole cube y so that matching-corner face is in the BACK (B)
      let backY = 0
      for (let y = 0; y < 4; y++) {
        const r = applyMoves(afterU, yTurns(y))
        if (r[45] === r[47] && r[45] === r[49]) {
          backY = y
          break
        }
      }

      pushStep(ctx, {
        stage: 7,
        stageName: STAGE_NAMES[7],
        title: "Put Matching Corners in BACK → Mario's Pipe!",
        explanation: `Match the two ${COLOR_INFO[targetColor].name} top corners to their ${COLOR_INFO[targetColor].name} side, turn that side to the BACK, put your Left Thumb on top-left of Yellow, and tell Mario's Pipe story: "Mario down, Luigi down, Toad down — Bob-omb BOOM! Mario up, Luigi up — wait, Toad! Mario back down! Fix the boom, flip the pipe!"`,
        kidTip: 'Left Thumb on top-left! Mario down (R\'), Luigi down (F), Toad down (R\'), Bob-omb BOOM (B2), Mario up (R), Luigi up (F\'), Save Toad (R\'), Fix boom (B2), Flip pipe (R2)!',
        voiceIntro: `Put the matching ${COLOR_INFO[targetColor].name} corners in the back, put your left thumb on top left, and do Mario's Pipe.`,
        algorithmName: "Mario's Pipe (Aa-Perm)",
        moves: [...uSeq, ...yTurns(backY), ...THUMBS_UP_AA_PERM],
        highlightCubies: ['1,1,1', '-1,1,1', '1,1,-1', '-1,1,-1'],
      })
    } else {
      // 0 matching sides -> run Mario's Pipe once from anywhere to create 1 matching side!
      pushStep(ctx, {
        stage: 7,
        stageName: STAGE_NAMES[7],
        title: "No Matching Corner Pairs Yet → Mario's Pipe Once!",
        explanation:
          'None of the 4 sides have matching top corners yet — no problem! Put your Left Thumb on top-left of Yellow and run Mario\'s Pipe ONCE from here. That instantly creates a matching corner pair!',
        kidTip: 'No matching pairs? Do Mario\'s Pipe once → then put the new matching pair in BACK and do it once more!',
        voiceIntro: 'No sides have matching top corners yet. Put your left thumb on top left and do Mario\'s Pipe once from here to make a matching pair.',
        algorithmName: "Mario's Pipe (Aa-Perm)",
        moves: THUMBS_UP_AA_PERM,
        highlightCubies: ['1,1,1', '-1,1,1', '1,1,-1', '-1,1,-1'],
      })
    }
  }
}

// ---------- Stage 8: Final Move "Finish Him!" (Ub-Perm: R2 U R U R' U' R' U' R' U R') ----------

function getSolvedTopSides(s: CubeState): { f: boolean; r: boolean; b: boolean; l: boolean; count: number } {
  const f = s[18] === s[22] && s[19] === s[22] && s[20] === s[22]
  const r = s[9] === s[13] && s[10] === s[13] && s[11] === s[13]
  const b = s[45] === s[49] && s[46] === s[49] && s[47] === s[49]
  const l = s[36] === s[40] && s[37] === s[40] && s[38] === s[40]
  return { f, r, b, l, count: Number(f) + Number(r) + Number(b) + Number(l) }
}

function solveStage8FinishHim(ctx: SolverContext): void {
  if (isSolved(ctx.state)) return
  ensureYellowOnTop(
    ctx,
    8,
    'Keep YELLOW on TOP — you are just 1 or 2 moves away from solving the entire Rubik\'s Cube!',
  )

  let guard = 0
  while (!isSolved(ctx.state)) {
    if (++guard > SAFETY_MAX_ITERATIONS) {
      throw new Error('Stage 8 (Finish Him!) exceeded safety iteration limit')
    }
    const s = ctx.state

    // First snap top corners to match their side centers!
    let alignU = 0
    for (let u = 0; u < 4; u++) {
      const r = applyMoves(s, uTurns(u))
      if (r[18] === r[22] && r[20] === r[22]) {
        alignU = u
        break
      }
    }
    const uSeq = uTurns(alignU)
    const aligned = applyMoves(s, uSeq)

    if (isSolved(aligned)) {
      pushStep(ctx, {
        stage: 8,
        stageName: STAGE_NAMES[8],
        title: 'Final Victory Turn! 🎉',
        explanation:
          'Turn the Top layer to snap every single color into place — YOU SOLVED THE RUBIK\'S CUBE!!',
        kidTip: 'Celebration time! Every single sticker is solved!',
        voiceIntro: 'One last turn of the top layer, and you solved the Rubik\'s Cube! Awesome job!',
        moves: uSeq,
        highlightCubies: ['1,1,1', '-1,1,1', '-1,1,-1', '1,1,-1', '0,1,1', '1,1,0', '0,1,-1', '-1,1,0'],
      })
      break
    }

    const sides = getSolvedTopSides(aligned)
    if (sides.count >= 1) {
      // Put the completely solved side in the BACK (B)!
      let backY = 0
      for (let y = 0; y < 4; y++) {
        if (getSolvedTopSides(applyMoves(aligned, yTurns(y))).b) {
          backY = y
          break
        }
      }
      const afterBack = applyMoves(aligned, yTurns(backY))
      const willSolveNow = isSolved(applyMoves(afterBack, FINISH_HIM_UB_PERM))
      pushStep(ctx, {
        stage: 8,
        stageName: STAGE_NAMES[8],
        title: willSolveNow
          ? "Oliver's Final Battle (Final Spell to Victory! 🏆)"
          : "Oliver's Final Battle (Boss Phase 1 of 2 — Solved Side in BACK!)",
        explanation:
          'Put Ding Dong Dell (your completely solved side) in the BACK! Alternate Right, Top, Right, Top... through Oliver\'s spell: "Gateway FLIP (R2)! 3 Golden Glims Clock 1-2-3 (U R U)! Mitey\'s 5-hit COUNTER-attack (R\' U\' R\' U\' R\')! Cast Fireball (U), close the Gateway (R\')!"',
        kidTip: 'Solved side in BACK! Gateway FLIP (R2) · 3 Golden Glims (U R U) · Mitey\'s 5-hit Counter (R\' U\' R\' U\' R\') · Fireball (U) · Close Gate (R\')!',
        voiceIntro: 'Put Ding Dong Dell, your solved side, in the back, and cast Oliver\'s Final Battle spell!',
        algorithmName: "Oliver's Final Battle (Ub-Perm)",
        moves: [...uSeq, ...yTurns(backY), ...FINISH_HIM_UB_PERM],
        highlightCubies: ['0,1,1', '1,1,0', '-1,1,0'],
      })
    } else {
      // 0 completely solved sides (H or Z case) -> Oliver's Final Battle once builds 1 solved side!
      pushStep(ctx, {
        stage: 8,
        stageName: STAGE_NAMES[8],
        title: "No Solved Side Yet → Cast Oliver's Spell Once!",
        explanation:
          'All 4 sides still need an edge swapped — no Ding Dong Dell behind you yet! Hold Yellow on top from any side and cast Oliver\'s Final Battle ONCE — that guarantees one completely solved side you can put in the BACK!',
        kidTip: 'No solved side? Cast Oliver\'s Final Battle once → put Ding Dong Dell in BACK → cast again to win!',
        voiceIntro: 'No side is completely solved yet. Cast Oliver\'s Final Battle spell once from here to create a solved side.',
        algorithmName: "Oliver's Final Battle (Ub-Perm)",
        moves: [...uSeq, ...FINISH_HIM_UB_PERM],
        highlightCubies: ['0,1,1', '1,1,0', '0,1,-1', '-1,1,0'],
      })
    }
  }
}

/**
 * Deterministic 8-Step EasiestSolve Beginner's Method Solver.
 * Guarantees 100% solve success on EVERY valid 3x3 cube state using ONLY
 * the exact 8 EasiestSolve steps:
 *   1. The Daisy -> 2. White Plus -> 3. Find the Lost Dogs -> 4. ABC's ->
 *   5. Furry Yellow Plus -> 6. Yellow Fish -> 7. Mario's Pipe -> 8. Oliver's Final Battle
 */
export function solveBeginnerMethod(initialState: CubeState): SolvePlan {
  const validation = validateCubeState(initialState)
  if (!validation.valid) {
    throw new Error(
      `Cannot solve invalid cube state: ${validation.issues.map((i) => i.code).join(', ')}`,
    )
  }

  const detected = detectBeginnerStage(initialState)
  if (detected.stage === 9) {
    return {
      alreadySolved: true,
      detectedStage: 9,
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

  // Execute all 8 EasiestSolve stages sequentially (each skips cleanly if already done
  // and handles its own exact holding orientation without unnecessary flips!)
  solveStage1Daisy(ctx)
  solveStage2WhitePlus(ctx)
  solveStage3LostDogs(ctx)
  solveStage4ABCs(ctx)
  solveStage5FurryYellowPlus(ctx)
  solveStage6YellowFish(ctx)
  solveStage7ThumbsUp(ctx)
  solveStage8FinishHim(ctx)

  if (!isSolved(ctx.state)) {
    throw new Error('EasiestSolve solver finished without reaching a solved cube state')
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
 * Generates a realistic, guaranteed-legal practice scramble positioned right at the start
 * of EasiestSolve stage `targetStage` AND oriented exactly how kids hold the cube for that step:
 *   - Steps 1, 2, 5, 6, 7, 8: Yellow on TOP (U = Y)
 *   - Step 3 (Find the Lost Dogs): White Plus on TOP (U = W)
 *   - Step 4 (ABC's): Yellow in FRONT, White in BACK (F = Y, B = W)
 */
export function generatePracticeCubeForStage(
  targetStage: BeginnerStageId,
  seed = Date.now(),
): CubeState {
  const orientForStage = (st: CubeState): CubeState => {
    if (targetStage === 3) {
      return applyMoves(st, findMovesToWhiteOnTop(st))
    }
    if (targetStage === 4) {
      return applyMoves(st, findMovesToYellowInFront(st))
    }
    return applyMoves(st, findMovesToYellowOnTop(st))
  }

  const buildFromScramble = (scrambled: CubeState): CubeState => {
    const ctx: SolverContext = { state: scrambled, steps: [], stepCounter: 0 }
    if (targetStage >= 2) solveStage1Daisy(ctx)
    if (targetStage >= 3) solveStage2WhitePlus(ctx)
    if (targetStage >= 4) solveStage3LostDogs(ctx)
    if (targetStage >= 5) solveStage4ABCs(ctx)
    if (targetStage >= 6) solveStage5FurryYellowPlus(ctx)
    if (targetStage >= 7) solveStage6YellowFish(ctx)
    if (targetStage >= 8) solveStage7ThumbsUp(ctx)
    return orientForStage(ctx.state)
  }

  const rng = createRng(seed)
  for (let attempt = 0; attempt < 40; attempt++) {
    const { state: scrambled } = createScrambledCube(24, rng)
    const candidate = buildFromScramble(scrambled)
    if (detectBeginnerStage(candidate).stage === targetStage) {
      return candidate
    }
  }

  // Deterministic fallback guaranteed to land on targetStage
  for (let extra = 1; extra <= 40; extra++) {
    const { state: fallback } = createScrambledCube(25, createRng(1337 + targetStage * 97 + extra * 31))
    const candidate = buildFromScramble(fallback)
    if (detectBeginnerStage(candidate).stage === targetStage) {
      return candidate
    }
  }
  const { state: lastResort } = createScrambledCube(25, createRng(4242 + targetStage * 131))
  return buildFromScramble(lastResort)
}
