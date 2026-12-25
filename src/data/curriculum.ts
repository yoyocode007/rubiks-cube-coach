import {
  findMovesToWhiteOnTop,
  findMovesToYellowInFront,
  generatePracticeCubeForStage,
  solveBeginnerMethod,
} from '../cube/beginnerSolver'
import {
  applyMove,
  applyMoves,
  createSolvedCube,
  findCubieCoordsByColors,
  invertMoves,
  MOVE_INFO,
  parseMoveSequence,
} from '../cube/cubeModel'
import { COLOR_INFO, type BeginnerStageId, type Color, type CubeState, type Move } from '../cube/types'
import {
  STAGE_EXPLANATIONS,
  type ExplanationBlock,
  type ExplanationCubePreview,
  type StageExplanation,
} from './stageExplanations'

export type { ExplanationBlock, ExplanationCubePreview, StageExplanation }

export const EASIEST_SOLVE_SITE_URL = 'https://easiestsolve.com/'
export const EASIEST_SOLVE_FULL_VIDEO_URL = 'https://www.youtube.com/watch?v=3RfYX7o9RbE'
export const GUIDE_PDF_URL = './guides/cube-buddy-8-step-guide.pdf'

export type MiniDiagramKind =
  | 'daisy-full'
  | 'daisy-middle'
  | 'daisy-bottom'
  | 'daisy-flipped'
  | 'cross-full'
  | 'cross-match'
  | 'cross-ready'
  | 'dog-right'
  | 'dog-left'
  | 'dog-bottom'
  | 'dog-stuck'
  | 'abc-left'
  | 'abc-right'
  | 'abc-stuck'
  | 'yellow-dot'
  | 'yellow-bar'
  | 'yellow-boomerang'
  | 'fish-ready'
  | 'fish-turtle'
  | 'fish-crab'
  | 'fish-starfish'
  | 'thumbs-one'
  | 'thumbs-none'
  | 'finish-one'
  | 'finish-none'

export interface TutorialCaseCard {
  id: string
  title: string
  subtitle: string
  diagram: MiniDiagramKind
  explanation: string
  kidPhrase: string
  algorithmLabel?: string
  setupState: CubeState
  demoMoves: Move[]
  /** Optional move-by-move coaching note shown for move index i (0..demoMoves.length-1) */
  moveNotes?: string[]
  /** Optional move-by-move highlighted cubies (overrides static highlightCubies when present) */
  moveHighlights?: string[][]
  highlightCubies: string[]
}

export interface StageLesson {
  id: BeginnerStageId
  title: string
  shortTitle: string
  accentHex: string
  goalTitle: string
  goalSummary: string
  holdCue: string
  magicPhrase: string
  /** Full self-sufficient kid-friendly story & setup explanations shown on the Explanations tab */
  explanationGuide: StageExplanation
  /** Official EasiestSolve YouTube lesson video for this exact step */
  videoUrl: string
  videoLabel: string
  /** 1-indexed page in the bundled offline printable PDF guide (Step N -> Page N+1) */
  guidePage: number
  showPeekBottom?: boolean
  cases: TutorialCaseCard[]
}

// ============================================================================
// Genuine, Stage-Accurate Base Cubes (Steps 1-7 NEVER prematurely solve cube!)
// ============================================================================

/** Step 1 & 2 base: Real 4-petal Daisy on TOP (U=Y), 0 White Plus edges done, corners/middle/yellow scrambled */
const REAL_DAISY_BASE: CubeState = generatePracticeCubeForStage(2, 4201)

/** Step 3 base: Real White Layer solved ON TOP (U=W, D=Y), middle & bottom yellow layers scrambled */
const REAL_WHITE_LAYER_TOP_BASE: CubeState = (() => {
  const s4 = generatePracticeCubeForStage(4, 3001)
  return applyMoves(s4, findMovesToWhiteOnTop(s4))
})()

/** Step 4 base: Real F2L solved (White layer + all 4 middle edges), oriented with White on TOP (U=W)
 *  so undoing ABC's + Fix Your Whites produces an exact Yellow-in-FRONT (F=Y, B=W) T-setup! */
const REAL_F2L_WHITE_TOP_BASE: CubeState = (() => {
  const s5 = generatePracticeCubeForStage(5, 4001)
  return applyMoves(s5, findMovesToWhiteOnTop(s5))
})()

/** Step 5 base: F2L + Yellow Plus solved (U=Y), Yellow corners & edges genuinely scrambled */
const REAL_YELLOW_PLUS_BASE: CubeState = generatePracticeCubeForStage(6, 5001)

/** Step 6 base: F2L + Entire Yellow TOP face solid Yellow (U=Y), top corners & edges NOT solved */
const REAL_YELLOW_TOP_BASE: CubeState = generatePracticeCubeForStage(7, 6001)

/** Step 7 base: F2L + solid Yellow TOP + all 4 corner pairs matching (headlights), top edges STILL unsolved! */
const REAL_HEADLIGHTS_BASE: CubeState = generatePracticeCubeForStage(8, 7001)

function undoFromBase(
  base: CubeState,
  movesStr: string,
): { setupState: CubeState; demoMoves: Move[] } {
  const demoMoves = parseMoveSequence(movesStr)
  const setupState = applyMoves(base, invertMoves(demoMoves))
  return { setupState, demoMoves }
}

/**
 * Dynamically tracks a physical piece (by its sticker color set) across every move
 * of a demo sequence so Focus Mode highlights ALWAYS follow the real colored piece
 * and NEVER point to a gray/empty target slot!
 */
function trackPieceAcrossMoves(
  setupState: CubeState,
  demoMoves: readonly Move[],
  pieceColors: readonly Color[],
  extraCoords?: readonly string[],
): string[][] {
  const result: string[][] = []
  let cur = setupState
  for (const mv of demoMoves) {
    const tracked = findCubieCoordsByColors(cur, pieceColors)
    const combined = extraCoords ? [...tracked, ...extraCoords] : tracked
    result.push(combined.length > 0 ? combined : ['0,1,0'])
    cur = applyMove(cur, mv)
  }
  return result
}

/**
 * Build a real Step 1 Full Daisy walkthrough from a freshly scrambled cube.
 */
function buildFullDaisyWalkthrough(): {
  setupState: CubeState
  demoMoves: Move[]
  moveNotes: string[]
  moveHighlights: string[][]
} {
  const startCube = generatePracticeCubeForStage(1, 1042)
  const plan = solveBeginnerMethod(startCube)
  const stage1Steps = plan.steps.filter((st) => st.stage === 1)
  const demoMoves: Move[] = []
  const moveNotes: string[] = []
  const moveHighlights: string[][] = []

  const uEdgePairs: readonly [number, number][] = [
    [1, 46], // UB
    [3, 37], // UL
    [5, 10], // UR
    [7, 19], // UF
  ]

  let cur = startCube
  stage1Steps.forEach((st, idx) => {
    // Identify which White Car becomes a new Daisy petal at the end of this step
    let carColors: [Color, Color] | null = null
    for (const [uIdx, sIdx] of uEdgePairs) {
      if (st.afterState[uIdx] === 'W' && st.beforeState[uIdx] !== 'W') {
        carColors = ['W', st.afterState[sIdx]]
        break
      }
    }
    // Fallback if a U-turn shifted petals: pick any White petal present on U in afterState
    if (!carColors) {
      for (const [uIdx, sIdx] of uEdgePairs) {
        if (st.afterState[uIdx] === 'W') {
          carColors = ['W', st.afterState[sIdx]]
          break
        }
      }
    }

    for (const mv of st.moves) {
      demoMoves.push(mv)
      moveNotes.push(`Car #${idx + 1}: ${st.title} — ${MOVE_INFO[mv].kidCue}!`)
      const tracked = carColors ? findCubieCoordsByColors(cur, carColors) : []
      moveHighlights.push(tracked.length > 0 ? tracked : ['0,1,0'])
      cur = applyMove(cur, mv)
    }
  })

  return { setupState: startCube, demoMoves, moveNotes, moveHighlights }
}

/**
 * Build a full Step 2 (Daisy -> White Plus) walkthrough from REAL_DAISY_BASE.
 */
function buildFullWhitePlusWalkthrough(): {
  setupState: CubeState
  demoMoves: Move[]
  moveNotes: string[]
  moveHighlights: string[][]
} {
  const plan = solveBeginnerMethod(REAL_DAISY_BASE)
  const stage2Steps = plan.steps.filter((st) => st.stage === 2)
  const demoMoves: Move[] = []
  const moveNotes: string[] = []
  const moveHighlights: string[][] = []

  let petalNum = 0
  let cur = REAL_DAISY_BASE

  for (const st of stage2Steps) {
    petalNum++
    const targetColor = st.afterState[22]
    for (const mv of st.moves) {
      demoMoves.push(mv)
      const after = applyMove(cur, mv)
      const frontColorName = COLOR_INFO[after[22]].name
      const activePetal = findCubieCoordsByColors(cur, ['W', targetColor])

      if (mv === 'y' || mv === "y'" || mv === 'y2') {
        moveNotes.push(
          `Petal ${petalNum} of 4: Turn the whole cube so the ${frontColorName} center faces you.`,
        )
        moveHighlights.push([...activePetal, '0,0,1', '0,1,0'])
      } else if (mv === 'U' || mv === "U'" || mv === 'U2') {
        const curFrontName = COLOR_INFO[cur[22]].name
        moveNotes.push(
          `Petal ${petalNum} of 4: Spin Top until the White-${curFrontName} petal tip matches the ${curFrontName} center!`,
        )
        moveHighlights.push([...activePetal, '0,0,1'])
      } else if (mv === 'F2') {
        const curFrontName = COLOR_INFO[cur[22]].name
        moveNotes.push(
          `Petal ${petalNum} of 4: ${curFrontName} matches ${curFrontName}! Flip Front TWICE (180°) to send it down to the White Plus!`,
        )
        moveHighlights.push([...activePetal, '0,0,1'])
      } else {
        moveNotes.push(`Petal ${petalNum} of 4: ${MOVE_INFO[mv].kidCue}`)
        moveHighlights.push(activePetal.length > 0 ? activePetal : ['0,1,0'])
      }

      cur = after
    }
  }

  return {
    setupState: REAL_DAISY_BASE,
    demoMoves,
    moveNotes,
    moveHighlights,
  }
}

function buildAlreadyMatchedDaisy(): { setupState: CubeState; demoMoves: Move[] } {
  const frontCenter = REAL_DAISY_BASE[22]
  for (const rot of [[], ['U'], ["U'"], ['U2']] as Move[][]) {
    const candidate = applyMoves(REAL_DAISY_BASE, rot)
    if (candidate[7] === 'W' && candidate[19] === frontCenter) {
      return { setupState: candidate, demoMoves: ['F2'] }
    }
  }
  return { setupState: REAL_DAISY_BASE, demoMoves: ['F2'] }
}

function buildOnePetalMatchAndFlip(): {
  setupState: CubeState
  demoMoves: Move[]
  moveNotes: string[]
} {
  const { setupState: matched } = buildAlreadyMatchedDaisy()
  const frontName = COLOR_INFO[matched[22]].name
  const setupState = applyMove(matched, 'U')
  return {
    setupState,
    demoMoves: ["U'", 'F2'],
    moveNotes: [
      `Spin Top RIGHT so the White-${frontName} petal tip matches the ${frontName} center right below it!`,
      `Now ${frontName} matches ${frontName} — flip Front TWICE (180°) to lock it into the White Plus!`,
    ],
  }
}

/**
 * Helper to build a Step 6 Ocean Friend setup (Turtle, Crab, or Starfish / Clean Plus)
 * pre-aligned to match EasiestSolve's exact Step 6 diagram and solved cleanly via our solver!
 */
function buildOceanFriendCase(friend: 'turtle' | 'crab' | 'starfish'): {
  setupState: CubeState
  demoMoves: Move[]
  moveNotes: string[]
} {
  for (let seed = 6100; seed < 6600; seed++) {
    let cube = generatePracticeCubeForStage(6, seed)
    const u0 = cube[0] === 'Y'
    const u2 = cube[2] === 'Y'
    const u6 = cube[6] === 'Y'
    const u8 = cube[8] === 'Y'
    const yCount = Number(u0) + Number(u2) + Number(u6) + Number(u8)
    const isDiag = (u0 && u8) || (u2 && u6)

    let matched = false
    if (friend === 'starfish' && yCount === 0) {
      // ⭐ Starfish (Clean Plus): 2 Yellow corner stickers on the LEFT side (L[0]=36 & L[2]=38)
      for (let u = 0; u < 4 && !(cube[36] === 'Y' && cube[38] === 'Y'); u++) {
        cube = applyMove(cube, 'U')
      }
      matched = cube[36] === 'Y' && cube[38] === 'Y'
    } else if (friend === 'crab' && yCount === 2 && isDiag) {
      // 🦀 Crab: Back-Left (U[0]) & Front-Right (U[8]) Yellow + Yellow facing FRONT on front-left (F[0]=18)
      for (let u = 0; u < 4 && !(cube[0] === 'Y' && cube[8] === 'Y' && cube[18] === 'Y'); u++) {
        cube = applyMove(cube, 'U')
      }
      matched = cube[0] === 'Y' && cube[8] === 'Y' && cube[18] === 'Y'
    } else if (friend === 'turtle' && yCount === 2 && !isDiag) {
      // 🐢 Turtle: 2 adjacent Yellow corners in BACK (U[0] & U[2]), Turtle head facing front!
      for (let u = 0; u < 4 && !(cube[0] === 'Y' && cube[2] === 'Y'); u++) {
        cube = applyMove(cube, 'U')
      }
      matched = cube[0] === 'Y' && cube[2] === 'Y'
    }

    if (matched) {
      const plan = solveBeginnerMethod(cube)
      const stage6Steps = plan.steps.filter((st) => st.stage === 6)
      const demoMoves: Move[] = []
      const moveNotes: string[] = []
      stage6Steps.forEach((st, sIdx) => {
        st.moves.forEach((mv) => {
          demoMoves.push(mv)
          moveNotes.push(`Round ${sIdx + 1} (${st.title}): ${MOVE_INFO[mv].kidCue}`)
        })
      })
      return { setupState: cube, demoMoves, moveNotes }
    }
  }
  // Guaranteed deterministic fallback
  const fallback = undoFromBase(REAL_YELLOW_TOP_BASE, "R U R' U R U2 R'")
  return { ...fallback, moveNotes: fallback.demoMoves.map((m) => MOVE_INFO[m].kidCue) }
}

/**
 * Helper to build a Step 8 Finish Him! setup with 0 solved sides (H-perm or Z-perm),
 * resolved completely via our exact Ub-Perm solver!
 */
function buildZeroSolvedSidesFinishHim(): {
  setupState: CubeState
  demoMoves: Move[]
  moveNotes: string[]
} {
  const hPerm = parseMoveSequence('R2 U2 R U2 R2 U2 R2 U2 R U2 R2')
  const setupState = applyMoves(createSolvedCube(), hPerm)
  const plan = solveBeginnerMethod(setupState)
  const stage8Steps = plan.steps.filter((st) => st.stage === 8)
  const demoMoves: Move[] = []
  const moveNotes: string[] = []
  stage8Steps.forEach((st, sIdx) => {
    st.moves.forEach((mv) => {
      demoMoves.push(mv)
      moveNotes.push(`Round ${sIdx + 1} (${st.title}): ${MOVE_INFO[mv].kidCue}`)
    })
  })
  return { setupState, demoMoves, moveNotes }
}

export const CURRICULUM_STAGES: readonly StageLesson[] = [
  // ==========================================================================
  // STEP 1: THE DAISY (Park the 4 White Cars around the Yellow House!)
  // ==========================================================================
  {
    id: 1,
    title: 'Step 1: The Daisy',
    shortTitle: 'Daisy',
    accentHex: '#EAB308',
    goalTitle: 'Park all 4 White Cars around the Yellow House!',
    goalSummary:
      'Hold the Yellow center ("Yellow House") on TOP! The 4 White edge pieces are your "White Cars" (ignore White corners — they are just trouble!). Drive all 4 White Cars up around the Yellow House so the top looks like a bright Daisy flower!',
    holdCue: 'Yellow House on TOP · Park 4 White Cars around it!',
    magicPhrase: 'No car crashes! Always spin the Top layer to open an empty parking spot before driving a White Car up!',
    explanationGuide: STAGE_EXPLANATIONS[1],
    videoUrl: 'https://youtu.be/gXHHhhiSvM4',
    videoLabel: 'Watch Step 1 Video: The Daisy',
    guidePage: 2,
    showPeekBottom: true,
    cases: [
      (() => {
        const { setupState, demoMoves } = undoFromBase(REAL_DAISY_BASE, 'R')
        return {
          id: 'daisy-road',
          title: 'White Car on the Road (Middle Layer)',
          subtitle: '1 quick drive straight up to the Yellow House!',
          diagram: 'daisy-middle' as const,
          explanation:
            'Spot a White Car driving on the side road (middle layer). Check that the parking spot above it on top is open so cars don\'t crash, then drive the Right side UP!',
          kidPhrase: 'Car on the road? Open spot on top → Drive Right Side UP!',
          setupState,
          demoMoves,
          moveNotes: ['Drive Right Side UP — watch the White Car park right beside the Yellow House!'],
          moveHighlights: trackPieceAcrossMoves(setupState, demoMoves, [setupState[23], setupState[12]]),
          highlightCubies: ['1,0,1'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = undoFromBase(REAL_DAISY_BASE, 'F2')
        return {
          id: 'daisy-teleport',
          title: 'Teleporting White Car (Hiding on Bottom)',
          subtitle: 'Double-flip (180°) teleports it straight to the top!',
          diagram: 'daisy-bottom' as const,
          explanation:
            'Found a White Car hiding on the bottom? Tap "Peek Bottom" to spot it! Line up an empty parking spot directly above it on the Yellow top, then flip Front TWICE (180°) to teleport it straight up!',
          kidPhrase: 'Bottom White Car? Line up an open spot → Flip Front TWICE (180°)!',
          setupState,
          demoMoves,
          moveNotes: ['Flip Front TWICE (180°) to teleport that bottom White Car straight into the Daisy!'],
          moveHighlights: trackPieceAcrossMoves(setupState, demoMoves, [setupState[28], setupState[25]]),
          highlightCubies: ['0,-1,1'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = undoFromBase(REAL_DAISY_BASE, 'F U R')
        return {
          id: 'daisy-median',
          title: 'White Car Stuck in the Median (Sideways)',
          subtitle: 'Spin onto the road → open a spot → drive UP!',
          diagram: 'daisy-flipped' as const,
          explanation:
            'When a White Car is stuck in the median (top or bottom middle, facing YOU sideways): turn Front once to put it onto the road, spin Top to open a parking spot (no crashes!), then drive Right Side UP!',
          kidPhrase: 'Stuck in the median? Front once onto the road → open a spot → drive UP!',
          setupState,
          demoMoves,
          moveNotes: [
            'Turn Front clockwise once so the White Car moves out of the median onto the road!',
            'Spin Top LEFT to slide an empty parking spot over to the right (no car crashes!).',
            'Drive Right Side UP — your 4th White Car parks neatly in the Daisy!',
          ],
          moveHighlights: trackPieceAcrossMoves(setupState, demoMoves, [setupState[7], setupState[19]]),
          highlightCubies: ['0,1,1'],
        }
      })(),
      (() => {
        const full = buildFullDaisyWalkthrough()
        return {
          id: 'daisy-full',
          title: 'Watch Full Daisy (Park All 4 White Cars!)',
          subtitle: 'Step-by-step from a scrambled cube to a full 4-petal Daisy',
          diagram: 'daisy-full' as const,
          explanation:
            'Watch all 4 White Cars get parked around the Yellow House from a freshly scrambled cube! Notice how we completely ignore corners during Step 1.',
          kidPhrase: '4 White Cars parked around the Yellow House = Daisy complete! Ready for Step 2!',
          setupState: full.setupState,
          demoMoves: full.demoMoves,
          moveNotes: full.moveNotes,
          moveHighlights: full.moveHighlights,
          highlightCubies: ['0,1,0'],
        }
      })(),
    ],
  },

  // ==========================================================================
  // STEP 2: THE WHITE PLUS (Match Petal Tips & Flip 180°!)
  // ==========================================================================
  {
    id: 2,
    title: 'Step 2: The White Plus',
    shortTitle: 'White Plus',
    accentHex: '#0EA5E9',
    goalTitle: 'Start from your Daisy — match each petal tip and flip 180°!',
    goalSummary:
      'Keep your 4-petal Daisy on TOP! For each White petal, look at its side color ("petal tip") and spin ONLY the Top layer until it matches the center sticker right underneath it. Then flip that Front face TWICE (180°) to send it down to build your White Plus!',
    holdCue: 'Start with 4-Petal Daisy on TOP → White Plus builds on BOTTOM!',
    magicPhrase: 'Match the petal tip to its center FIRST, then flip Front TWICE (180°)! Repeat for all 4 petals!',
    explanationGuide: STAGE_EXPLANATIONS[2],
    videoUrl: 'https://youtu.be/_xALVcV311Q',
    videoLabel: 'Watch Step 2 Video: The White Plus',
    guidePage: 3,
    showPeekBottom: true,
    cases: [
      (() => {
        const full = buildFullWhitePlusWalkthrough()
        return {
          id: 'plus-full-4',
          title: 'Full White Plus: All 4 Petals (From Daisy!)',
          subtitle: 'Starts from your 4-petal Daisy and flips all 4 petals down',
          diagram: 'cross-full' as const,
          explanation:
            'Start right from your 4-petal Daisy! Match each petal tip to its matching center, flip Front TWICE (180°), and turn to the next side. Tap "Peek Bottom" when done to admire your White Plus with 2 matching colors on every side!',
          kidPhrase: 'Match petal tip → Flip Front TWICE (180°) → Next side! All 4 petals make the White Plus!',
          setupState: full.setupState,
          demoMoves: full.demoMoves,
          moveNotes: full.moveNotes,
          moveHighlights: full.moveHighlights,
          highlightCubies: ['0,1,1', '0,0,1'],
        }
      })(),
      (() => {
        const one = buildOnePetalMatchAndFlip()
        const frontColor = one.setupState[22]
        return {
          id: 'plus-one-petal',
          title: 'Just 1 Petal: Spin Top to Match Tip, Then Flip 180°',
          subtitle: 'Quick 2-move replay for a single Daisy petal',
          diagram: 'cross-match' as const,
          explanation:
            'Spin ONLY the Top layer until the White petal\'s side tip matches the Front center sticker. Then flip Front TWICE (180°) straight down to the White bottom!',
          kidPhrase: 'Spin Top to match colors → Flip Front TWICE (180°)!',
          setupState: one.setupState,
          demoMoves: one.demoMoves,
          moveNotes: one.moveNotes,
          moveHighlights: trackPieceAcrossMoves(one.setupState, one.demoMoves, ['W', frontColor], ['0,0,1']),
          highlightCubies: ['-1,1,0', '0,0,1'],
        }
      })(),
      (() => {
        const ready = buildAlreadyMatchedDaisy()
        const frontName = COLOR_INFO[ready.setupState[22]].name
        return {
          id: 'plus-already-matched',
          title: 'Lucky Petal! Tip Already Matches Center',
          subtitle: 'Skip the Top turn and flip Front TWICE right away',
          diagram: 'cross-ready' as const,
          explanation: `Look! The ${frontName} petal tip ALREADY matches the ${frontName} center right underneath it. Skip the Top spin and flip Front TWICE (180°) right down to the White Plus!`,
          kidPhrase: 'Petal tip already matches? Just flip Front TWICE (180°)!',
          setupState: ready.setupState,
          demoMoves: ready.demoMoves,
          moveNotes: [`${frontName} already matches ${frontName} — flip Front TWICE (180°) to lock it in!`],
          moveHighlights: [['0,1,1', '0,0,1']],
          highlightCubies: ['0,1,1', '0,0,1'],
        }
      })(),
    ],
  },

  // ==========================================================================
  // STEP 3: FIND THE LOST DOGS (White Plus on TOP! D F D' F' / D' F' D F)
  // ==========================================================================
  {
    id: 3,
    title: 'Step 3: Find the Lost Dogs',
    shortTitle: 'Lost Dogs',
    accentHex: '#22C55E',
    goalTitle: 'Hold White Plus on TOP — bring all 4 Lost Dogs (White corners) home!',
    goalSummary:
      'Flip your cube over so the White Plus is on TOP like a farmhouse on a hill! Look along the bottom row (Layer 3) for a White corner ("Lost Dog"). Match its side color ("dog\'s tail") under its matching center ("farmer"), see which way the dog points (Right or Left), and walk the dog home!',
    holdCue: 'White Plus on TOP! · Look on Layer 3 (Bottom) for Lost Dogs',
    magicPhrase: 'Hide the dog away → Farmer comes down → Dog smells farmer → Farmer takes dog HOME!',
    explanationGuide: STAGE_EXPLANATIONS[3],
    videoUrl: 'https://youtu.be/NebUODsY7CQ',
    videoLabel: 'Watch Step 3 Video: Find the Lost Dogs',
    guidePage: 4,
    showPeekBottom: true,
    cases: [
      (() => {
        const { setupState, demoMoves } = undoFromBase(REAL_WHITE_LAYER_TOP_BASE, "D F D' F'")
        const farmerName = COLOR_INFO[setupState[22]].name
        return {
          id: 'dog-right',
          title: 'Lost Dog Pointing RIGHT (Hide Right!)',
          subtitle: 'Tail matches farmer, White points RIGHT → 4 easy moves!',
          diagram: 'dog-right' as const,
          explanation: `The Lost Dog's ${farmerName} tail matches the ${farmerName} farmer right above it, and its White nose points RIGHT! Hide the dog right (Bottom RIGHT), bring the Front farmer down (Front CW), bring the dog back to smell the farmer (Bottom LEFT), and take the dog home (Front CCW)!`,
          kidPhrase: 'Pointing RIGHT? Hide Right (D) · Farmer Down (F) · Dog Back (D\') · Go Home (F\')!',
          algorithmLabel: 'Lost Dog Right',
          setupState,
          demoMoves,
          moveNotes: [
            '1 of 4: Hide the dog to the RIGHT (Bottom RIGHT) so the farmer doesn\'t scare it!',
            '2 of 4: Front farmer comes DOWN (Front Clockwise) to meet the dog.',
            '3 of 4: Dog comes back to smell the farmer (Bottom LEFT) — they pair up!',
            '4 of 4: Farmer takes the dog HOME to the White top (Front Counter-Clockwise)!',
          ],
          moveHighlights: [['1,-1,1'], ['1,-1,-1'], ['1,-1,-1'], ['1,-1,1']],
          highlightCubies: ['1,-1,1'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = undoFromBase(REAL_WHITE_LAYER_TOP_BASE, "D' F' D F")
        const farmerName = COLOR_INFO[setupState[22]].name
        return {
          id: 'dog-left',
          title: 'Lost Dog Pointing LEFT (Hide Left!)',
          subtitle: 'Tail matches farmer, White points LEFT → mirror 4 moves!',
          diagram: 'dog-left' as const,
          explanation: `The Lost Dog's ${farmerName} tail matches the ${farmerName} farmer right above it, and its White nose points LEFT! Hide the dog left (Bottom LEFT), bring the Front farmer down (Front CCW), bring the dog back (Bottom RIGHT), and take the dog home (Front CW)!`,
          kidPhrase: 'Pointing LEFT? Hide Left (D\') · Farmer Down (F\') · Dog Back (D) · Go Home (F)!',
          algorithmLabel: 'Lost Dog Left',
          setupState,
          demoMoves,
          moveNotes: [
            '1 of 4: Hide the dog to the LEFT (Bottom LEFT)!',
            '2 of 4: Front farmer comes DOWN (Front Counter-Clockwise)!',
            '3 of 4: Dog comes back to smell the farmer (Bottom RIGHT) — paired up!',
            '4 of 4: Farmer takes the dog HOME to the White top (Front Clockwise)!',
          ],
          moveHighlights: [['-1,-1,1'], ['-1,-1,-1'], ['-1,-1,-1'], ['-1,-1,1']],
          highlightCubies: ['-1,-1,1'],
        }
      })(),
      (() => {
        // Real White-on-Top state with 3 solved top corners and 1 Lost Dog face-down at DFR (D[2] === 'W')!
        const { setupState, demoMoves } = undoFromBase(
          REAL_WHITE_LAYER_TOP_BASE,
          "R' D2 R D D F D' F'",
        )
        const farmerName = COLOR_INFO[setupState[22]].name
        return {
          id: 'dog-bottom',
          title: 'Lost Dog Hiding on the Very Bottom!',
          subtitle: 'Line up under empty top corner → Right DOWN → Bottom TWICE → Right UP!',
          diagram: 'dog-bottom' as const,
          explanation:
            'Tap "Peek Bottom" — this Lost Dog has its White sticker facing straight DOWN on the bottom right under the empty top-right corner! Push Right DOWN, spin Bottom TWICE (180°), lift Right UP to fix your White Plus, match its tail to the farmer, and walk the dog home!',
          kidPhrase: 'Under an empty corner → Right DOWN · Bottom TWICE · Right UP → now rescue the dog!',
          algorithmLabel: 'Bottom Dog Pop + Rescue',
          setupState,
          demoMoves,
          moveNotes: [
            '1: Push Right Side DOWN so the empty top corner drops down to grab the bottom dog.',
            '2: Spin Bottom TWICE (180°) to swing the Lost Dog onto the side of Layer 3!',
            '3: Lift Right Side back UP so your White Plus stays safe!',
            `4: Spin Bottom RIGHT to match the dog's ${farmerName} tail under the ${farmerName} farmer!`,
            '5: Hide dog RIGHT (Bottom RIGHT)!',
            '6: Front farmer comes DOWN (Front CW)!',
            '7: Dog comes back to smell the farmer (Bottom LEFT)!',
            '8: Farmer takes the dog HOME (Front CCW) — all 4 Lost Dogs home!',
          ],
          moveHighlights: [
            ['1,-1,1'],
            ['1,-1,-1'],
            ['-1,-1,1'],
            ['-1,-1,1'],
            ['1,-1,1'],
            ['1,-1,-1'],
            ['1,-1,-1'],
            ['1,-1,1'],
          ],
          highlightCubies: ['1,-1,1'],
        }
      })(),
      (() => {
        // Real White-on-Top state with 3 solved top corners and 1 colored White Lost Dog STUCK & TWISTED right at UFR (1,1,1)!
        const { setupState, demoMoves } = undoFromBase(
          REAL_WHITE_LAYER_TOP_BASE,
          "R' D' R D D F D' F'",
        )
        const farmerName = COLOR_INFO[setupState[22]].name
        return {
          id: 'dog-stuck',
          title: 'Lost Dog Stuck on the Top Row (Twisted!)',
          subtitle: 'Pop it down to Layer 3, then walk it right back home!',
          diagram: 'dog-stuck' as const,
          explanation:
            'Look at the front-right top corner — that White Lost Dog is already up on the top row, just twisted sideways (White pointing right instead of up)! Push Right DOWN, spin Bottom LEFT to slide it away, lift Right back UP — now it\'s safely on Layer 3 ready to walk home!',
          kidPhrase: 'Stuck on top? Right DOWN · Bottom LEFT · Right UP pops it safely to Layer 3!',
          algorithmLabel: 'Top Dog Pop + Rescue',
          setupState,
          demoMoves,
          moveNotes: [
            '1: Push Right Side DOWN to drop the twisted Lost Dog down to Layer 3.',
            '2: Spin Bottom LEFT to slide the Lost Dog out of the right column.',
            '3: Lift Right Side back UP to protect your White Plus!',
            `4: Spin Bottom RIGHT to match the dog's ${farmerName} tail under the ${farmerName} farmer!`,
            '5: Hide dog RIGHT (Bottom RIGHT)!',
            '6: Front farmer comes DOWN (Front CW)!',
            '7: Dog comes back to smell the farmer (Bottom LEFT)!',
            '8: Farmer takes the dog HOME (Front CCW) — White top complete!',
          ],
          moveHighlights: [
            ['1,1,1'],
            ['1,-1,1'],
            ['-1,-1,1'],
            ['-1,-1,1'],
            ['1,-1,1'],
            ['1,-1,-1'],
            ['1,-1,-1'],
            ['1,-1,1'],
          ],
          highlightCubies: ['1,1,1'],
        }
      })(),
    ],
  },

  // ==========================================================================
  // STEP 4: ABC's (Yellow in FRONT, White in BACK — Delicious Sandwich!)
  // ==========================================================================
  {
    id: 4,
    title: "Step 4: ABC's",
    shortTitle: "ABC's",
    accentHex: '#F97316',
    goalTitle: 'Solve the Middle Layer with A-B-C-D (Delicious Sandwich!)-E-F!',
    goalSummary:
      'Hold YELLOW facing YOU in Front and your solved WHITE side in BACK! Find a front edge with NO Yellow, spin Front until its top color makes a big "T" on top, and check its front tip color to see if your Keyword is LEFT or RIGHT. Then run A-B-C-D-E-F!',
    holdCue: 'Yellow in FRONT · Solved White in BACK · Make a big T on TOP!',
    magicPhrase: 'A: Away · B: Bottom · C: Column · D: Delicious Sandwich · E: Everything Up · F: Fix Your Whites!',
    explanationGuide: STAGE_EXPLANATIONS[4],
    videoUrl: 'https://youtu.be/Qva9eJcSrcE',
    videoLabel: "Watch Step 4 Video: ABC's",
    guidePage: 5,
    cases: [
      (() => {
        const { setupState, demoMoves } = undoFromBase(
          REAL_F2L_WHITE_TOP_BASE,
          "F D' L E' L' U z' y2 D M D' M'",
        )
        const topName = COLOR_INFO[setupState[4]].name
        const leftName = COLOR_INFO[setupState[40]].name
        return {
          id: 'abc-left',
          title: 'Keyword = LEFT (Big T → Goes Left!)',
          subtitle: 'A-Away · B-Bottom · C-Column · D-Delicious Sandwich · E-Up · F-Fix Whites!',
          diagram: 'abc-left' as const,
          explanation: `The ${topName} sticker on top makes a big "${topName} T", and the front tip is ${leftName} (matching the LEFT center!) — so our Keyword is LEFT! Watch A-B-C-D-E move the middle row like a Delicious Sandwich, then F reunites the lonely White!`,
          kidPhrase: 'Keyword LEFT! Away · Bottom Left · Left Down · Sandwich Left · Left Up · Fix Whites!',
          algorithmLabel: "ABC's LEFT + Fix Whites",
          setupState,
          demoMoves,
          moveNotes: [
            'A (Away): Turn Front Clockwise so the top edge moves AWAY from Left!',
            'B (Bottom): Spin the Bottom row to the LEFT (our keyword!).',
            'C (Column): Pull the LEFT Column DOWN toward you.',
            'D (Delicious Sandwich!): Slide the MIDDLE horizontal row LEFT like a sandwich!',
            'E (Everything back up!): Push the LEFT Column back UP!',
            'F (Fix Your Whites 1/7): Spin Top LEFT so the 3 Whites join the 5 Whites on the Right (making 8!).',
            'F (Fix Your Whites 2/7): Roll the 8 Whites up onto the TOP face!',
            'F (Fix Your Whites 3/7): Turn cube around so the 1 missing White spot sits in front!',
            'F (Fix Your Whites 4/7): Hide the lonely White below to the RIGHT (Bottom RIGHT)!',
            'F (Fix Your Whites 5/7): Pull the MIDDLE vertical column DOWN!',
            'F (Fix Your Whites 6/7): Bring the lonely White back to center (Bottom LEFT)!',
            'F (Fix Your Whites 7/7): Push the MIDDLE vertical column UP — all 9 Whites reunited & middle edge SOLVED!',
          ],
          moveHighlights: trackPieceAcrossMoves(setupState, demoMoves, [setupState[7], setupState[19]]),
          highlightCubies: ['0,1,1'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = undoFromBase(
          REAL_F2L_WHITE_TOP_BASE,
          "F' D R' E R U' z y2 D' M D M'",
        )
        const topName = COLOR_INFO[setupState[4]].name
        const rightName = COLOR_INFO[setupState[13]].name
        return {
          id: 'abc-right',
          title: 'Keyword = RIGHT (Big T → Goes Right!)',
          subtitle: 'Exact mirror of LEFT with the Delicious Sandwich going RIGHT!',
          diagram: 'abc-right' as const,
          explanation: `The ${topName} sticker on top makes a big "${topName} T", and the front tip is ${rightName} (matching the RIGHT center!) — so our Keyword is RIGHT! Run the exact mirror of A-B-C-D-E, then F reunites your Whites!`,
          kidPhrase: 'Keyword RIGHT! Away · Bottom Right · Right Down · Sandwich Right · Right Up · Fix Whites!',
          algorithmLabel: "ABC's RIGHT + Fix Whites",
          setupState,
          demoMoves,
          moveNotes: [
            'A (Away): Turn Front Counter-Clockwise so the top edge moves AWAY from Right!',
            'B (Bottom): Spin the Bottom row to the RIGHT (our keyword!).',
            'C (Column): Pull the RIGHT Column DOWN toward you.',
            'D (Delicious Sandwich!): Slide the MIDDLE horizontal row RIGHT like a sandwich!',
            'E (Everything back up!): Push the RIGHT Column back UP!',
            'F (Fix Your Whites 1/7): Spin Top RIGHT so the 3 Whites join the 5 Whites on the Left (making 8!).',
            'F (Fix Your Whites 2/7): Roll the 8 Whites up onto the TOP face!',
            'F (Fix Your Whites 3/7): Turn cube around so the 1 missing White spot sits in front!',
            'F (Fix Your Whites 4/7): Hide the lonely White below to the LEFT (Bottom LEFT)!',
            'F (Fix Your Whites 5/7): Pull the MIDDLE vertical column DOWN!',
            'F (Fix Your Whites 6/7): Bring the lonely White back to center (Bottom RIGHT)!',
            'F (Fix Your Whites 7/7): Push the MIDDLE vertical column UP — all 9 Whites reunited & middle edge SOLVED!',
          ],
          moveHighlights: trackPieceAcrossMoves(setupState, demoMoves, [setupState[7], setupState[19]]),
          highlightCubies: ['0,1,1'],
        }
      })(),
      (() => {
        // Real Stage 4 cube where ALL 4 Yellow-front edges have Yellow and two middle edges (FR <-> BR) are swapped!
        // Put the stuck colored middle edge right at UR (1,1,0 — front-top-right, 100% visible!) and pop it out with ABC's RIGHT!
        const rightPopMoves = parseMoveSequence("F' D R' E R U' z y2 D' M D M' x")
        const yTopF2L = generatePracticeCubeForStage(5, 4001)
        const swappedMiddle = applyMoves(yTopF2L, parseMoveSequence('R2 U2 R2 U2 R2 U2'))
        const frontSwapped = applyMoves(swappedMiddle, findMovesToYellowInFront(swappedMiddle))
        // Roll cube around z so one of the two swapped colored middle edges sits right at UR (top-right slot: U[5], R[1])!
        let stuckDemoSetup = frontSwapped
        for (const zRot of [[], ['z'], ["z'"], ['z2']] as Move[][]) {
          const cand = applyMoves(frontSwapped, zRot)
          if (!(cand[5] === cand[4] && cand[10] === cand[13])) {
            stuckDemoSetup = cand
            break
          }
        }
        const stuckTopName = COLOR_INFO[stuckDemoSetup[5]].name
        const stuckRightName = COLOR_INFO[stuckDemoSetup[10]].name
        const topCenterName = COLOR_INFO[stuckDemoSetup[4]].name
        const rightCenterName = COLOR_INFO[stuckDemoSetup[13]].name
        return {
          id: 'abc-stuck',
          title: 'Stuck Middle Edge (All Front Edges Have Yellow!)',
          subtitle: 'Run ABC\'s once on the stuck slot to pop it out!',
          diagram: 'abc-stuck' as const,
          explanation: `All 4 edges around the Yellow center have Yellow, while the highlighted ${stuckTopName}-${stuckRightName} edge is stuck in the ${topCenterName}-${rightCenterName} top-right slot! Run ABC's RIGHT once — it pops that colored stuck edge right out onto the Yellow front so you can put it in its real home!`,
          kidPhrase: 'No non-Yellow edges in front? Run ABC\'s once on the stuck slot to pop it free!',
          algorithmLabel: "Pop Out with ABC's RIGHT",
          setupState: stuckDemoSetup,
          demoMoves: rightPopMoves,
          moveNotes: [
            'A (Away): Front Counter-Clockwise.',
            'B (Bottom): Bottom RIGHT.',
            'C (Column): Right Column DOWN — watch the stuck colored edge drop out!',
            'D (Delicious Sandwich!): Middle horizontal row RIGHT!',
            'E (Everything back up!): Right Column UP.',
            'F (Fix Whites 1/7): Top RIGHT (3 + 5 = 8 Whites!).',
            'F (Fix Whites 2/7): Roll 8 Whites to TOP.',
            'F (Fix Whites 3/7): Turn cube around so missing spot is in front.',
            'F (Fix Whites 4/7): Hide lonely White (Bottom LEFT).',
            'F (Fix Whites 5/7): Middle column DOWN.',
            'F (Fix Whites 6/7): Lonely White back (Bottom RIGHT).',
            'F (Fix Whites 7/7): Middle column UP — all 9 Whites safe!',
            `Tilt Yellow back to FRONT — the ${stuckTopName}-${stuckRightName} edge popped right out onto the Yellow front!`,
          ],
          moveHighlights: trackPieceAcrossMoves(stuckDemoSetup, rightPopMoves, [
            stuckDemoSetup[5],
            stuckDemoSetup[10],
          ]),
          highlightCubies: ['1,1,0'],
        }
      })(),
    ],
  },

  // ==========================================================================
  // STEP 5: THE FURRY YELLOW PLUS (F U R U' R' F' — FUR-URF!)
  // ==========================================================================
  {
    id: 5,
    title: 'Step 5: Furry Yellow Plus',
    shortTitle: 'Yellow Plus',
    accentHex: '#F59E0B',
    goalTitle: 'Make a Yellow Plus (+) on top with the "FUR-URF" chant!',
    goalSummary:
      'Your bottom 2 layers are completely solved! Hold YELLOW on TOP and look ONLY at the 4 Yellow edge stickers around the center (ignore corners!). Use ONE super catchy 6-move chant: "F-U-R clockwise, U-R-F counter-clockwise!"',
    holdCue: 'Yellow on TOP · Ignore corners! · Dot → Bar → Boomerang → Plus!',
    magicPhrase: 'Chant: "F - U - R clockwise, U - R - F counter-clockwise!" (F U R U\' R\' F\')',
    explanationGuide: STAGE_EXPLANATIONS[5],
    videoUrl: 'https://youtu.be/p-t2uHKmnjQ',
    videoLabel: 'Watch Step 5 Video: Furry Yellow Plus',
    guidePage: 6,
    cases: [
      (() => {
        const { setupState, demoMoves } = undoFromBase(REAL_YELLOW_PLUS_BASE, "F U R U' R' F'")
        return {
          id: 'yp-boomerang',
          title: 'Yellow Boomerang (9 o\'clock)',
          subtitle: 'Point Boomerang Back & Left → 1× FUR-URF = Yellow Plus!',
          diagram: 'yellow-boomerang' as const,
          explanation:
            'Spin Top so the two Yellow edges sit at BACK and LEFT (like 9 o\'clock on a clock — a little Yellow Boomerang!). Do "F-U-R clockwise, U-R-F counter-clockwise!" ONCE to finish your Furry Yellow Plus!',
          kidPhrase: 'Boomerang at 9 o\'clock → F-U-R clockwise, U-R-F counter-clockwise = Yellow Plus!',
          algorithmLabel: 'FUR-URF (1×)',
          setupState,
          demoMoves,
          moveNotes: [
            '1 of 6 (F): Front Clockwise',
            '2 of 6 (U): Top Clockwise (Top LEFT)',
            '3 of 6 (R): Right Clockwise (Right UP) — that\'s F-U-R clockwise!',
            '4 of 6 (U\'): Top Counter-Clockwise (Top RIGHT)',
            '5 of 6 (R\'): Right Counter-Clockwise (Right DOWN)',
            '6 of 6 (F\'): Front Counter-Clockwise — Furry Yellow Plus COMPLETE!',
          ],
          highlightCubies: ['0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = undoFromBase(
          REAL_YELLOW_PLUS_BASE,
          "F U R U' R' F' F U R U' R' F'",
        )
        return {
          id: 'yp-bar',
          title: 'Horizontal Yellow Bar (—)',
          subtitle: 'Hold Bar flat left-to-right → 2× FUR-URF = Yellow Plus!',
          diagram: 'yellow-bar' as const,
          explanation:
            'Hold the Yellow Bar flat left-to-right across the middle (NEVER up and down!). Do FUR-URF once — it magically becomes a 9 o\'clock Boomerang already in position! Do FUR-URF one more time for the Yellow Plus!',
          kidPhrase: 'Flat Bar (—) → FUR-URF → Boomerang (already at 9 o\'clock!) → FUR-URF → Yellow Plus!',
          algorithmLabel: 'FUR-URF (2×)',
          setupState,
          demoMoves,
          moveNotes: [
            'Round 1 (Bar → Boomerang): F — Front Clockwise',
            'Round 1: U — Top LEFT',
            'Round 1: R — Right UP',
            'Round 1: U\' — Top RIGHT',
            'Round 1: R\' — Right DOWN',
            'Round 1: F\' — Front CCW (look! Now you have the 9 o\'clock Boomerang!)',
            'Round 2 (Boomerang → Plus): F — Front Clockwise',
            'Round 2: U — Top LEFT',
            'Round 2: R — Right UP',
            'Round 2: U\' — Top RIGHT',
            'Round 2: R\' — Right DOWN',
            'Round 2: F\' — Front CCW — Furry Yellow Plus COMPLETE!',
          ],
          highlightCubies: ['0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = undoFromBase(
          REAL_YELLOW_PLUS_BASE,
          "F U R U' R' F' U F U R U' R' F' F U R U' R' F'",
        )
        return {
          id: 'yp-dot',
          title: 'Yellow Dot (Center Only)',
          subtitle: 'FUR-URF → Bar → Boomerang → Yellow Plus!',
          diagram: 'yellow-dot' as const,
          explanation:
            'Only the Yellow center dot is facing up? Run FUR-URF once from any side to grow a Yellow Bar, turn Top so the Bar lies flat left-to-right (—), then run FUR-URF twice more to finish the Yellow Plus!',
          kidPhrase: 'Dot → FUR-URF → Flat Bar → Boomerang → Yellow Plus!',
          algorithmLabel: 'FUR-URF (Dot → Plus)',
          setupState,
          demoMoves,
          highlightCubies: ['0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
        }
      })(),
    ],
  },

  // ==========================================================================
  // STEP 6: THE YELLOW FISH — 4 OCEAN FRIENDS (Sune: R U R' U R U2 R' -> Solid Yellow Top!)
  // ==========================================================================
  {
    id: 6,
    title: 'Step 6: The Yellow Fish',
    shortTitle: 'Yellow Fish',
    accentHex: '#14B8A6',
    goalTitle: 'Match the Ocean Friend (Fish, Turtle, Crab, or Starfish) until Yellow is solid!',
    goalSummary:
      'Keep YELLOW on TOP! Match whichever of the 4 Ocean Friends appears on top — Fish (nose Bottom-Left), Turtle (shell in Back), Crab (claws Back-Left & Front-Right + Yellow facing you), or Starfish (2 Yellows on Left) — then alternate Right & Top: "Clock, Clock, Counter — Clock, Clock, FLIP, Counter!"',
    holdCue: 'Yellow on TOP · Match Fish, Turtle, Crab, or Starfish!',
    magicPhrase: 'Alternate Right, Top, Right, Top... Chant: "Clock, Clock, Counter — Clock, Clock, FLIP, Counter!"',
    explanationGuide: STAGE_EXPLANATIONS[6],
    videoUrl: 'https://youtu.be/-68cyV1f5nQ',
    videoLabel: 'Watch Step 6 Video: The Yellow Fish',
    guidePage: 7,
    cases: [
      (() => {
        const { setupState, demoMoves } = undoFromBase(REAL_YELLOW_TOP_BASE, "R U R' U R U2 R'")
        return {
          id: 'fish-1x',
          title: '🐟 The Yellow Fish! (Point Nose Bottom-Left)',
          subtitle: 'Nose Bottom-Left + "Fish Food" on Front-Right → 1× solves Yellow!',
          diagram: 'fish-ready' as const,
          explanation:
            'Look at the Yellow Fish swimming on top (1 Yellow corner)! Spin Top so the fish\'s nose points BOTTOM-LEFT ("feed the fish!"). Bonus clue: see that Yellow "Fish Food" sticker on front-right? That means 1 round solves the ENTIRE Yellow top! (No Fish Food yet? Do it twice!)',
          kidPhrase: 'Fish mouth Bottom-Left! Clock, Clock, Counter — Clock, Clock, FLIP, Counter!',
          algorithmLabel: 'Yellow Fish (Sune)',
          setupState,
          demoMoves,
          moveNotes: [
            '1. Right CLOCK (Right UP)',
            '2. Top CLOCK (Top LEFT)',
            '3. Right COUNTER (Right DOWN)',
            '4. Top CLOCK (Top LEFT again!)',
            '5. Right CLOCK (Right UP)',
            '6. Top FLIP! (Top TWICE — 180°)',
            '7. Right COUNTER (Right DOWN) — ENTIRE Yellow top is solid Yellow!',
          ],
          highlightCubies: ['-1,1,1', '1,1,1', '1,1,-1', '-1,1,-1'],
        }
      })(),
      (() => {
        const turtleCase = buildOceanFriendCase('turtle')
        return {
          id: 'fish-turtle',
          title: '🐢 The Turtle (2 Side-by-Side Corners)',
          subtitle: 'Put BOTH Yellow corners in the BACK (Turtle head faces you!) → Fish Move!',
          diagram: 'fish-turtle' as const,
          explanation:
            'See 2 Yellow corners right next to each other (looks like a Turtle shell with a little head sticking out)? Spin Top so BOTH Yellow corners sit in the BACK and the Turtle\'s head points straight toward YOU, then run the 7-move Fish chant!',
          kidPhrase: 'Turtle! Put both Yellow corners in the BACK so the head points toward YOU, then Fish move!',
          algorithmLabel: 'Turtle → Yellow Fish',
          setupState: turtleCase.setupState,
          demoMoves: turtleCase.demoMoves,
          moveNotes: turtleCase.moveNotes,
          highlightCubies: ['-1,1,-1', '1,1,-1', '0,1,1', '-1,1,1', '1,1,1'],
        }
      })(),
      (() => {
        const crabCase = buildOceanFriendCase('crab')
        return {
          id: 'fish-crab',
          title: '🦀 The Crab (2 Diagonal Corners)',
          subtitle: 'Claws Back-Left & Front-Right + Yellow facing YOU on front-left → Fish Move!',
          diagram: 'fish-crab' as const,
          explanation:
            'See 2 Yellow corners diagonally across from each other (looks like Crab claws)? Spin Top so the Yellow corners sit at BACK-LEFT and FRONT-RIGHT AND a Yellow sticker faces straight toward YOU on the front-left corner, then run the 7-move Fish chant!',
          kidPhrase: 'Crab! Back-Left & Front-Right corners + Yellow facing YOU on front-left → Fish move!',
          algorithmLabel: 'Crab → Yellow Fish',
          setupState: crabCase.setupState,
          demoMoves: crabCase.demoMoves,
          moveNotes: crabCase.moveNotes,
          highlightCubies: ['-1,1,-1', '1,1,1', '-1,1,1', '1,1,-1'],
        }
      })(),
      (() => {
        const starfishCase = buildOceanFriendCase('starfish')
        return {
          id: 'fish-starfish',
          title: '⭐ The Starfish / Clean Plus (0 Corners)',
          subtitle: 'Put 2 Yellow corner stickers on the LEFT side → jumps straight to winning Fish!',
          diagram: 'fish-starfish' as const,
          explanation:
            'Only see the clean Yellow Plus (+) with 0 Yellow corners on top? That\'s the Starfish! Spin Top until TWO Yellow corner stickers sit together on the LEFT side (not Front!), then run the 7-move Fish chant — it turns straight into a winning Fish with Fish Food!',
          kidPhrase: 'Starfish (Clean Plus)! Put 2 Yellow stickers on the LEFT side, then go fishing!',
          algorithmLabel: 'Starfish → Winning Fish',
          setupState: starfishCase.setupState,
          demoMoves: starfishCase.demoMoves,
          moveNotes: starfishCase.moveNotes,
          highlightCubies: ['-1,1,1', '-1,1,-1', '0,1,1', '1,1,0', '0,1,-1', '-1,1,0'],
        }
      })(),
    ],
  },

  // ==========================================================================
  // STEP 7: MARIO'S PIPE (Aa-Perm: R' F R' B2 R F' R' B2 R2)
  // ==========================================================================
  {
    id: 7,
    title: "Step 7: Mario's Pipe",
    shortTitle: "Mario's Pipe",
    accentHex: '#3B82F6',
    goalTitle: 'Match all 4 top corner pairs ("headlights") around the sides!',
    goalSummary:
      'Your whole Yellow top is solid Yellow! Check the 4 sides for a matching top-left & top-right corner pair. Put that side in the BACK, anchor your LEFT THUMB on top-left of Yellow, and step through Mario\'s Bob-omb Warp Pipe story!',
    holdCue: 'Yellow on TOP · Matching Corners in BACK · Left Thumb on Top-Left!',
    magicPhrase: 'Mario down (R\'), Luigi down (F), Toad down (R\') — Bob-omb BOOM (B2)! Mario up (R), Luigi up (F\') — wait, Toad! Mario back down (R\')! Fix boom (B2), flip pipe (R2)!',
    explanationGuide: STAGE_EXPLANATIONS[7],
    videoUrl: 'https://youtu.be/cmZH9tEBImY',
    videoLabel: "Watch Step 7 Video: Mario's Pipe",
    guidePage: 8,
    cases: [
      (() => {
        const { setupState, demoMoves } = undoFromBase(
          REAL_HEADLIGHTS_BASE,
          "R' F R' B2 R F' R' B2 R2",
        )
        return {
          id: 'thumbs-one',
          title: '1 Side Has Matching Top Corners (Put in BACK!)',
          subtitle: 'Left Thumb on top-left → 1× Mario\'s Pipe matches ALL 4 sides!',
          diagram: 'thumbs-one' as const,
          explanation:
            'One side already has matching top-left & top-right corners ("headlights")! Turn that matching side to the BACK, rest your Left Thumb on the top-left of Yellow, and follow Mario, Luigi & Toad through the 9-move Bob-omb Warp Pipe story!',
          kidPhrase: 'Mario down · Luigi down · Toad down · Bob-omb BOOM! · Mario up · Luigi up · Save Toad! · Fix boom · Flip pipe!',
          algorithmLabel: "Mario's Pipe (Aa-Perm)",
          setupState,
          demoMoves,
          moveNotes: [
            '1 of 9 (R\'): Right DOWN — Mario jumps DOWN the Right pipe!',
            '2 of 9 (F): Front CW (right side drops DOWN) — Luigi jumps DOWN the Front pipe!',
            '3 of 9 (R\'): Right DOWN — Toad jumps DOWN the Right pipe!',
            '4 of 9 (B2): Back FLIP (180°) — KABOOM!! A Bob-omb flips the Back upside down!',
            '5 of 9 (R): Right UP — Mario blasts back UP the Right pipe!',
            '6 of 9 (F\'): Front CCW (right side lifts UP) — Luigi blasts back UP the Front pipe!',
            '7 of 9 (R\'): Right DOWN — Wait, Toad\'s dizzy! Mario jumps back DOWN the Right pipe to rescue him!',
            '8 of 9 (B2): Back FLIP (180°) — Flip the Back right-side up to fix the Bob-omb blast!',
            '9 of 9 (R2): Right FLIP (180°) — Mario & Toad double-flip out to fix the pipe — ALL 4 corner pairs match!',
          ],
          highlightCubies: ['1,1,1', '-1,1,1', '1,1,-1', '-1,1,-1'],
        }
      })(),
      (() => {
        // Real Stage 7 cube with 0 matching corner pairs (diagonal swap -> 2x Mario's Pipe)!
        const diagSetup = applyMoves(
          REAL_HEADLIGHTS_BASE,
          parseMoveSequence("F R U' R' U' R U R' F' R U R' U' R' F R F'"),
        )
        const plan = solveBeginnerMethod(diagSetup)
        const stage7Steps = plan.steps.filter((st) => st.stage === 7)
        const marioStoryBeats = [
          'Mario down Right (R\')',
          'Luigi down Front (F — right side drops down)',
          'Toad down Right (R\')',
          'Bob-omb KABOOM! Flip Back (B2)',
          'Mario up Right (R)',
          'Luigi up Front (F\' — right side lifts up)',
          'Wait, Toad! Mario back down Right (R\')',
          'Fix the boom! Flip Back (B2)',
          'Double-flip out & fix the pipe! (R2)',
        ]
        const demoMoves = stage7Steps.flatMap((st) => st.moves)
        const moveNotes = stage7Steps.flatMap((st, idx) => {
          const algStart = Math.max(0, st.moves.length - 9)
          return st.moves.map((mv, mIdx) => {
            if (mIdx >= algStart) {
              const beat = marioStoryBeats[mIdx - algStart]
              return `Round ${idx + 1}: ${beat}`
            }
            return `Round ${idx + 1} (Setup): ${MOVE_INFO[mv].kidCue}`
          })
        })
        return {
          id: 'thumbs-none',
          title: '0 Sides Have Matching Corners Yet',
          subtitle: 'Run Mario\'s Pipe ONCE → creates a matching pair → put in BACK!',
          diagram: 'thumbs-none' as const,
          explanation:
            'Checked all 4 sides and NONE have matching top corners? No worries! Run Mario\'s Pipe ONCE from anywhere — it instantly creates 1 matching corner pair! Put that new pair in the BACK and run it one last time!',
          kidPhrase: 'No matching pairs? Mario\'s Pipe once → Put new pair in BACK → Run it one last time!',
          algorithmLabel: "Mario's Pipe × 2",
          setupState: diagSetup,
          demoMoves,
          moveNotes,
          highlightCubies: ['1,1,1', '-1,1,1', '1,1,-1', '-1,1,-1'],
        }
      })(),
    ],
  },

  // ==========================================================================
  // STEP 8: OLIVER'S FINAL BATTLE (Ub-Perm: R2 U R U R' U' R' U' R' U R')
  // ==========================================================================
  {
    id: 8,
    title: "Step 8: Oliver's Final Battle",
    shortTitle: "Oliver's Battle",
    accentHex: '#EF4444',
    goalTitle: 'Put Ding Dong Dell (solved side) in BACK and cast Oliver\'s Final Battle to WIN! 🏆',
    goalSummary:
      'GRAND FINALE! Hold Yellow on TOP like Drippy\'s lantern, snap your corners over their matching centers, and put the ONE completely solved side ("Ding Dong Dell") in the BACK! Alternate Right, Top, Right, Top... through Oliver\'s Final Battle — 1 or 2 times and YOUR ENTIRE RUBIK\'S CUBE IS SOLVED!!',
    holdCue: 'Yellow on TOP (Drippy\'s Lantern) · 1 Solved Side in BACK (Ding Dong Dell)!',
    magicPhrase: 'Gateway FLIP (R2)! 3 Golden Glims Clock 1-2-3 (U R U)! Mitey\'s 5-hit COUNTER-attack (R\' U\' R\' U\' R\')! Cast Fireball (U), close Gateway (R\')!',
    explanationGuide: STAGE_EXPLANATIONS[8],
    videoUrl: 'https://youtu.be/dqPZ3xzAa-0',
    videoLabel: "Watch Step 8 Video: Oliver's Final Battle",
    guidePage: 9,
    cases: [
      (() => {
        const { setupState, demoMoves } = undoFromBase(
          createSolvedCube(),
          "R2 U R U R' U' R' U' R' U R'",
        )
        return {
          id: 'finish-1x',
          title: '1 Solved Side in BACK (1× Final Battle = WIN 🏆)',
          subtitle: 'Gateway FLIP → 3 Golden Glims → Mitey\'s 5-Hit Counter → Fireball!',
          diagram: 'finish-one' as const,
          explanation:
            'The Blue side ("Ding Dong Dell") is completely solved in the BACK, and just 3 top edges need to trade places! Open the Gateway (Right FLIP 180°), charge 3 Golden Glims clockwise (U R U), unleash Mitey\'s 5-hit COUNTER-attack (R\' U\' R\' U\' R\'), then blast a giant Fireball (U) & close the Gateway (R\') — VICTORY, SOLVED!!',
          kidPhrase: 'Gateway FLIP! · 3 Golden Glims (1-2-3) · Mitey\'s 5-hit COUNTER-attack (1-2-3-4-5) · Fireball · Close Gate!',
          algorithmLabel: "Oliver's Final Battle (Ub-Perm)",
          setupState,
          demoMoves,
          moveNotes: [
            '1 of 11 (R2): Gateway FLIP! — Oliver casts Gateway (Right TWICE 180°)!',
            '2 of 11 (U): Golden Glim #1 (Clock) — Top LEFT!',
            '3 of 11 (R): Golden Glim #2 (Clock) — Right UP (wand raised high)!',
            '4 of 11 (U): Golden Glim #3 (Clock) — Top LEFT (fully charged)!',
            '5 of 11 (R\'): Mitey\'s Counter #1 — Right DOWN!',
            '6 of 11 (U\'): Mitey\'s Counter #2 — Top RIGHT!',
            '7 of 11 (R\'): Mitey\'s Counter #3 — Right DOWN!',
            '8 of 11 (U\'): Mitey\'s Counter #4 — Top RIGHT!',
            '9 of 11 (R\'): Mitey\'s Counter #5 — Right DOWN (final slam)!',
            '10 of 11 (U): Cast Fireball! (Clock) — Top LEFT (giant Fireball blast)!',
            '11 of 11 (R\'): Close the Gateway! (Counter) — Right DOWN — CUBE 100% SOLVED!! 🏆🎉',
          ],
          highlightCubies: ['0,1,1', '1,1,0', '-1,1,0'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = undoFromBase(
          createSolvedCube(),
          "R2 U R U R' U' R' U' R' U R' R2 U R U R' U' R' U' R' U R'",
        )
        const oliverBeats = [
          'Gateway FLIP! (R2 — Right TWICE 180°)',
          'Golden Glim #1 (U — Top LEFT)',
          'Golden Glim #2 (R — Right UP)',
          'Golden Glim #3 (U — Top LEFT)',
          'Mitey\'s Counter #1 (R\' — Right DOWN)',
          'Mitey\'s Counter #2 (U\' — Top RIGHT)',
          'Mitey\'s Counter #3 (R\' — Right DOWN)',
          'Mitey\'s Counter #4 (U\' — Top RIGHT)',
          'Mitey\'s Counter #5 (R\' — Right DOWN)',
          'Cast Fireball! (U — Top LEFT)',
          'Close the Gateway! (R\' — Right DOWN)',
        ]
        const moveNotes = demoMoves.map((_, i) => {
          const round = i < 11 ? 1 : 2
          const beat = oliverBeats[i % 11]
          return `Phase ${round}: ${beat}${i === 21 ? ' — CUBE SOLVED!! 🏆' : ''}`
        })
        return {
          id: 'finish-2x',
          title: '1 Solved Side in BACK (Boss Phase 2 — Run 2×!)',
          subtitle: 'Didn\'t solve on Try #1? Keep Ding Dong Dell in BACK & cast once more!',
          diagram: 'finish-one' as const,
          explanation:
            'Half the time the 3 edges want to spin the other direction — so Round 1 moves them 1 step closer (Boss Phase 2!). Keep Ding Dong Dell (your solved side) in the BACK and cast Oliver\'s Final Battle a SECOND time to solve the whole cube!',
          kidPhrase: 'Boss Phase 2! Keep Ding Dong Dell in BACK and cast Oliver\'s Final Battle a 2nd time!',
          algorithmLabel: "Oliver's Final Battle × 2",
          setupState,
          demoMoves,
          moveNotes,
          highlightCubies: ['0,1,1', '1,1,0', '-1,1,0'],
        }
      })(),
      (() => {
        const zeroSolved = buildZeroSolvedSidesFinishHim()
        const oliverBeats = [
          'Gateway FLIP! (R2)',
          'Golden Glim #1 (U)',
          'Golden Glim #2 (R)',
          'Golden Glim #3 (U)',
          'Mitey\'s Counter #1 (R\')',
          'Mitey\'s Counter #2 (U\')',
          'Mitey\'s Counter #3 (R\')',
          'Mitey\'s Counter #4 (U\')',
          'Mitey\'s Counter #5 (R\')',
          'Cast Fireball! (U)',
          'Close the Gateway! (R\')',
        ]
        const plan = solveBeginnerMethod(zeroSolved.setupState)
        const stage8Steps = plan.steps.filter((st) => st.stage === 8)
        const moveNotes = stage8Steps.flatMap((st, idx) => {
          const algStart = Math.max(0, st.moves.length - 11)
          return st.moves.map((mv, mIdx) => {
            if (mIdx >= algStart) {
              return `Round ${idx + 1}: ${oliverBeats[mIdx - algStart]}`
            }
            return `Round ${idx + 1} (Setup): ${MOVE_INFO[mv].kidCue}`
          })
        })
        return {
          id: 'finish-none',
          title: '0 Solved Sides Yet (All 4 Edges Mixed!)',
          subtitle: 'Cast Oliver\'s spell ONCE → creates Ding Dong Dell → put in BACK → WIN!',
          diagram: 'finish-none' as const,
          explanation:
            'All 4 sides have a mismatched middle edge on top? No Ding Dong Dell behind you yet! Cast Oliver\'s Final Battle ONCE from anywhere — it is guaranteed to build 1 completely solved side! Put that solved side in the BACK and cast it again to win!',
          kidPhrase: 'No solved side yet? Cast once → Put Ding Dong Dell in BACK → Final Battle to WIN!',
          algorithmLabel: "Build Solved Side → Oliver's Battle",
          setupState: zeroSolved.setupState,
          demoMoves: zeroSolved.demoMoves,
          moveNotes,
          highlightCubies: ['0,1,1', '1,1,0', '0,1,-1', '-1,1,0'],
        }
      })(),
    ],
  },
]

export function getStageLesson(stageId: BeginnerStageId): StageLesson {
  const found = CURRICULUM_STAGES.find((s) => s.id === stageId)
  if (!found) {
    throw new Error(`Unknown stage ID: ${stageId}`)
  }
  return found
}

export function getStageGuidePdfUrl(stageId: BeginnerStageId): string {
  const lesson = getStageLesson(stageId)
  return `${GUIDE_PDF_URL}#page=${lesson.guidePage}`
}

export function getStageVideoUrl(stageId: BeginnerStageId): string {
  return `./videos/step-${stageId}.mp4`
}
