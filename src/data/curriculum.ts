import {
  generatePracticeCubeForStage,
  solveBeginnerMethod,
} from '../cube/beginnerSolver'
import {
  applyMove,
  applyMoves,
  createSolvedCube,
  invertMoves,
  MOVE_INFO,
  parseMoveSequence,
} from '../cube/cubeModel'
import { COLOR_INFO, type BeginnerStageId, type CubeState, type Move } from '../cube/types'

export type MiniDiagramKind =
  | 'daisy-full'
  | 'daisy-middle'
  | 'daisy-bottom'
  | 'daisy-flipped'
  | 'cross-full'
  | 'cross-match'
  | 'cross-ready'
  | 'corner-right'
  | 'corner-left'
  | 'corner-top'
  | 'corner-stuck'
  | 'middle-right'
  | 'middle-left'
  | 'middle-stuck'
  | 'yellow-dot'
  | 'yellow-l'
  | 'yellow-bar'
  | 'edges-adjacent'
  | 'edges-opposite'
  | 'corners-none'
  | 'corners-one'
  | 'corners-twist'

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
  showPeekBottom?: boolean
  cases: TutorialCaseCard[]
}

// ============================================================================
// Genuine, Stage-Accurate Base Cubes (NEVER prematurely solved!)
// ============================================================================

/**
 * Real Daisy cube: 4 White petals around Yellow center on U, 0 White Cross edges on D,
 * and ALL corners, middle edges & yellow pieces genuinely scrambled.
 */
const REAL_DAISY_BASE: CubeState = generatePracticeCubeForStage(2, 4201)

/**
 * Real Stage-4 cube: White bottom layer (Cross + 4 White corners) 100% solved,
 * Middle Layer Edges & Yellow Top genuinely scrambled.
 */
const REAL_WHITE_LAYER_BASE: CubeState = generatePracticeCubeForStage(4, 3001)

/**
 * Real Stage-5 cube: Bottom 2 Layers (White layer + Middle edges) 100% solved,
 * Yellow Top genuinely scrambled.
 */
const REAL_F2L_BASE: CubeState = generatePracticeCubeForStage(5, 4001)

/**
 * Real Stage-6 cube: Bottom 2 Layers + Yellow Cross 100% solved,
 * Yellow Edges & Yellow Corners genuinely unsolved.
 */
const REAL_YELLOW_CROSS_BASE: CubeState = generatePracticeCubeForStage(6, 5001)

/**
 * Real Stage-7 cube: Bottom 2 Layers + Yellow Cross + all 4 Yellow Edges 100% solved,
 * Yellow Corners genuinely unsolved.
 */
const REAL_YELLOW_EDGES_BASE: CubeState = generatePracticeCubeForStage(7, 6001)

/**
 * Stage 7b base: All 4 Yellow corners in their right spots, 2 corners twisted (NOT yet solved).
 */
const STAGE_7B_FINALE_MOVES: Move[] = parseMoveSequence(
  "z2 R U R' U' R U R' U' D R U R' U' R U R' U' R U R' U' R U R' U' D'",
)
const REAL_TWISTED_CORNERS_BASE: CubeState = applyMoves(
  applyMove(createSolvedCube(), 'z2'),
  invertMoves(STAGE_7B_FINALE_MOVES),
)

function undoFromBase(
  base: CubeState,
  movesStr: string,
): { setupState: CubeState; demoMoves: Move[] } {
  const demoMoves = parseMoveSequence(movesStr)
  const setupState = applyMoves(base, invertMoves(demoMoves))
  return { setupState, demoMoves }
}

/**
 * Build a full multi-step Stage 2 (Daisy -> White Cross) walkthrough from REAL_DAISY_BASE
 * with rich per-move kid notes and dynamic active-petal highlights!
 */
function buildFullWhiteCrossWalkthrough(): {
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
    for (const mv of st.moves) {
      demoMoves.push(mv)
      const after = applyMove(cur, mv)
      const frontColorName = COLOR_INFO[after[22]].name

      if (mv === 'y' || mv === "y'" || mv === 'y2') {
        moveNotes.push(
          `Petal ${petalNum} of 4: Turn the whole cube so the ${frontColorName} center faces you.`,
        )
        moveHighlights.push(['0,0,1', '0,1,0'])
      } else if (mv === 'U' || mv === "U'" || mv === 'U2') {
        const curFrontName = COLOR_INFO[cur[22]].name
        moveNotes.push(
          `Petal ${petalNum} of 4: Spin the Top layer until the White-${curFrontName} petal lines up right above the ${curFrontName} center!`,
        )
        moveHighlights.push(['0,1,1', '0,0,1'])
      } else if (mv === 'F2') {
        const curFrontName = COLOR_INFO[cur[22]].name
        moveNotes.push(
          `Petal ${petalNum} of 4: ${curFrontName} matches ${curFrontName}! Turn Front TWICE (180°) to drop that White petal down to the White Cross!`,
        )
        moveHighlights.push(['0,1,1', '0,-1,1'])
      } else {
        moveNotes.push(`Petal ${petalNum} of 4: ${MOVE_INFO[mv].kidCue}`)
        moveHighlights.push(['0,1,1'])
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

/**
 * Build a real Stage 1 Full Daisy walkthrough from a real scrambled cube.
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

  stage1Steps.forEach((st, idx) => {
    for (const mv of st.moves) {
      demoMoves.push(mv)
      moveNotes.push(`Petal step ${idx + 1}: ${st.title} — ${MOVE_INFO[mv].kidCue}!`)
      moveHighlights.push(st.highlightCubies ?? ['0,1,0'])
    }
  })

  return { setupState: startCube, demoMoves, moveNotes, moveHighlights }
}

/**
 * Build a clean 4-petal Daisy where the front petal ALREADY matches the front center
 * (so just 1x F2 drops it straight into the White Cross).
 */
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

/**
 * Build a 4-petal Daisy where the matching front petal is 1 U-turn away (U or U' then F2).
 */
function buildOnePetalMatchAndFlip(): {
  setupState: CubeState
  demoMoves: Move[]
  moveNotes: string[]
} {
  const { setupState: matched } = buildAlreadyMatchedDaisy()
  const frontName = COLOR_INFO[matched[22]].name
  // Turn U once so the matching petal sits on the Left (UL) -> U' brings it back to UF, then F2 drops it!
  const setupState = applyMove(matched, 'U')
  return {
    setupState,
    demoMoves: ["U'", 'F2'],
    moveNotes: [
      `Spin the Top layer RIGHT so the White-${frontName} petal lines up above the ${frontName} center!`,
      `Now ${frontName} matches ${frontName} — turn Front TWICE (180°) to drop the White petal down to the bottom White Cross!`,
    ],
  }
}

export const CURRICULUM_STAGES: readonly StageLesson[] = [
  {
    id: 1,
    title: 'Step 1: The Daisy',
    shortTitle: 'The Daisy',
    accentHex: '#EAB308',
    goalTitle: 'Put 4 White petals around the Yellow center!',
    goalSummary:
      'Hold the Yellow center on TOP. Find the 4 edge pieces with White stickers and move them up around the Yellow center so the top looks like a bright Daisy flower. Ignore all corners for now!',
    holdCue: 'Yellow center on TOP · White center on BOTTOM',
    magicPhrase: 'Always check that an open spot is on top before lifting a petal so you don\'t bump off one you already placed!',
    showPeekBottom: true,
    cases: [
      (() => {
        const { setupState, demoMoves } = undoFromBase(REAL_DAISY_BASE, 'R')
        return {
          id: 'daisy-mid',
          title: 'White edge in the Middle layer',
          subtitle: '1 quick lift straight up to the Daisy!',
          diagram: 'daisy-middle' as const,
          explanation:
            'Spot a White edge sticker sitting on the right side of the Front face. Check that the top-right spot is empty, then lift the Right side UP!',
          kidPhrase: 'Elevator up! Right Side UP puts the 4th White petal right onto the Daisy.',
          setupState,
          demoMoves,
          moveNotes: ['Lift the Right side UP — watch the White petal ride straight onto the Yellow top!'],
          highlightCubies: ['1,0,1', '1,1,0'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = undoFromBase(REAL_DAISY_BASE, 'F2')
        return {
          id: 'daisy-bot',
          title: 'White edge hiding on the Bottom',
          subtitle: 'Double-spin (180°) straight up to the Daisy!',
          diagram: 'daisy-bottom' as const,
          explanation:
            'Found a White edge pointing down on the bottom? Tap "Peek Bottom" to spot it, line up an open spot at the front of the Yellow top, then turn the Front face TWICE (180°)!',
          kidPhrase: 'Double spin (180°) launches a bottom White petal straight to the top!',
          setupState,
          demoMoves,
          moveNotes: ['Turn Front TWICE (180°) to swing that bottom White edge right onto the Daisy!'],
          highlightCubies: ['0,-1,1', '0,1,1'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = undoFromBase(REAL_DAISY_BASE, 'F U R')
        return {
          id: 'daisy-flip',
          title: 'White edge on Top, but flipped sideways',
          subtitle: 'Move to middle → make room → lift UP!',
          diagram: 'daisy-flipped' as const,
          explanation:
            'If a White edge is already on the top layer with White facing YOU instead of UP: turn the Front face once to drop it into the middle layer, turn Top to put an empty slot on the right, then lift Right UP!',
          kidPhrase: 'Front once → Make room on top → Right UP!',
          setupState,
          demoMoves,
          moveNotes: [
            'Turn Front clockwise once so the flipped White sticker moves into the middle layer.',
            'Turn Top LEFT to slide an empty spot over to the right side so we don\'t bump any petals!',
            'Now lift Right Side UP — the White petal clicks cleanly onto the Daisy!',
          ],
          highlightCubies: ['0,1,1', '1,0,1', '1,1,0'],
        }
      })(),
      (() => {
        const full = buildFullDaisyWalkthrough()
        return {
          id: 'daisy-full',
          title: 'Watch Full Daisy (Build All 4 Petals!)',
          subtitle: 'Step-by-step from a scrambled cube to a full 4-petal Daisy',
          diagram: 'daisy-full' as const,
          explanation:
            'Watch how all 4 White petals get lifted up around the Yellow center from a freshly scrambled cube! Notice that corners don\'t matter at all in Step 1.',
          kidPhrase: '4 White petals around the Yellow center = Daisy complete! Ready for Step 2!',
          setupState: full.setupState,
          demoMoves: full.demoMoves,
          moveNotes: full.moveNotes,
          moveHighlights: full.moveHighlights,
          highlightCubies: ['0,1,0', '0,1,1', '1,1,0', '0,1,-1', '-1,1,0'],
        }
      })(),
    ],
  },
  {
    id: 2,
    title: 'Step 2: White Cross',
    shortTitle: 'White Cross',
    accentHex: '#0EA5E9',
    goalTitle: 'Start from your Daisy — match each petal\'s side color and flip it down!',
    goalSummary:
      'Keep Yellow on TOP! Start with your 4-petal Daisy from Step 1. For each White petal, spin ONLY the Top layer until its side color matches the center sticker below it, then turn that Front face TWICE (180°) to send the petal down to the White bottom!',
    holdCue: 'Start with 4-Petal Daisy on TOP → White Cross builds on BOTTOM!',
    magicPhrase: 'Match the side color to its center FIRST, then flip Front TWICE (180°)! Do all 4 petals!',
    showPeekBottom: true,
    cases: [
      (() => {
        const full = buildFullWhiteCrossWalkthrough()
        return {
          id: 'cross-full-4',
          title: 'Full White Cross: All 4 Petals (From Daisy!)',
          subtitle: 'Starts from your 4-petal Daisy and flips all 4 petals down',
          diagram: 'cross-full' as const,
          explanation:
            'Look at the 4-petal Daisy on top! Step through all 4 petals one by one: match each petal\'s side color to its center, flip Front TWICE (180°), then turn the cube to the next side. Tap "Peek Bottom" when done to see your finished White Cross!',
          kidPhrase: 'Match side color → Flip Front TWICE (180°) → Turn to next side! Repeat for all 4 petals!',
          setupState: full.setupState,
          demoMoves: full.demoMoves,
          moveNotes: full.moveNotes,
          moveHighlights: full.moveHighlights,
          highlightCubies: ['0,1,1', '0,-1,1', '0,0,1'],
        }
      })(),
      (() => {
        const one = buildOnePetalMatchAndFlip()
        return {
          id: 'cross-match-flip',
          title: 'Just 1 Petal: Spin Top to Match, Then Flip Down',
          subtitle: 'Quick 2-move replay for a single Daisy petal',
          diagram: 'cross-match' as const,
          explanation:
            'Starting from your 4-petal Daisy, spin the Top layer until the petal\'s side color matches the Front center sticker. Then turn the Front face TWICE (180°) to drop it onto the White bottom!',
          kidPhrase: 'Top turn to match colors → Front TWICE to lock it into the White Cross!',
          setupState: one.setupState,
          demoMoves: one.demoMoves,
          moveNotes: one.moveNotes,
          highlightCubies: ['-1,1,0', '0,1,1', '0,-1,1'],
        }
      })(),
      (() => {
        const ready = buildAlreadyMatchedDaisy()
        const frontName = COLOR_INFO[ready.setupState[22]].name
        return {
          id: 'cross-already-matched',
          title: 'Lucky Petal! Side Color Already Matches',
          subtitle: 'Skip the Top turn and flip Front TWICE right away',
          diagram: 'cross-ready' as const,
          explanation: `Look! The ${frontName} sticker under this White petal ALREADY matches the ${frontName} center right below it. You don't even need to turn Top — just turn Front TWICE (180°)!`,
          kidPhrase: 'Colors already match? Just flip Front TWICE (180°)!',
          setupState: ready.setupState,
          demoMoves: ready.demoMoves,
          moveNotes: [`${frontName} already matches ${frontName} — turn Front TWICE (180°) down to the White Cross!`],
          highlightCubies: ['0,1,1', '0,-1,1'],
        }
      })(),
    ],
  },
  {
    id: 3,
    title: 'Step 3: White Corners',
    shortTitle: 'White Corners',
    accentHex: '#22C55E',
    goalTitle: 'Finish the whole White bottom layer using the Triggers!',
    goalSummary:
      'Your White Cross is safely on the bottom! Find a corner in the Top layer with a White sticker. Spin Top until it sits directly above its two matching side centers, then use the Right Trigger (or Left Trigger) until it clicks neatly into the bottom!',
    holdCue: 'Yellow on TOP · White Cross on BOTTOM',
    magicPhrase: 'Right Trigger: Right UP, Top LEFT, Right DOWN, Top RIGHT!',
    showPeekBottom: true,
    cases: [
      (() => {
        const { setupState, demoMoves } = undoFromBase(REAL_WHITE_LAYER_BASE, "R U R' U'")
        return {
          id: 'corner-right',
          title: 'White sticker faces RIGHT',
          subtitle: 'Just 1× Right Trigger drops it straight in!',
          diagram: 'corner-right' as const,
          explanation:
            'This White corner is lined up on the front-right above its two matching side centers, and its White sticker faces RIGHT. Do ONE Right Trigger and watch it snap cleanly into the bottom White layer!',
          kidPhrase: 'White on Right? 1 Right Trigger: Up, Left, Down, Right!',
          algorithmLabel: 'Right Trigger',
          setupState,
          demoMoves,
          moveNotes: [
            '1 of 4: Right Side UP — opens the bottom corner slot.',
            '2 of 4: Top to the LEFT — slides the White corner into the right column.',
            '3 of 4: Right Side DOWN — drops the White corner neatly into the bottom!',
            '4 of 4: Top to the RIGHT — finishes the 4-move Right Trigger!',
          ],
          highlightCubies: ['1,1,1', '1,-1,1'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = undoFromBase(REAL_WHITE_LAYER_BASE, "L' U' L U")
        return {
          id: 'corner-left',
          title: 'White sticker faces LEFT',
          subtitle: 'Just 1× Left Trigger drops it straight in!',
          diagram: 'corner-left' as const,
          explanation:
            'This White corner sits on the front-left above its matching side centers, and its White sticker faces LEFT. Do ONE Left Trigger!',
          kidPhrase: 'White on Left? 1 Left Trigger: Left Up, Top Right, Left Down, Top Left!',
          algorithmLabel: 'Left Trigger',
          setupState,
          demoMoves,
          moveNotes: [
            '1 of 4: Left Side UP — opens the front-left slot.',
            '2 of 4: Top to the RIGHT — brings the White corner in.',
            '3 of 4: Left Side DOWN — clicks the White corner onto the bottom!',
            '4 of 4: Top to the LEFT — finishes the 4-move Left Trigger!',
          ],
          highlightCubies: ['-1,1,1', '-1,-1,1'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = undoFromBase(
          REAL_WHITE_LAYER_BASE,
          "R U R' U' R U R' U' R U R' U'",
        )
        return {
          id: 'corner-top',
          title: 'White sticker points UP on top',
          subtitle: 'Do the Right Trigger 3 times in a row!',
          diagram: 'corner-top' as const,
          explanation:
            'White is pointing straight up at the ceiling! Keep that corner at front-right above its home slot and do the Right Trigger 3 times in a row — it flips the White sticker right onto the bottom!',
          kidPhrase: 'White pointing UP? Count 1... 2... 3 Right Triggers!',
          algorithmLabel: 'Right Trigger × 3',
          setupState,
          demoMoves,
          moveNotes: [
            'Trigger #1: Right UP',
            'Trigger #1: Top LEFT',
            'Trigger #1: Right DOWN',
            'Trigger #1: Top RIGHT (1 done, 2 to go!)',
            'Trigger #2: Right UP',
            'Trigger #2: Top LEFT',
            'Trigger #2: Right DOWN',
            'Trigger #2: Top RIGHT (now White faces Right — 1 more!)',
            'Trigger #3: Right UP',
            'Trigger #3: Top LEFT',
            'Trigger #3: Right DOWN — corner clicks in!',
            'Trigger #3: Top RIGHT — White layer complete!',
          ],
          highlightCubies: ['1,1,1', '1,-1,1'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = undoFromBase(
          REAL_WHITE_LAYER_BASE,
          "R U R' U' R U R' U'",
        )
        return {
          id: 'corner-stuck',
          title: 'White corner stuck or twisted in the Bottom',
          subtitle: 'Pop it up with Right Trigger, then drop it back in!',
          diagram: 'corner-stuck' as const,
          explanation:
            'Sometimes a White corner is already on the bottom but twisted the wrong way or in the wrong corner. Hold it at front-right and do Right Trigger to pop it up to the top layer, then Right Trigger again to seat it cleanly!',
          kidPhrase: 'Stuck in the bottom? Right Trigger pops it right out!',
          algorithmLabel: 'Right Trigger × 2',
          setupState,
          demoMoves,
          moveNotes: [
            'Pop it out (#1): Right UP',
            'Pop it out (#1): Top LEFT',
            'Pop it out (#1): Right DOWN',
            'Pop it out (#1): Top RIGHT — now it\'s up on top facing Right!',
            'Drop it home (#2): Right UP',
            'Drop it home (#2): Top LEFT',
            'Drop it home (#2): Right DOWN — locked into the bottom!',
            'Drop it home (#2): Top RIGHT — all done!',
          ],
          highlightCubies: ['1,-1,1', '1,1,1'],
        }
      })(),
    ],
  },
  {
    id: 4,
    title: 'Step 4: Middle Layer Edges',
    shortTitle: 'Middle Edges',
    accentHex: '#F97316',
    goalTitle: 'Fill in the 4 side edges of the middle layer!',
    goalSummary:
      'Your entire White bottom layer is finished! Find a Top-layer edge with NO Yellow on it. Match its front sticker to its center to make a big upside-down T. Look at its top color to see whether it needs to slide RIGHT or LEFT!',
    holdCue: 'Yellow on TOP · Solved White layer on BOTTOM',
    magicPhrase: 'Push Top AWAY → Trigger on that side → Turn cube → Opposite Trigger!',
    cases: [
      (() => {
        const { setupState, demoMoves } = undoFromBase(
          REAL_F2L_BASE,
          "U R U R' U' y L' U' L U",
        )
        return {
          id: 'mid-right',
          title: 'Edge needs to go RIGHT',
          subtitle: 'Top LEFT → Right Trigger → Turn cube → Left Trigger',
          diagram: 'middle-right' as const,
          explanation:
            'This non-Yellow edge matches the Front center, and its top color matches the RIGHT center! Push Top AWAY (Left), do Right Trigger, turn the cube LEFT so the right face comes to front, then do Left Trigger!',
          kidPhrase: 'Going RIGHT? Away Left, Right Trigger, turn cube LEFT, Left Trigger!',
          algorithmLabel: 'Middle Edge Right',
          setupState,
          demoMoves,
          moveNotes: [
            'Step 1: Push Top AWAY from the right (Top LEFT)!',
            'Right Trigger (1/4): Right Side UP',
            'Right Trigger (2/4): Top LEFT',
            'Right Trigger (3/4): Right Side DOWN',
            'Right Trigger (4/4): Top RIGHT',
            'Turn the whole cube LEFT so the White corner faces front-left!',
            'Left Trigger (1/4): Left Side UP',
            'Left Trigger (2/4): Top RIGHT',
            'Left Trigger (3/4): Left Side DOWN — edge + corner click in together!',
            'Left Trigger (4/4): Top LEFT — middle edge solved!',
          ],
          highlightCubies: ['0,1,1', '1,0,1'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = undoFromBase(
          REAL_F2L_BASE,
          "U' L' U' L U y' R U R' U'",
        )
        return {
          id: 'mid-left',
          title: 'Edge needs to go LEFT',
          subtitle: 'Top RIGHT → Left Trigger → Turn cube → Right Trigger',
          diagram: 'middle-left' as const,
          explanation:
            'This non-Yellow edge matches the Front center, and its top color matches the LEFT center! Push Top AWAY (Right), do Left Trigger, turn the cube RIGHT so the left face comes to front, then do Right Trigger!',
          kidPhrase: 'Going LEFT? Away Right, Left Trigger, turn cube RIGHT, Right Trigger!',
          algorithmLabel: 'Middle Edge Left',
          setupState,
          demoMoves,
          moveNotes: [
            'Step 1: Push Top AWAY from the left (Top RIGHT)!',
            'Left Trigger (1/4): Left Side UP',
            'Left Trigger (2/4): Top RIGHT',
            'Left Trigger (3/4): Left Side DOWN',
            'Left Trigger (4/4): Top LEFT',
            'Turn the whole cube RIGHT so the White corner faces front-right!',
            'Right Trigger (1/4): Right Side UP',
            'Right Trigger (2/4): Top LEFT',
            'Right Trigger (3/4): Right Side DOWN — edge + corner click in together!',
            'Right Trigger (4/4): Top RIGHT — middle edge solved!',
          ],
          highlightCubies: ['0,1,1', '-1,0,1'],
        }
      })(),
      (() => {
        // Real F2L cube with FR edge popped & re-inserted cleanly from flipped position
        const { setupState, demoMoves } = undoFromBase(
          REAL_F2L_BASE,
          "U R U R' U' y L' U' L U U y' U R U R' U' y L' U' L U",
        )
        return {
          id: 'mid-stuck',
          title: 'Edge is stuck or flipped in the Middle',
          subtitle: 'Pop it up to the Top, then slide it right back in!',
          diagram: 'middle-stuck' as const,
          explanation:
            'If a middle edge is in the wrong slot or flipped backward (no non-Yellow edges left on top), hold it on the front-right and run the Right Edge move once to pop it out onto the top layer — then slide it back in the right way!',
          kidPhrase: 'Stuck in the middle? Use the exact same move to pop it out first!',
          algorithmLabel: 'Pop & Re-Insert',
          setupState,
          demoMoves,
          highlightCubies: ['1,0,1'],
        }
      })(),
    ],
  },
  {
    id: 5,
    title: 'Step 5: Yellow Cross',
    shortTitle: 'Yellow Cross',
    accentHex: '#F59E0B',
    goalTitle: 'Make a Yellow Cross (+) on top!',
    goalSummary:
      'Your bottom 2 layers are completely solved! Look ONLY at the 4 edge stickers around the Yellow center (ignore all Yellow corners!). You will always see a Dot, an L-Shape, or a Bar. Use ONE magic move: Front Clockwise + Right Trigger + Front Counter-Clockwise!',
    holdCue: 'Yellow on TOP · Ignore Yellow corners for now!',
    magicPhrase: 'Dot → L-Shape (9 o\'clock) → Horizontal Bar (—) → Yellow Cross (+)!',
    cases: [
      (() => {
        const { setupState, demoMoves } = undoFromBase(REAL_YELLOW_CROSS_BASE, "F R U R' U' F'")
        return {
          id: 'yc-bar',
          title: 'Yellow Bar (Horizontal Line —)',
          subtitle: 'Hold it flat left-to-right → 1 magic move = Cross!',
          diagram: 'yellow-bar' as const,
          explanation:
            'Hold the Yellow Bar flat left-to-right across the middle (like a minus sign —, NEVER up and down!). Do Front Clockwise, Right Trigger, Front Counter-Clockwise!',
          kidPhrase: 'Flat bar across? Front CW + Right Trigger + Front CCW = Yellow Cross!',
          algorithmLabel: "F + Right Trigger + F'",
          setupState,
          demoMoves,
          moveNotes: [
            'Turn Front face Clockwise (F).',
            'Right Trigger (1/4): Right Side UP',
            'Right Trigger (2/4): Top LEFT',
            'Right Trigger (3/4): Right Side DOWN',
            'Right Trigger (4/4): Top RIGHT',
            'Turn Front face Counter-Clockwise (F\') — Yellow Cross DONE!',
          ],
          highlightCubies: ['0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = undoFromBase(
          REAL_YELLOW_CROSS_BASE,
          "F R U R' U' F' F R U R' U' F'",
        )
        return {
          id: 'yc-lshape',
          title: 'Yellow L-Shape (9 o\'clock)',
          subtitle: 'Point the L to Back & Left → 2 magic moves = Cross!',
          diagram: 'yellow-l' as const,
          explanation:
            'Turn the Top layer so the two Yellow edges sit in the BACK and LEFT (like 9 o\'clock on a clock!). Do the magic move once to make a Horizontal Bar, then once more to finish the Yellow Cross!',
          kidPhrase: '9 o\'clock L-Shape → Magic Move → Horizontal Bar → Magic Move → Yellow Cross!',
          algorithmLabel: "(F + Right Trigger + F') × 2",
          setupState,
          demoMoves,
          moveNotes: [
            'Round 1 (L-Shape → Bar): Front Clockwise',
            'Round 1: Right Side UP',
            'Round 1: Top LEFT',
            'Round 1: Right Side DOWN',
            'Round 1: Top RIGHT',
            'Round 1: Front Counter-Clockwise — look, now you have the Horizontal Bar!',
            'Round 2 (Bar → Cross): Front Clockwise',
            'Round 2: Right Side UP',
            'Round 2: Top LEFT',
            'Round 2: Right Side DOWN',
            'Round 2: Top RIGHT',
            'Round 2: Front Counter-Clockwise — Yellow Cross COMPLETE!',
          ],
          highlightCubies: ['0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = undoFromBase(
          REAL_YELLOW_CROSS_BASE,
          "F R U R' U' F' U2 F R U R' U' F' F R U R' U' F'",
        )
        return {
          id: 'yc-dot',
          title: 'Yellow Dot (center only)',
          subtitle: 'Magic move → Turn L to 9 o\'clock → Bar → Cross!',
          diagram: 'yellow-dot' as const,
          explanation:
            'Only the Yellow center dot is facing up? Do the magic move from any side — it immediately creates an L-Shape! Spin Top so the L-Shape sits at 9 o\'clock (Back & Left), then do the magic move twice more!',
          kidPhrase: 'Dot → Magic Move → L-Shape (9 o\'clock) → Bar → Cross!',
          algorithmLabel: "F + Right Trigger + F'",
          setupState,
          demoMoves,
          highlightCubies: ['0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
        }
      })(),
    ],
  },
  {
    id: 6,
    title: 'Step 6: Yellow Edges',
    shortTitle: 'Yellow Edges',
    accentHex: '#3B82F6',
    goalTitle: 'Match all 4 Yellow Cross side colors to their centers!',
    goalSummary:
      'You have the Yellow Cross! Spin the Top layer until at least TWO Yellow Cross edges match their side centers. Either two neighbors match (put them in BACK and RIGHT!), or two opposite sides match.',
    holdCue: 'Put the 2 matching sides in the BACK and on the RIGHT!',
    magicPhrase: 'Sune Rhythm: Up, Left, Down, Left, Up, Left-Left, Down — then Top Left!',
    cases: [
      (() => {
        const { setupState, demoMoves } = undoFromBase(
          REAL_YELLOW_EDGES_BASE,
          "R U R' U R U2 R' U",
        )
        return {
          id: 'ye-adj',
          title: '2 Neighboring edges match',
          subtitle: 'Put matching sides in BACK & RIGHT → Sune + Top Left!',
          diagram: 'edges-adjacent' as const,
          explanation:
            'Back and Right edges already match their side centers, while Front and Left are swapped! Keep the 2 matching edges in BACK and RIGHT, then do Sune + one last Top Left turn!',
          kidPhrase: 'Good neighbors in BACK & RIGHT! Sune + Top Left aligns all 4 Yellow edges!',
          algorithmLabel: 'Sune + U',
          setupState,
          demoMoves,
          moveNotes: [
            'Sune 1: Right Side UP',
            'Sune 2: Top LEFT',
            'Sune 3: Right Side DOWN',
            'Sune 4: Top LEFT again!',
            'Sune 5: Right Side UP',
            'Sune 6: Top TWICE (Left-Left!)',
            'Sune 7: Right Side DOWN',
            'Finish: Top LEFT — all 4 Yellow Cross edges now match their centers!',
          ],
          highlightCubies: ['0,1,1', '-1,1,0', '0,1,-1', '1,1,0'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = undoFromBase(
          REAL_YELLOW_EDGES_BASE,
          "R U R' U R U2 R' y' R U R' U R U2 R' U",
        )
        return {
          id: 'ye-opp',
          title: '2 Opposite edges match (across from each other)',
          subtitle: 'Do Sune once to get 2 neighbors, then finish!',
          diagram: 'edges-opposite' as const,
          explanation:
            'When the two matching edges are across from each other (Front & Back match), do Sune ONCE from here — then turn the cube so the 2 new matching neighbors sit in Back & Right, and do Sune + Top Left!',
          kidPhrase: 'Opposite matches? Sune once turns it into the Neighbor case!',
          algorithmLabel: 'Sune → Sune + U',
          setupState,
          demoMoves,
          highlightCubies: ['0,1,1', '-1,1,0', '0,1,-1', '1,1,0'],
        }
      })(),
    ],
  },
  {
    id: 7,
    title: 'Step 7: Yellow Corners',
    shortTitle: 'Yellow Corners',
    accentHex: '#EF4444',
    goalTitle: 'Put the last 4 corners in their spots, then flip & twist them home!',
    goalSummary:
      'Almost there! Part A: Check which top corners have the right 3 colors for their corner spot (even if twisted!). Hold 1 good corner at Front-Right and do the Corner Switcher until all 4 match. Part B (Grand Finale): Flip the cube UPSIDE-DOWN and twist each corner home with the Right Trigger!',
    holdCue: 'Part A: Yellow on TOP → Part B: Flip UPSIDE-DOWN (White on TOP)!',
    magicPhrase: 'Flip upside-down, do Right Trigger till Yellow faces down, turn ONLY the Bottom layer!',
    showPeekBottom: true,
    cases: [
      (() => {
        const { setupState, demoMoves } = undoFromBase(
          REAL_TWISTED_CORNERS_BASE,
          "U R U' L' U R' U' L",
        )
        return {
          id: 'yc-one-good',
          title: 'Part A: 1 Corner is in the right spot',
          subtitle: 'Hold good corner Front-Right → Corner Switcher!',
          diagram: 'corners-one' as const,
          explanation:
            'Hold the 1 matching corner at FRONT-RIGHT so it stays locked in place! Do the Corner Switcher (Niklas) to cycle the other 3 corners into their matching spots. (Don\'t worry if they\'re still twisted — Part B twists them home!)',
          kidPhrase: 'Front-Right stays SAFE while the other 3 corners trade spots!',
          algorithmLabel: 'Corner Switcher (Niklas)',
          setupState,
          demoMoves,
          moveNotes: [
            '1 of 8: Top LEFT',
            '2 of 8: Right Side UP',
            '3 of 8: Top RIGHT',
            '4 of 8: Left Side UP',
            '5 of 8: Top LEFT',
            '6 of 8: Right Side DOWN',
            '7 of 8: Top RIGHT',
            '8 of 8: Left Side DOWN — all 4 corners are now in their right spots! Ready for Part B!',
          ],
          highlightCubies: ['1,1,1', '-1,1,1', '-1,1,-1', '1,1,-1'],
        }
      })(),
      (() => {
        const demoMoves = STAGE_7B_FINALE_MOVES
        const setupState = REAL_TWISTED_CORNERS_BASE
        return {
          id: 'yc-twist-finale',
          title: 'Part B: Grand Finale — Twist Yellow Corners Home!',
          subtitle: 'Flip upside-down + Right Trigger + turn ONLY Bottom → SOLVED!',
          diagram: 'corners-twist' as const,
          explanation:
            'All 4 corners are in their right spots, just twisted! Flip the cube UPSIDE-DOWN (White on top, Yellow on bottom). Do Right Trigger until Yellow faces DOWN on the front-right corner, then turn ONLY the Bottom layer to slide the next corner in. Watch the whole cube magically solve!',
          kidPhrase: 'DON\'T panic when the top looks scrambled — keep going and it snaps 100% SOLVED on the last corner!',
          algorithmLabel: 'Flip + Right Trigger Finale',
          setupState,
          demoMoves,
          moveNotes: [
            'Grand Finale Step 1: Flip the WHOLE cube upside-down so WHITE is on TOP and YELLOW is on BOTTOM!',
            'Corner 1 — Trigger #1: Right UP',
            'Corner 1 — Trigger #1: Top LEFT',
            'Corner 1 — Trigger #1: Right DOWN',
            'Corner 1 — Trigger #1: Top RIGHT (always finish move 4!)',
            'Corner 1 — Trigger #2: Right UP',
            'Corner 1 — Trigger #2: Top LEFT',
            'Corner 1 — Trigger #2: Right DOWN — Yellow points down!',
            'Corner 1 — Trigger #2: Top RIGHT (don\'t forget move 4!)',
            'IMPORTANT: Turn ONLY the Bottom layer (D) to slide the next twisted Yellow corner to front-right!',
            'Corner 2 — Trigger #1: Right UP',
            'Corner 2 — Trigger #1: Top LEFT',
            'Corner 2 — Trigger #1: Right DOWN',
            'Corner 2 — Trigger #1: Top RIGHT',
            'Corner 2 — Trigger #2: Right UP',
            'Corner 2 — Trigger #2: Top LEFT',
            'Corner 2 — Trigger #2: Right DOWN',
            'Corner 2 — Trigger #2: Top RIGHT',
            'Corner 2 — Trigger #3: Right UP',
            'Corner 2 — Trigger #3: Top LEFT',
            'Corner 2 — Trigger #3: Right DOWN',
            'Corner 2 — Trigger #3: Top RIGHT',
            'Corner 2 — Trigger #4: Right UP',
            'Corner 2 — Trigger #4: Top LEFT',
            'Corner 2 — Trigger #4: Right DOWN — look, the top magically fixed itself!',
            'Corner 2 — Trigger #4: Top RIGHT',
            'Final Victory Turn: Align the Bottom layer — YOU SOLVED THE RUBIK\'S CUBE!! 🎉',
          ],
          highlightCubies: ['1,-1,1', '-1,-1,1', '-1,-1,-1', '1,-1,-1'],
        }
      })(),
    ],
  },
]

export function getStageLesson(stageId: BeginnerStageId): StageLesson {
  const found = CURRICULUM_STAGES.find((s) => s.id === stageId)
  if (!found) throw new Error(`Unknown stage id: ${stageId}`)
  return found
}
