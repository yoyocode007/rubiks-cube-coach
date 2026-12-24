import {
  findMovesToWhiteOnTop,
  findMovesToYellowInFront,
  generatePracticeCubeForStage,
  solveBeginnerMethod,
} from '../cube/beginnerSolver'
import {
  applyMoves,
  createSolvedCube,
  findCubieCoordsByColors,
  invertMoves,
  parseMoveSequence,
} from '../cube/cubeModel'
import { COLOR_INFO, type BeginnerStageId, type CubeState, type Move } from '../cube/types'

export type ExplanationDiagramKind =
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

export interface ExplanationCubePreview {
  label: string
  caption: string
  state: CubeState
  highlightCubies?: string[]
  previewMove?: Move | null
  stageMask?: BeginnerStageId | null
}

export interface ExplanationBlock {
  id: string
  badge: string
  title: string
  body: string
  bullets?: string[]
  callout?: string
  tone?: 'blue' | 'amber' | 'green' | 'orange' | 'purple'
  diagram?: ExplanationDiagramKind
  cubePreview?: ExplanationCubePreview
}

export interface StageExplanation {
  intro: string
  holdCard: string
  blocks: ExplanationBlock[]
  doneChecklist: string[]
  goalPreview?: ExplanationCubePreview
}

function undoSeq(base: CubeState, movesStr: string): { setupState: CubeState; demoMoves: Move[] } {
  const demoMoves = parseMoveSequence(movesStr)
  return {
    setupState: applyMoves(base, invertMoves(demoMoves)),
    demoMoves,
  }
}

// Stage-accurate base states (matching curriculum.ts so every visual preview is 100% genuine)
const BASE_DAISY = generatePracticeCubeForStage(2, 4201)
const BASE_WHITE_LAYER_TOP = (() => {
  const s4 = generatePracticeCubeForStage(4, 3001)
  return applyMoves(s4, findMovesToWhiteOnTop(s4))
})()
const BASE_F2L_WHITE_TOP = (() => {
  const s5 = generatePracticeCubeForStage(5, 4001)
  return applyMoves(s5, findMovesToWhiteOnTop(s5))
})()
const BASE_YELLOW_PLUS = generatePracticeCubeForStage(6, 5001)
const BASE_YELLOW_TOP = generatePracticeCubeForStage(7, 6001)
const BASE_HEADLIGHTS = generatePracticeCubeForStage(8, 7001)

// Specific verified preview moments for each step
const S1_ROAD = undoSeq(BASE_DAISY, 'R')
const S1_BOTTOM = undoSeq(BASE_DAISY, 'F2')
const S1_MEDIAN = undoSeq(BASE_DAISY, 'F U R')

const S2_MATCHED_PETAL = (() => {
  const frontCenter = BASE_DAISY[22]
  for (const rot of [[], ['U'], ["U'"], ['U2']] as Move[][]) {
    const candidate = applyMoves(BASE_DAISY, rot)
    if (candidate[7] === 'W' && candidate[19] === frontCenter) {
      return candidate
    }
  }
  return BASE_DAISY
})()
const S2_BEFORE_MATCH_SPIN = applyMoves(S2_MATCHED_PETAL, ['U'])
const S2_PETAL_COLORS: [typeof BASE_DAISY[number], typeof BASE_DAISY[number]] = ['W', S2_MATCHED_PETAL[22]]
const S2_FLIPPED_CUBE = generatePracticeCubeForStage(3, 3001)

const S3_DOG_RIGHT = undoSeq(BASE_WHITE_LAYER_TOP, "D F D' F'")
const S3_DOG_LEFT = undoSeq(BASE_WHITE_LAYER_TOP, "D' F' D F")
const S3_DOG_BOTTOM = undoSeq(BASE_WHITE_LAYER_TOP, "R' D2 R D D F D' F'")
const S3_DOG_STUCK = undoSeq(BASE_WHITE_LAYER_TOP, "R' D' R D D F D' F'")

const S4_ABC_LEFT = undoSeq(BASE_F2L_WHITE_TOP, "F D' L E' L' U z' y2 D M D' M'")
const S4_ABC_RIGHT = undoSeq(BASE_F2L_WHITE_TOP, "F' D R' E R U' z y2 D' M D M'")
const S4_BEFORE_SANDWICH = applyMoves(S4_ABC_LEFT.setupState, S4_ABC_LEFT.demoMoves.slice(0, 3))
const S4_SANDWICH_EDGE = findCubieCoordsByColors(S4_BEFORE_SANDWICH, [
  S4_ABC_LEFT.setupState[7],
  S4_ABC_LEFT.setupState[19],
])
const S4_8_WHITES_TOP = applyMoves(S4_ABC_LEFT.setupState, S4_ABC_LEFT.demoMoves.slice(0, 8))
const S4_STUCK_STATE = (() => {
  const yTopF2L = generatePracticeCubeForStage(5, 4001)
  const swapped = applyMoves(yTopF2L, parseMoveSequence('R2 U2 R2 U2 R2 U2'))
  const front = applyMoves(swapped, findMovesToYellowInFront(swapped))
  for (const zRot of [[], ['z'], ["z'"], ['z2']] as Move[][]) {
    const cand = applyMoves(front, zRot)
    if (!(cand[5] === cand[4] && cand[10] === cand[13])) return cand
  }
  return front
})()
const S4_DONE_YELLOW_TOP = generatePracticeCubeForStage(5, 4001)

const S5_BOOM = undoSeq(BASE_YELLOW_PLUS, "F U R U' R' F'")
const S5_BAR = undoSeq(BASE_YELLOW_PLUS, "F U R U' R' F' F U R U' R' F'")
const S5_DOT = undoSeq(BASE_YELLOW_PLUS, "F U R U' R' F' U F U R U' R' F' F U R U' R' F'")

function buildOceanFriendState(friend: 'turtle' | 'crab' | 'starfish'): CubeState {
  for (let seed = 6100; seed < 6600; seed++) {
    let cube = generatePracticeCubeForStage(6, seed)
    const u0 = cube[0] === 'Y'
    const u2 = cube[2] === 'Y'
    const u6 = cube[6] === 'Y'
    const u8 = cube[8] === 'Y'
    const yCount = Number(u0) + Number(u2) + Number(u6) + Number(u8)
    const isDiag = (u0 && u8) || (u2 && u6)

    if (friend === 'starfish' && yCount === 0) {
      for (let u = 0; u < 4 && !(cube[36] === 'Y' && cube[38] === 'Y'); u++) {
        cube = applyMoves(cube, ['U'])
      }
      if (cube[36] === 'Y' && cube[38] === 'Y') return cube
    } else if (friend === 'crab' && yCount === 2 && isDiag) {
      for (let u = 0; u < 4 && !(cube[0] === 'Y' && cube[8] === 'Y' && cube[18] === 'Y'); u++) {
        cube = applyMoves(cube, ['U'])
      }
      if (cube[0] === 'Y' && cube[8] === 'Y' && cube[18] === 'Y') return cube
    } else if (friend === 'turtle' && yCount === 2 && !isDiag) {
      for (let u = 0; u < 4 && !(cube[0] === 'Y' && cube[2] === 'Y'); u++) {
        cube = applyMoves(cube, ['U'])
      }
      if (cube[0] === 'Y' && cube[2] === 'Y') return cube
    }
  }
  return BASE_YELLOW_PLUS
}

const S6_FISH = undoSeq(BASE_YELLOW_TOP, "R U R' U R U2 R'")
const S6_TURTLE = buildOceanFriendState('turtle')
const S6_CRAB = buildOceanFriendState('crab')
const S6_STARFISH = buildOceanFriendState('starfish')

const S7_ONE = undoSeq(BASE_HEADLIGHTS, "R' F R' B2 R F' R' B2 R2")
const S7_NONE = applyMoves(
  BASE_HEADLIGHTS,
  parseMoveSequence("F R U' R' U' R U R' F' R U R' U' R' F R F'"),
)

const S8_ONE = undoSeq(createSolvedCube(), "R2 U R U R' U' R' U' R' U R'")
const S8_ZERO = (() => {
  const cand = applyMoves(createSolvedCube(), parseMoveSequence("R2 U2 R U2 R2 U2 R2 U2 R U2 R2"))
  const plan = solveBeginnerMethod(cand)
  return plan.steps.find((s) => s.stage === 8)?.beforeState ?? cand
})()

export const STAGE_EXPLANATIONS: Record<BeginnerStageId, StageExplanation> = {
  // ==========================================================================
  // STEP 1 EXPLANATION: THE DAISY
  // ==========================================================================
  1: {
    intro:
      'Before memorizing any tricks, meet the 3 kinds of cube pieces! In Step 1, you build a cheerful "Daisy" flower on top by parking 4 White Edge "Cars" around the Yellow center ("Yellow House").',
    holdCard: 'Hold the YELLOW center on TOP facing the ceiling! Ignore White corners for now.',
    blocks: [
      {
        id: 's1-pieces',
        badge: 'Start Here',
        title: 'Know Your 3 Cube Pieces (Centers NEVER Move!)',
        tone: 'blue',
        body: 'Even when you scramble a Rubik\'s Cube as hard as you can, the 6 middle Center pieces stay locked in place forever — they only spin in their spot!',
        bullets: [
          'Centers (6 pieces, 1 sticker): In the middle of each side. Yellow is always opposite White!',
          'Edges (12 pieces, 2 stickers): Sit between two centers — your 4 "White Cars" are the 4 edges that have a White sticker!',
          'Corners (8 pieces, 3 stickers): Sit at the corners. Ignore White corners in Step 1 — they\'re just trouble right now!',
        ],
        cubePreview: {
          label: 'Finished Daisy',
          caption: 'Goal of Step 1: Yellow center in the middle + 4 White Edge "Cars" parked around it (corners are ignored & gray!).',
          state: BASE_DAISY,
          highlightCubies: ['0,1,0', '0,1,1', '1,1,0', '0,1,-1', '-1,1,0'],
        },
      },
      {
        id: 's1-no-crash',
        badge: 'Golden Rule',
        title: 'No Car Crashes! Open a Free Spot on Top First',
        tone: 'amber',
        body: 'Never drive a new White Car straight up if another White petal is ALREADY parked in that top spot — it would bump that car right back off the roof!',
        bullets: [
          'Look at the top parking spot directly above the White Car you want to drive up.',
          'Already see a White petal there? Spin ONLY the Top layer until an empty (non-White) parking spot sits right above your car.',
          'Now the lane is clear — drive that White Car straight UP!',
        ],
        diagram: 'daisy-middle',
        cubePreview: {
          label: 'Car on Road',
          caption: 'White Car on the right middle road with an open spot above it — 1 drive Right UP parks it!',
          state: S1_ROAD.setupState,
          highlightCubies: ['1,0,1'],
          previewMove: 'R',
        },
      },
      {
        id: 's1-hiding',
        badge: '3 Spots',
        title: 'Where Can a White Car Hide? (All 3 Places!)',
        tone: 'green',
        body: 'While holding Yellow on TOP, scan around the cube for your 4 White Edge Cars. Every car is in one of 3 easy places:',
        bullets: [
          '1. On the Side Road (Middle Row): Open a top spot above it, then drive that Left or Right side straight UP!',
          '2. On the Very Bottom (Facing Down): Line up an open top spot directly above it, then flip that Front face TWICE (180°) to teleport it straight to the top!',
          '3. Stuck in the Median (Top or Bottom Row, Facing YOU Sideways): Turn Front once to put it onto the middle road, spin Top to open a spot, then drive it UP!',
        ],
        diagram: 'daisy-flipped',
        cubePreview: {
          label: 'Stuck in Median',
          caption: 'See the White edge facing YOU on top? Turn Front CW once onto the road, open a top spot, then drive it UP!',
          state: S1_MEDIAN.setupState,
          highlightCubies: ['0,1,1'],
          previewMove: 'F',
        },
      },
      {
        id: 's1-bottom-peek',
        badge: 'Pro Tip',
        title: 'Don\'t Forget to Peek Underneath!',
        tone: 'purple',
        body: 'Missing your 4th White Car? Look under the bottom face! Bottom White edges point straight at the floor and love hiding there.',
        callout: 'Tip: You can drag the 3D cube with your finger (or tap Peek Bottom) anytime!',
        diagram: 'daisy-bottom',
        cubePreview: {
          label: 'Bottom Teleport',
          caption: 'White Car hiding on bottom-front! Flip Front TWICE (180°) to teleport it straight onto the Daisy!',
          state: S1_BOTTOM.setupState,
          highlightCubies: ['0,-1,1'],
          previewMove: 'F2',
        },
      },
    ],
    doneChecklist: [
      'Yellow center is sitting in the middle on TOP.',
      'All 4 White edge petals sit around it in a "+" shape (corners can be any color!).',
    ],
  },

  // ==========================================================================
  // STEP 2 EXPLANATION: THE WHITE PLUS
  // ==========================================================================
  2: {
    intro:
      'Step 2 starts right from your finished 4-petal Daisy! We match each petal\'s side color ("petal tip") to its matching center, then flip it 180° upside-down to build a perfect White Plus on the bottom.',
    holdCard: 'Start with your 4-Petal Daisy on TOP! The White Plus builds on the BOTTOM.',
    blocks: [
      {
        id: 's2-petal-tip',
        badge: 'Read First',
        title: 'What Is a "Petal Tip"? (Look Over the Edge!)',
        tone: 'blue',
        body: 'Each White Car has 2 stickers: White on top, and a second color hanging right over the edge on the side! That side color is its "petal tip."',
        bullets: [
          'For example, look at the front White petal on top — maybe its side sticker facing you is Orange, Blue, Red, or Green.',
          'Remember Centers NEVER move! So an Orange petal tip belongs with the Orange center.',
        ],
        diagram: 'cross-match',
        cubePreview: {
          label: 'Spin Top to Match',
          caption: `One White petal has a ${COLOR_INFO[S2_MATCHED_PETAL[22]].name} tip! Spin ONLY Top (U') so ${COLOR_INFO[S2_MATCHED_PETAL[22]].name} lines up right above the ${COLOR_INFO[S2_MATCHED_PETAL[22]].name} front center.`,
          state: S2_BEFORE_MATCH_SPIN,
          highlightCubies: [
            ...findCubieCoordsByColors(S2_BEFORE_MATCH_SPIN, S2_PETAL_COLORS),
            '0,0,1',
          ],
          previewMove: "U'",
        },
      },
      {
        id: 's2-match-flip',
        badge: '2-Move Loop',
        title: 'Match the Tip, Then Double Flip (180°)!',
        tone: 'green',
        body: 'Repeat these 2 super easy moves once for each of the 4 White petals:',
        bullets: [
          '1. Spin ONLY the Top layer until your chosen petal tip matches the center sticker right underneath it (2 matching colors stacked on top of each other!).',
          '2. Flip that matching Front face TWICE (180° — halfway around!) to send that petal straight down to the bottom White side.',
          'Lucky shortcut: If a petal tip ALREADY matches its center, skip spinning Top and flip 180° right away!',
        ],
        diagram: 'cross-ready',
        cubePreview: {
          label: 'Double Flip (180°)',
          caption: `${COLOR_INFO[S2_MATCHED_PETAL[22]].name} tip matches ${COLOR_INFO[S2_MATCHED_PETAL[22]].name} center! Now flip Front TWICE (180°) straight down to the White Plus!`,
          state: S2_MATCHED_PETAL,
          highlightCubies: ['0,1,1', '0,0,1'],
          previewMove: 'F2',
        },
      },
      {
        id: 's2-flip-and-check',
        badge: 'Turn Over',
        title: 'Flip Your Whole Cube Upside Down & Check All 4 Sides!',
        tone: 'amber',
        body: 'Once all 4 White petals have flipped down (zero White edges left near Yellow!), flip your entire cube upside down so White is on TOP and Yellow is on BOTTOM.',
        bullets: [
          'You should see a bright White Plus (+) on top!',
          'Check every one of the 4 sides: top-middle MUST match the center right under it (2 matching stickers stacked vertically on all 4 sides!).',
        ],
        diagram: 'cross-full',
        cubePreview: {
          label: 'White Plus on Top',
          caption: 'Cube flipped over! White Plus is on TOP, and every side has 2 matching middle stickers!',
          state: S2_FLIPPED_CUBE,
          highlightCubies: ['0,1,0', '0,1,1', '1,1,0', '0,1,-1', '-1,1,0'],
        },
      },
      {
        id: 's2-oops',
        badge: 'Oops Fix',
        title: 'What If One Side Color Doesn\'t Match Underneath?',
        tone: 'orange',
        body: 'Forgot to match a petal tip before flipping? No stress! Flip Yellow back on TOP, face the wrong side, and flip that Front face TWICE (180°) to bring that petal back up to the Daisy, match its real center, and flip it back down!',
      },
    ],
    doneChecklist: [
      'Whole cube is flipped so the White Plus (+) is on TOP.',
      'All 4 sides have 2 matching colors stacked vertically (top-middle = center)!',
    ],
  },

  // ==========================================================================
  // STEP 3 EXPLANATION: FIND THE LOST DOGS
  // ==========================================================================
  3: {
    intro:
      'Welcome to the farm! Hold your finished White Plus on TOP — that\'s the "farmhouse" on top of the hill, and the 4 colored centers are the "farmers." Your job is to bring all 4 White corners ("Lost Dogs") safely home!',
    holdCard: 'Hold your finished WHITE PLUS on TOP! Look along the bottom row (Layer 3) for Lost Dogs.',
    blocks: [
      {
        id: 's3-tail-farmer',
        badge: 'Setup Rule',
        title: '1. Find a Lost Dog & Match Its "Tail" to Its Farmer!',
        tone: 'blue',
        body: 'Look ONLY along the bottom row (Layer 3) for a corner piece that has a White sticker facing out to the side (not pointing straight at the floor yet!).',
        bullets: [
          'The White sticker is the dog\'s NOSE (pointing either RIGHT or LEFT).',
          'The other side sticker on that same corner facing YOU is the dog\'s TAIL.',
          'Spin ONLY the Bottom row (Layer 3) until the dog\'s tail sits directly underneath its matching colored center ("farmer") — like Green tail under Green farmer!',
        ],
        diagram: 'dog-right',
        cubePreview: {
          label: 'Dog Tail Matched (RIGHT)',
          caption: 'See the corner on bottom-front? Its side sticker matches the Front farmer, and its White nose points RIGHT!',
          state: S3_DOG_RIGHT.setupState,
          highlightCubies: ['1,-1,1'],
          previewMove: 'D',
        },
      },
      {
        id: 's3-walk-home',
        badge: '4 Easy Moves',
        title: '2. Walk the Dog Home! (Why We "Hide" It First)',
        tone: 'green',
        body: 'Wait — why can\'t the farmer just reach straight down? Because turning the side down would knock the dog away! So we HIDE the dog to the side first:',
        bullets: [
          'If White Nose Points RIGHT: 1. Hide RIGHT (Bottom Right) → 2. Farmer Comes DOWN (Front Clockwise) → 3. Dog Smells Farmer (Bottom Left) → 4. Go Home! (Front Counter-Clockwise)!',
          'If White Nose Points LEFT (exact mirror!): 1. Hide LEFT (Bottom Left) → 2. Farmer Comes DOWN (Front Counter-Clockwise) → 3. Dog Smells Farmer (Bottom Right) → 4. Go Home! (Front Clockwise)!',
        ],
        diagram: 'dog-left',
        cubePreview: {
          label: 'Pointing LEFT Mirror',
          caption: 'Here White points LEFT! Hide Left (D\'), Farmer Down (F\'), Dog Smells (D), Go Home (F)!',
          state: S3_DOG_LEFT.setupState,
          highlightCubies: ['-1,-1,1'],
          previewMove: "D'",
        },
      },
      {
        id: 's3-bottom-dog',
        badge: 'Tricky #1',
        title: 'Tricky Dog #1: White Nose Pointing Straight at the Floor!',
        tone: 'amber',
        body: 'What if a White corner is on the bottom row, but its White sticker faces straight DOWN at the table instead of left or right?',
        bullets: [
          'Spin ONLY the Bottom row so that bottom dog sits right underneath an EMPTY (unsolved) top-right corner.',
          'Pop it out safely: Right Side DOWN → Bottom TWICE (180°) → Right Side UP (your White Plus stays 100% safe!).',
          'Now its White nose points out to the side — match its tail to its farmer and walk it home!',
        ],
        diagram: 'dog-bottom',
        cubePreview: {
          label: 'Bottom Dog',
          caption: 'White sticker hides flat on bottom-front-right under the empty slot. Right DOWN → Bottom 180° → Right UP pops it to the side!',
          state: S3_DOG_BOTTOM.setupState,
          highlightCubies: ['1,-1,1'],
          previewMove: "R'",
        },
      },
      {
        id: 's3-stuck-dog',
        badge: 'Tricky #2',
        title: 'Tricky Dog #2: Stuck Twisted on the Top Row!',
        tone: 'orange',
        body: 'Sometimes a White corner is already sitting upstairs on the top row, just twisted the wrong way (White facing a side instead of up) or in the wrong corner!',
        bullets: [
          'Hold that stuck White corner at the front-right of the top row.',
          'Drop it safely to Layer 3: Right Side DOWN → Bottom LEFT → Right Side UP.',
          'Boom — it\'s now sitting nicely on the bottom row ready to match its farmer and go home!',
        ],
        diagram: 'dog-stuck',
        cubePreview: {
          label: 'Stuck Top Corner',
          caption: 'Lost Dog is stuck upstairs twisted sideways! Right DOWN → Bottom LEFT → Right UP drops it safely to Layer 3!',
          state: S3_DOG_STUCK.setupState,
          highlightCubies: ['1,1,1'],
          previewMove: "R'",
        },
      },
    ],
    doneChecklist: [
      'All 9 stickers on TOP are solid White!',
      'Every side has a matching top row + matching middle center (looks like an upside-down "T" on all 4 sides)!',
    ],
  },

  // ==========================================================================
  // STEP 4 EXPLANATION: ABC's — THE FULL VIDEO WALKTHROUGH WRITTEN OUT!
  // ==========================================================================
  4: {
    intro:
      'Now we solve the 4 edges of the Middle Layer without messing up our finished White layer! This step has 3 clear parts: (1) Make a Big "T" to find your Secret Keyword (LEFT or RIGHT), (2) Do A-B-C-D (Delicious Sandwich!)-E, and (3) Do F — Fix Your Whites!',
    holdCard: 'Turn cube so YELLOW center faces YOU (Front) and solved WHITE side is in BACK!',
    blocks: [
      {
        id: 's4-find-edge',
        badge: 'Setup 1',
        title: '1. Find a Front Edge With NO Yellow On It!',
        tone: 'blue',
        body: 'With Yellow facing YOU in Front and White in Back, look ONLY at the 4 edge pieces touching the Yellow center (top, bottom, left, right — ignore the 4 corners!).',
        bullets: [
          'Check both stickers on each of those 4 edge pieces.',
          'Pick ANY edge piece that has NO Yellow on either sticker (for example, Blue-Red or Green-Orange)!',
          'Why? Edges with Yellow belong on the Yellow layer at the end — edges with NO Yellow belong right in the middle layer now!',
        ],
        diagram: 'abc-left',
        cubePreview: {
          label: '1. Big "T" + Keyword LEFT',
          caption: `${COLOR_INFO[S4_ABC_LEFT.setupState[4]].name} "T" on top! Front tip is ${COLOR_INFO[S4_ABC_LEFT.setupState[40]].name} (matches LEFT center) → Secret Keyword = LEFT!`,
          state: S4_ABC_LEFT.setupState,
          highlightCubies: ['0,1,1', '0,1,0'],
        },
      },
      {
        id: 's4-make-t',
        badge: 'Setup 2',
        title: '2. Spin Front to Make the Big "T" on Top!',
        tone: 'blue',
        body: 'Once you spot a front edge with NO Yellow, keep the rest of the cube still and spin ONLY the Front (Yellow) face until:',
        bullets: [
          'That non-Yellow edge sits at the TOP-FRONT spot (right between Front and Top).',
          'AND its top sticker matches the TOP center color right behind it!',
          'Look from above: those matching stickers form a giant letter "T" on the top face (like a Blue "T" or Red "T")!',
        ],
      },
      {
        id: 's4-keyword',
        badge: 'Secret Word',
        title: '3. Find Your Secret "Keyword" (LEFT or RIGHT!)',
        tone: 'amber',
        body: 'Look at the OTHER sticker on that exact Big-T edge — the front tip right above the Yellow center facing YOU!',
        bullets: [
          'Look at the LEFT side center and the RIGHT side center.',
          'Whichever side center is the SAME color as that front tip is your SECRET KEYWORD (LEFT or RIGHT)!',
          'Example: Suppose you made a Blue "T" on top, and the front tip facing you is Red. Look left & right — if the Red center is on the LEFT, your Keyword is LEFT! If it\'s on the RIGHT, your Keyword is RIGHT!',
        ],
        diagram: 'abc-right',
        cubePreview: {
          label: '2. Keyword = RIGHT Example',
          caption: `Here top makes a ${COLOR_INFO[S4_ABC_RIGHT.setupState[4]].name} "T", and the front tip is ${COLOR_INFO[S4_ABC_RIGHT.setupState[13]].name} (matches RIGHT center!) → Keyword = RIGHT!`,
          state: S4_ABC_RIGHT.setupState,
          highlightCubies: ['0,1,1', '0,1,0'],
        },
      },
      {
        id: 's4-abcde',
        badge: 'A – B – C – D – E',
        title: '4. What Do A · B · C · D · E Mean? (The Delicious Sandwich!)',
        tone: 'orange',
        body: 'Every time you see [KEYWORD] below, turn that direction (LEFT if your Keyword was LEFT, or RIGHT if your Keyword was RIGHT!):',
        bullets: [
          'A — AWAY: Spin the Front (Yellow) face once so the top edge swings AWAY from your Keyword (Keyword LEFT → Front CW to the right; Keyword RIGHT → Front CCW to the left).',
          'B — BOTTOM: Spin the Bottom row toward your [KEYWORD] (Bottom Left or Bottom Right).',
          'C — COLUMN DOWN: Pull your [KEYWORD] side\'s vertical column DOWN toward you (Left Down or Right Down).',
          'D — DELICIOUS SANDWICH!: Slide the MIDDLE horizontal row (between top and bottom, like yummy filling in a sandwich!) toward your [KEYWORD]! Look for the GREEN arrow in 3D!',
          'E — EVERYTHING UP!: Push your [KEYWORD] column back UP! That middle edge just snapped into its real home!',
        ],
        cubePreview: {
          label: '3. "D" Delicious Sandwich',
          caption: 'Right before D (Delicious Sandwich): watch the GREEN middle arrow slide the sandwich layer into place!',
          state: S4_BEFORE_SANDWICH,
          highlightCubies: S4_SANDWICH_EDGE,
          previewMove: "E'",
        },
      },
      {
        id: 's4-fix-whites',
        badge: 'F: Fix Whites',
        title: '5. What Does F Mean? ("Fix Your Whites!" 3 + 5 + 1 = 9)',
        tone: 'green',
        body: 'Wait — A-B-C-D-E solved the middle edge, and split your White side into 3 Whites on one side, 5 Whites on the other, and 1 lonely White on bottom! Letter F puts all 9 Whites right back together:',
        bullets: [
          'F1 (Merge 3 + 5 = 8): Spin ONLY Top toward your [KEYWORD] so the 3 Whites join the 5 Whites — making a big 8-White block!',
          'F2 (Hold 8 on TOP, Gap in Front): Roll those 8 Whites onto the TOP face and turn the cube around so the 1 missing empty spot faces YOU in Front. Peek below — the 9th lonely White is right underneath!',
          'F3 (Hide · Middle Down · Back · Middle Up): Hide the lonely White away to the side (Bottom), pull the MIDDLE vertical column DOWN (Green arrow!), slide the lonely White back to the middle, and push the MIDDLE vertical column UP! All 9 Whites are reunited!',
        ],
        cubePreview: {
          label: '4. "F" 8 Whites on Top',
          caption: '8 Whites sit on TOP with the missing gap in front! Hide lonely White (Bottom), Middle DOWN, Back, Middle UP!',
          state: S4_8_WHITES_TOP,
          highlightCubies: ['0,-1,1', '0,1,0'],
          previewMove: 'D',
        },
      },
      {
        id: 's4-stuck',
        badge: 'Oops! Stuck?',
        title: 'What If ALL 4 Front Edges Have Yellow?',
        tone: 'purple',
        body: 'That just means a non-Yellow middle edge is trapped in the wrong middle slot (or flipped backwards)!',
        bullets: [
          'Hold the cube with Yellow in Front and put that stuck wrong edge at the top-right slot.',
          'Pretend your Keyword is RIGHT and run A-B-C-D-E-F once!',
          'That pops the stuck colored edge straight out onto the Yellow front so you can make a Big "T" with it!',
        ],
        diagram: 'abc-stuck',
        cubePreview: {
          label: '5. Stuck Middle Edge',
          caption: 'All 4 edges around Yellow have Yellow, while a colored edge is trapped at top-right! Run ABC\'s RIGHT once to pop it out!',
          state: S4_STUCK_STATE,
          highlightCubies: ['1,1,0'],
        },
      },
    ],
    doneChecklist: [
      'Flip Yellow back on TOP (and White on BOTTOM).',
      'All 2 bottom rows (Bottom + Middle layers) are 100% solid and solved on all 4 sides!',
    ],
    goalPreview: {
      label: '6. Finished Step 4!',
      caption: 'Flip Yellow on TOP & White on BOTTOM: all 2 bottom rows are 100% solid and solved on all 4 sides!',
      state: S4_DONE_YELLOW_TOP,
      highlightCubies: ['1,0,1', '-1,0,1', '1,0,-1', '-1,0,-1'],
      stageMask: 4,
    },
  },

  // ==========================================================================
  // STEP 5 EXPLANATION: FURRY YELLOW PLUS
  // ==========================================================================
  5: {
    intro:
      'Awesome — your bottom 2 layers are 100% done! Now hold YELLOW on TOP and look ONLY at the 4 edges forming the "+" around the Yellow center (ignore corners!). One 6-move chant finishes the Yellow Plus!',
    holdCard: 'Hold YELLOW on TOP (White on BOTTOM). Ignore Yellow corners completely!',
    blocks: [
      {
        id: 's5-shapes',
        badge: '4 Shapes',
        title: 'Ignore Corners! Only Look for Dot → Bar → Boomerang → Plus',
        tone: 'amber',
        body: 'Pretend the 4 corners on top are invisible and check which of these 3 starting shapes you see around the Yellow center:',
        bullets: [
          '1. Yellow Dot (Center Only): Hold ANY side in front and run FUR-URF once → grows a Bar!',
          '2. Horizontal Yellow Bar (—): MUST hold it FLAT left-to-right across the middle (NEVER straight up-and-down!). Run FUR-URF once → turns straight into the 9 o\'clock Boomerang!',
          '3. Boomerang (9 o\'clock L-shape): Spin ONLY Top until the two Yellow edges point BACK (12:00) and LEFT (9:00) like 9 o\'clock on a clock! Run FUR-URF once → Yellow Plus (+)!',
        ],
        diagram: 'yellow-boomerang',
        cubePreview: {
          label: '9 o\'clock Boomerang',
          caption: 'Two Yellow edges point Back & Left (9 o\'clock)! Run FUR-URF once → Furry Yellow Plus!',
          state: S5_BOOM.setupState,
          highlightCubies: ['0,1,-1', '-1,1,0', '0,1,0'],
          previewMove: 'F',
        },
      },
      {
        id: 's5-wall-clock',
        badge: 'Wall Clock',
        title: 'What Do "Clockwise" and "Counter-Clockwise" Mean?',
        tone: 'blue',
        body: 'Imagine a real wall clock hanging flat on whichever side you are about to turn:',
        bullets: [
          'Looking straight at Front (F): Clockwise spins to the right (12 → 3); Counter-Clockwise spins to the left (12 → 9).',
          'Looking down at Top (U): Clockwise spins Top to the LEFT; Counter-Clockwise spins Top to the RIGHT.',
          'Looking straight at Right (R): Clockwise pushes the Right side UP; Counter-Clockwise pulls the Right side DOWN.',
        ],
        diagram: 'yellow-bar',
        cubePreview: {
          label: 'Flat Horizontal Bar',
          caption: 'Hold the Bar flat left-to-right (NEVER vertical!). FUR-URF lands ALREADY at the 9 o\'clock Boomerang!',
          state: S5_BAR.setupState,
          highlightCubies: ['-1,1,0', '1,1,0', '0,1,0'],
          previewMove: 'F',
        },
      },
      {
        id: 's5-chant',
        badge: '6-Move Chant',
        title: 'Say It Out Loud: "F - U - R Clockwise, U - R - F Counter-Clockwise!"',
        tone: 'green',
        body: 'Those 6 letters spell FUR-URF! Don\'t worry if the bottom layers look split up during moves 1–5 — they snap 100% back together on Move #6!',
        bullets: [
          '1. Front CLOCKWISE · 2. Top CLOCKWISE (Top Left) · 3. Right CLOCKWISE (Right Up)',
          '4. Top COUNTER-CLOCKWISE (Top Right) · 5. Right COUNTER-CLOCKWISE (Right Down) · 6. Front COUNTER-CLOCKWISE!',
        ],
        callout: 'Magic Shortcut: Flat Bar → FUR-URF → it lands already at 9 o\'clock → FUR-URF right away!',
        diagram: 'yellow-dot',
        cubePreview: {
          label: 'Yellow Dot',
          caption: 'Just the center Yellow Dot? Run FUR-URF from anywhere to grow a Bar!',
          state: S5_DOT.setupState,
          highlightCubies: ['0,1,0'],
          previewMove: 'F',
        },
      },
    ],
    doneChecklist: [
      'A bright Yellow Plus (+) shines on top (corners can still be any color).',
      'All 2 bottom layers are still 100% solved!',
    ],
  },

  // ==========================================================================
  // STEP 6 EXPLANATION: THE YELLOW FISH (4 OCEAN FRIENDS!)
  // ==========================================================================
  6: {
    intro:
      'Now we turn the Yellow Plus into a SOLID 9-sticker Yellow top! Meet the 4 Ocean Friends from the video — Fish, Turtle, Crab, and Starfish (Clean Plus). Spin ONLY the Top layer to match the creature you see, then run the 7-move chant!',
    holdCard: 'Hold YELLOW on TOP! Spin ONLY Top to match Fish, Turtle, Crab, or Starfish.',
    blocks: [
      {
        id: 's6-rhythm',
        badge: '7-Move Chant',
        title: '1. Alternate RIGHT, TOP, RIGHT, TOP... With One Catchy Chant!',
        tone: 'blue',
        body: 'You ONLY touch two faces — Right, Top, Right, Top, Right, Top, Right — repeating this 7-word chant until ALL 9 top stickers are Yellow:',
        bullets: [
          '"Clock, Clock, Counter — Clock, Clock, FLIP, Counter!" (R · U · R\' · U · R · U2 · R\')',
          '1. Right Clock (UP) · 2. Top Clock (LEFT) · 3. Right Counter (DOWN)',
          '4. Top Clock (LEFT) · 5. Right Clock (UP) · 6. Top FLIP (TWICE 180°!) · 7. Right Counter (DOWN).',
        ],
        callout: 'Golden Rule: After every 7-move round, check which Ocean Friend appears on top, spin ONLY the Top layer to match its pose below, and repeat!',
        diagram: 'fish-ready',
        cubePreview: {
          label: '🐟 Yellow Fish + Food',
          caption: 'Fish mouth points BOTTOM-LEFT + Yellow "Fish Food" on front-right → 1× solves all 9 Yellows!',
          state: S6_FISH.setupState,
          highlightCubies: ['-1,1,1', '1,1,1', '0,1,0'],
          previewMove: 'R',
        },
      },
      {
        id: 's6-spot-fish',
        badge: '🐟 1 Corner',
        title: '2. 🐟 The Yellow Fish (& Bonus "Fish Food" Clue!)',
        tone: 'green',
        body: 'See the Yellow Plus plus EXACTLY 1 Yellow corner? Those 6 Yellow stickers look just like a little swimming fish (square body + 2 tail fins)!',
        bullets: [
          'Spin ONLY Top until the Fish\'s nose/mouth points to the BOTTOM-LEFT corner ("feed the fish!").',
          'Bonus "Fish Food" Clue: Peek at the FRONT-RIGHT corner facing you! If you see a Yellow sticker ("Fish Food"), this 1 round solves the ENTIRE Yellow top!',
          'No Fish Food yet? Totally normal! Run the 7 moves once — you\'ll get a Fish WITH Fish Food, aim its nose Bottom-Left again, and solve Yellow on try #2!',
        ],
        diagram: 'fish-ready',
        cubePreview: {
          label: '🐟 Fish (Nose BL)',
          caption: 'Point the Fish\'s nose BOTTOM-LEFT! Notice the Yellow "Fish Food" sticker right on front-right!',
          state: S6_FISH.setupState,
          highlightCubies: ['-1,1,1', '1,1,1', '0,1,0', '1,1,-1'],
          previewMove: 'R',
        },
      },
      {
        id: 's6-turtle-crab',
        badge: '🐢 & 🦀 2 Corners',
        title: '3. 🐢 The Turtle & 🦀 The Crab (2 Yellow Corners on Top)',
        tone: 'amber',
        body: 'See 2 Yellow corners on top? Check whether those two Yellow corners sit side-by-side (Turtle!) or diagonally across from each other (Crab!):',
        bullets: [
          '🐢 The Turtle (2 side-by-side Yellow corners): Those 6 Yellow stickers form a big Turtle shell with a little head sticking out! Spin ONLY Top so BOTH Yellow corners sit in the BACK and the Turtle\'s head points straight toward YOU, then run the 7 moves!',
          '🦀 The Crab (2 diagonal Yellow corners): Spin ONLY Top so the two Yellow claws sit at BACK-LEFT and FRONT-RIGHT AND a Yellow corner sticker faces straight toward YOU on the front-left corner, then run the 7 moves!',
        ],
        diagram: 'fish-turtle',
        cubePreview: {
          label: '🐢 Turtle (Shell in BACK)',
          caption: 'Put BOTH Yellow corners in the BACK so the Turtle\'s head sticks out toward YOU, then run the 7 moves!',
          state: S6_TURTLE,
          highlightCubies: ['-1,1,-1', '1,1,-1', '0,1,1'],
          previewMove: 'R',
        },
      },
      {
        id: 's6-crab-starfish',
        badge: '🦀 & ⭐ 0 Corners',
        title: '4. ⭐ The Starfish / Clean Plus (0 Yellow Corners — & Avoiding Loops!)',
        tone: 'purple',
        body: 'Only see the clean Yellow Plus (+) with 0 Yellow corners on top? That\'s the Starfish (Clean Plus)!',
        bullets: [
          '⭐ The Starfish (Clean Plus): Look around the top row of the 4 sides for TWO Yellow corner stickers sitting together ("headlights") and spin ONLY Top so BOTH Yellow stickers sit on the LEFT side (facing away to your left — NOT facing Front!), then run the 7 moves!',
          'Stuck in "The Infinite Yellow" loop? Check two things: (1) Starfish\'s 2 Yellow side stickers MUST be on the LEFT side (not Front!), and (2) double-check your bottom 2 layers are still solved.',
        ],
        callout: 'Every single Ocean Friend solves the entire Yellow top in 1 to 3 rounds with ZERO loops when aimed like the 4 pictures!',
        diagram: 'fish-starfish',
        cubePreview: {
          label: '⭐ Starfish (2 Yellows LEFT)',
          caption: 'Put the Starfish\'s 2 Yellow corner stickers on the LEFT side (not Front!) → jumps straight to a winning Fish!',
          state: S6_STARFISH,
          highlightCubies: ['-1,1,1', '-1,1,-1', '0,1,1', '1,1,0', '0,1,-1', '-1,1,0'],
          previewMove: 'R',
        },
      },
      {
        id: 's6-crab-preview',
        badge: '🦀 Crab Pose',
        title: '5. Quick Look at 🦀 The Crab Pose',
        tone: 'amber',
        body: 'Two Yellow corners sitting diagonally across from each other? That\'s the Crab! Rotate ONLY Top so the two Yellow corners are at Back-Left & Front-Right, with a Yellow sticker peeking straight at YOU on the front-left corner.',
        diagram: 'fish-crab',
        cubePreview: {
          label: '🦀 Crab (Yellow Faces YOU)',
          caption: 'Back-Left & Front-Right corners Yellow + Yellow facing YOU on front-left → run the 7 moves!',
          state: S6_CRAB,
          highlightCubies: ['-1,1,-1', '1,1,1', '-1,1,1'],
          previewMove: 'R',
        },
      },
    ],
    doneChecklist: [
      'ALL 9 stickers on the TOP face are solid Yellow!',
      'Bottom 2 layers are still 100% solved!',
    ],
  },

  // ==========================================================================
  // STEP 7 EXPLANATION: THUMBS UP CORNERS (MARIO'S BOB-OMB WARP PIPE!)
  // ==========================================================================
  7: {
    intro:
      'Your whole Yellow roof is solid! Now check the top row around the 4 sides for matching corner pairs ("headlights"). Anchor your Left Thumb and tell Mario\'s Bob-omb Warp Pipe story — all 4 corner pairs snap right into place!',
    holdCard: 'Hold solid YELLOW on TOP · Matching corners ("headlights") in BACK · Left Thumb on top-left!',
    blocks: [
      {
        id: 's7-headlights',
        badge: 'Setup',
        title: '1. Put Matching Corners ("Headlights") in the BACK!',
        tone: 'blue',
        body: 'Look at the top-left and top-right corners on each of the 4 sides (ignore the middle edge between them for now!).',
        bullets: [
          'Spot 1 side where BOTH top corners are the exact same color (like two Blue "headlights")? Spin Top to line them up with their side center if you want, then turn the whole cube so that matching pair sits in the BACK (facing away from you)!',
          'Check all 4 sides and NONE have matching corners yet? Run Mario\'s Bob-omb story ONCE from anywhere — it instantly creates 1 matching pair! Put that pair in the BACK and run the story one more time!',
        ],
        diagram: 'thumbs-one',
        cubePreview: {
          label: 'Matching Pair in BACK',
          caption: 'Here a matching corner pair sits in the BACK! Put your LEFT THUMB on top-left of Yellow and start Mario\'s Bob-omb story!',
          state: S7_ONE.setupState,
          highlightCubies: ['1,1,-1', '-1,1,-1', '1,1,1', '-1,1,1'],
          previewMove: "R'",
          stageMask: null,
        },
      },
      {
        id: 's7-thumb-anchor',
        badge: 'Left Thumb!',
        title: '2. Anchor Your Left Thumb & Spot the Two Warp Pipes!',
        tone: 'amber',
        body: 'Rest your LEFT THUMB gently on the top-left Yellow corner so Left & Top NEVER move! Your right hand turns every move using two Warp Pipes on the right side of the cube:',
        bullets: [
          'Right Pipe (R\' / R): Pull the Right side DOWN to jump down the pipe, push Right UP to blast back up.',
          'Front Pipe (F / F\'): Always watch the RIGHT side of the Front face! Clockwise (F) pulls that right side DOWN into the pipe; Counter-Clockwise (F\') lifts it back UP out of the pipe!',
          'That\'s why all 3 "going down" moves (R\', F, R\') feel like going DOWN on the right side — and you NEVER turn Top (U) or Left (L)!',
        ],
        diagram: 'thumbs-none',
        cubePreview: {
          label: '0 Pairs? Run Once!',
          caption: 'Zero matching pairs on any side yet? Run Mario\'s Bob-omb story ONCE from anywhere to create 1 matching pair!',
          state: S7_NONE,
          highlightCubies: ['1,1,1', '-1,1,1', '1,1,-1', '-1,1,-1'],
          previewMove: "R'",
          stageMask: null,
        },
      },
      {
        id: 's7-chant',
        badge: '9-Move Story',
        title: '3. Mario\'s Bob-omb Warp Pipe Story (9 Beats = 9 Moves!)',
        tone: 'green',
        body: 'Meet your 3 heroes: Mario, Luigi, and Toad! Follow all 9 beats in order:',
        bullets: [
          '1. Right DOWN (R\'): Mario jumps DOWN the Right pipe.',
          '2. Front CW (F — right side drops DOWN): Luigi jumps DOWN the Front pipe right after him.',
          '3. Right DOWN (R\'): Toad jumps DOWN the Right pipe last.',
          '4. Back FLIP 180° (B2): KABOOM!! A Bob-omb explodes in the BACK and flips the room upside down!',
          '5. Right UP (R): Mario blasts back UP the Right pipe!',
          '6. Front CCW (F\' — right side lifts UP): Luigi blasts back UP the Front pipe!',
          '7. Right DOWN (R\'): "WAIT — where\'s Toad?!" Toad got knocked dizzy by the Bob-omb! Mario jumps back DOWN the Right pipe to rescue him.',
          '8. Back FLIP 180° (B2): Together they flip the BACK right-side up to fix the Bob-omb blast!',
          '9. Right FLIP 180° (R2): Mario & Toad double-flip up the Right side to escape and fix the pipe!',
        ],
        callout: '1-Breath Chant: "Mario down, Luigi down, Toad down — Bob-omb BOOM! Mario up, Luigi up — wait, Toad! Mario back down! Fix the boom, flip the pipe!"',
        cubePreview: {
          label: 'All 4 Corner Pairs Done',
          caption: 'Every side now has matching top-left & top-right corners! Ready for the Grand Finale!',
          state: BASE_HEADLIGHTS,
          highlightCubies: ['1,1,1', '-1,1,1', '1,1,-1', '-1,1,-1'],
          stageMask: null,
        },
      },
    ],
    doneChecklist: [
      'Spin Top so every corner matches its side center — ALL 4 sides have matching corner pairs!',
      'Check if 1 whole side is completely solved (all 9 stickers matching) to start Step 8: Oliver\'s Final Battle!',
    ],
  },

  // ==========================================================================
  // STEP 8 EXPLANATION: OLIVER'S FINAL BATTLE (NI NO KUNI!)
  // ==========================================================================
  8: {
    intro:
      'GRAND FINALE! All 8 corners are solved — only 3 or 4 top middle edges need to trade places! Hold Yellow on TOP like Drippy\'s glowing lantern and cast Oliver\'s Final Battle spell to solve the ENTIRE Rubik\'s Cube!',
    holdCard: 'Hold YELLOW on TOP (Drippy\'s Lantern) · Put 1 Solved Side in BACK (Ding Dong Dell)!',
    blocks: [
      {
        id: 's8-setup',
        badge: 'Setup',
        title: '1. Put Ding Dong Dell (Your Solved Side) in the BACK!',
        tone: 'blue',
        body: 'First, spin ONLY Top until all 4 corner pairs sit above their matching side centers. Then check your 4 sides:',
        bullets: [
          '1 Completely Solved Side (All 9 Stickers Match!): Turn the whole cube so that solid solved side ("Ding Dong Dell") sits safely in the BACK (away from you)!',
          '0 Completely Solved Sides (All 4 Top Middle Edges Are Mixed!): No Ding Dong Dell behind you yet! Cast Oliver\'s Final Battle spell ONCE from anywhere — it is guaranteed to build 1 completely solved side! Put that new solved side in the BACK!',
        ],
        diagram: 'finish-one',
        cubePreview: {
          label: 'Ding Dong Dell in BACK',
          caption: 'Solved side sits safely in the BACK! Only 3 top middle edges need to trade places — cast Oliver\'s Final Battle spell 1× or 2× to WIN!',
          state: S8_ONE.setupState,
          highlightCubies: ['0,1,1', '1,1,0', '-1,1,0'],
          previewMove: 'R2',
          stageMask: null,
        },
      },
      {
        id: 's8-chant',
        badge: '11-Move Story',
        title: '2. Oliver\'s Gateway & Final Battle (4 Easy Phases!)',
        tone: 'orange',
        body: 'Golden Rule: Just like the Yellow Fish, you ONLY alternate Right, Top, Right, Top... starting with Oliver\'s Gateway FLIP (180°)!',
        bullets: [
          'Phase 1 — Open the Gateway (R2): Oliver waves his wand and casts Gateway! Flip the Right side TWICE (180°) to open the portal into the Another World!',
          'Phase 2 — Charge 3 Golden Glims (Clock 1-2-3 · U · R · U): Drippy yells, "Grab 3 Golden Glims, Ollie!" Turn CLOCKWISE 3 times: Top Left (1) · Right Up (2) · Top Left (3)!',
          'Phase 3 — Mitey\'s 5-Hit COUNTER-Attack (Counter 1-2-3-4-5 · R\' · U\' · R\' · U\' · R\'): Shadar strikes! Mitey jumps in with 5 COUNTER-clockwise hits (starts & ends slashing Right DOWN!): Right Down (1) · Top Right (2) · Right Down (3) · Top Right (4) · Right Down (5)!',
          'Phase 4 — Cast Fireball & Close the Gateway (Clock, Counter · U · R\'): Spin Top Left (Clock!) to blast a giant Fireball spell, then pull Right Down (Counter!) to slam the portal shut — BOOM!',
        ],
        callout: '1-Breath Chant: "Gateway FLIP! 3 Golden Glims (1-2-3)! Mitey\'s 5-hit COUNTER-attack (1-2-3-4-5)! Cast Fireball, close the Gateway!"',
        diagram: 'finish-none',
        cubePreview: {
          label: '0 Solved Sides Trick',
          caption: 'All 4 top middle edges mixed? Cast Oliver\'s Final Battle spell ONCE from anywhere → builds Ding Dong Dell (1 solved side)!',
          state: S8_ZERO,
          highlightCubies: ['0,1,1', '1,1,0', '0,1,-1', '-1,1,0'],
          previewMove: 'R2',
          stageMask: null,
        },
      },
      {
        id: 's8-twice',
        badge: 'Boss Phase 2!',
        title: '3. Not Quite Solved After Try #1? Boss Phase 2!',
        tone: 'green',
        body: 'Half the time, the 3 edges want to cycle the other direction — so after your first battle round, they move 1 step closer! Keep Ding Dong Dell (your solid solved side) in the BACK and cast Oliver\'s Final Battle spell ONE more time → Battle won, 100% SOLVED!',
        cubePreview: {
          label: '100% SOLVED CUBE! 🏆',
          caption: 'Every single sticker on all 6 sides matches! Victory — you solved the 3×3 Rubik\'s Cube!',
          state: createSolvedCube(),
          stageMask: null,
        },
      },
    ],
    doneChecklist: [
      'All 6 sides are 100% solid matching colors — YOU ARE A RUBIK\'S CUBE CHAMPION!! 🏆',
    ],
  },
}
