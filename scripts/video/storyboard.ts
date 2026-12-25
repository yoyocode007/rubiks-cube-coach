import {
  findMovesToWhiteOnTop,
  findMovesToYellowInFront,
  generatePracticeCubeForStage,
} from '../../src/cube/beginnerSolver'
import {
  applyMove,
  applyMoves,
  createSolvedCube,
  findCubieCoordsByColors,
  invertMoves,
  parseMoveSequence,
} from '../../src/cube/cubeModel'
import { COLOR_INFO, type Color, type CubeState, type Move } from '../../src/cube/types'
import { getStageLesson } from '../../src/data/curriculum'
import type { CameraPose, StoryBeat, TopPatternSpec } from './types'

const CAM_DEFAULT: CameraPose = { azimuth: 0.56, elevation: 0.44, radius: 7.5 }
const CAM_TOP: CameraPose = { azimuth: 0.24, elevation: 1.06, radius: 7.7 }
const CAM_BOTTOM: CameraPose = { azimuth: 0.52, elevation: -0.78, radius: 8.0 }
const CAM_BACK: CameraPose = { azimuth: 2.55, elevation: 0.46, radius: 7.7 }
const CAM_FRONT_LOW: CameraPose = { azimuth: 0.36, elevation: 0.32, radius: 7.5 }

function undo(base: CubeState, seq: string): { setup: CubeState; moves: Move[] } {
  const moves = parseMoveSequence(seq)
  return { setup: applyMoves(base, invertMoves(moves)), moves }
}

function buildTopPatternFromState(
  state: CubeState,
  title: string,
  caption: string,
  opts?: {
    ignoreCorners?: boolean
    showYellowSides?: boolean
    showAllSides?: boolean
    badge?: string
  },
): TopPatternSpec {
  const cells: (Color | null)[] = []
  for (let i = 0; i < 9; i++) {
    const isCorner = i === 0 || i === 2 || i === 6 || i === 8
    if (opts?.ignoreCorners && isCorner) {
      cells.push(null)
    } else if (state[i] === 'Y') {
      cells.push('Y')
    } else {
      cells.push(null)
    }
  }
  const pickSide = (indices: [number, number, number]): (Color | null)[] | undefined => {
    if (opts?.showAllSides) return indices.map((idx) => state[idx])
    if (opts?.showYellowSides) {
      const mapped = indices.map((idx) => (state[idx] === 'Y' ? 'Y' : null))
      return mapped.some(Boolean) ? mapped : undefined
    }
    return undefined
  }
  return {
    title,
    caption,
    cells,
    topBars: pickSide([47, 46, 45]),
    bottomBars: pickSide([18, 19, 20]),
    leftBars: pickSide([36, 37, 38]),
    rightBars: pickSide([11, 10, 9]),
    badge: opts?.badge,
  }
}

export function buildStoryboard(): StoryBeat[] {
  const solved = createSolvedCube()
  const daisyDone = generatePracticeCubeForStage(2, 4201)
  const whitePlusTop = generatePracticeCubeForStage(3, 3001)
  const whiteLayerTop = (() => {
    const s4 = generatePracticeCubeForStage(4, 3001)
    return applyMoves(s4, findMovesToWhiteOnTop(s4))
  })()
  const f2lWhiteTop = (() => {
    const s5 = generatePracticeCubeForStage(5, 4001)
    return applyMoves(s5, findMovesToWhiteOnTop(s5))
  })()
  const f2lYellowTop = generatePracticeCubeForStage(5, 4001)
  const yellowPlusBase = generatePracticeCubeForStage(6, 5001)
  const yellowTopBase = generatePracticeCubeForStage(7, 6001)
  const headlightsBase = generatePracticeCubeForStage(8, 7001)

  // Step 1 verified setups
  const s1Road = undo(daisyDone, 'R')
  const s1RoadBlocked = applyMove(s1Road.setup, 'U')
  const s1Bottom = undo(daisyDone, 'F2')
  const s1Median = undo(daisyDone, 'F U R')

  // Step 2 verified setups
  const s2 = getStageLesson(2)
  const s2OnePetal = s2.cases[1] // U' F2
  const s2Matched = applyMove(s2OnePetal.setupState, s2OnePetal.demoMoves[0])
  const s2FrontColorName = COLOR_INFO[s2Matched[22]].name
  const s2PetalColors: [Color, Color] = ['W', s2Matched[22]]
  const s2FlippedReady = applyMove(whitePlusTop, 'x2')

  // Step 3 verified setups
  const s3Right = undo(whiteLayerTop, "D F D' F'")
  const s3RightFarmer = COLOR_INFO[s3Right.setup[22]].name
  const s3RightUnmatched = applyMove(s3Right.setup, "D'")
  const s3Left = undo(whiteLayerTop, "D' F' D F")
  const s3LeftFarmer = COLOR_INFO[s3Left.setup[22]].name
  const s3Bottom = undo(whiteLayerTop, "R' D2 R D D F D' F'")
  const s3Stuck = undo(whiteLayerTop, "R' D' R D D F D' F'")

  // Step 4 verified setups (Keyword = LEFT, Keyword = RIGHT, and Stuck Middle Edge!)
  const s4Left = undo(f2lWhiteTop, "F D' L E' L' U z' y2 D M D' M'")
  const s4TopName = COLOR_INFO[s4Left.setup[4]].name
  const s4LeftName = COLOR_INFO[s4Left.setup[40]].name
  const s4EdgeColors: [Color, Color] = [s4Left.setup[7], s4Left.setup[19]]
  const s4States: CubeState[] = [s4Left.setup]
  for (const mv of s4Left.moves) {
    s4States.push(applyMove(s4States[s4States.length - 1], mv))
  }
  const s4BeforeT = applyMove(s4Left.setup, "F'")

  const s4Right = undo(f2lWhiteTop, "F' D R' E R U' z y2 D' M D M'")
  const s4RightTopName = COLOR_INFO[s4Right.setup[4]].name
  const s4RightSideName = COLOR_INFO[s4Right.setup[13]].name

  const s4StuckSetup = (() => {
    const swapped = applyMoves(f2lYellowTop, parseMoveSequence('R2 U2 R2 U2 R2 U2'))
    const front = applyMoves(swapped, findMovesToYellowInFront(swapped))
    for (const zRot of [[], ['z'], ["z'"], ['z2']] as Move[][]) {
      const cand = applyMoves(front, zRot)
      if (!(cand[5] === cand[4] && cand[10] === cand[13])) return cand
    }
    return front
  })()
  const s4StuckEdgeColors: [Color, Color] = [s4StuckSetup[5], s4StuckSetup[10]]
  const s4StuckEdgeLabel = `${COLOR_INFO[s4StuckSetup[5]].name}-${COLOR_INFO[s4StuckSetup[10]].name}`
  const s4StuckPopMoves = parseMoveSequence("F' D R' E R U' z y2 D' M D M' x")
  const s4StuckStates: CubeState[] = [s4StuckSetup]
  for (const mv of s4StuckPopMoves) {
    s4StuckStates.push(applyMove(s4StuckStates[s4StuckStates.length - 1], mv))
  }

  // Step 5 verified setups (all 3 starting shapes: Boomerang 1x, Flat Bar 2x, Dot 3x)
  const s5Bar = undo(yellowPlusBase, "F U R U' R' F' F U R U' R' F'")
  const s5Boom = undo(yellowPlusBase, "F U R U' R' F'")
  const s5Dot = undo(yellowPlusBase, "F U R U' R' F' U F U R U' R' F' F U R U' R' F'")
  const s5DotAfter1 = applyMoves(s5Dot.setup, parseMoveSequence("F U R U' R' F' U"))

  // Step 6 Ocean Friends from curriculum.ts
  const s6 = getStageLesson(6)
  const s6Fish = s6.cases[0]
  const s6Turtle = s6.cases[1]
  const s6Crab = s6.cases[2]
  const s6Starfish = s6.cases[3]
  const s6FishStates: CubeState[] = [s6Fish.setupState]
  for (const mv of s6Fish.demoMoves) {
    s6FishStates.push(applyMove(s6FishStates[s6FishStates.length - 1], mv))
  }

  const patFish = buildTopPatternFromState(
    s6Fish.setupState,
    '🐟 1. The Fish',
    'Nose Bottom-Left + Fish Food on front-right!',
    { showYellowSides: true, badge: '1 CORNER' },
  )
  const patTurtle = buildTopPatternFromState(
    s6Turtle.setupState,
    '🐢 2. The Turtle',
    'Both Yellow corners in BACK — head faces YOU!',
  )
  const patCrab = buildTopPatternFromState(
    s6Crab.setupState,
    '🦀 3. The Crab',
    'Diagonal claws + Yellow facing YOU on front-left!',
    { showYellowSides: true },
  )
  const patStarfish = buildTopPatternFromState(
    s6Starfish.setupState,
    '⭐ 4. The Starfish',
    'Clean Plus: 2 Yellow stickers on LEFT side!',
    { showYellowSides: true },
  )

  // Step 7 Mario's Pipe verified setup (Aa-Perm: R' F R' B2 R F' R' B2 R2)
  const s7One = undo(headlightsBase, "R' F R' B2 R F' R' B2 R2")
  const s7States: CubeState[] = [s7One.setup]
  for (const mv of s7One.moves) {
    s7States.push(applyMove(s7States[s7States.length - 1], mv))
  }
  const marioMoveLabels = [
    'Mario ↓',
    'Luigi ↓',
    'Toad ↓',
    'BOOM!',
    'Mario ↑',
    'Luigi ↑',
    'Save Toad!',
    'Fix Boom',
    'Flip Pipe!',
  ]

  // Step 8 Oliver's Final Battle verified setup (Ub-Perm: R2 U R U R' U' R' U' R' U R')
  const s8One = undo(solved, "R2 U R U R' U' R' U' R' U R'")
  const s8States: CubeState[] = [s8One.setup]
  for (const mv of s8One.moves) {
    s8States.push(applyMove(s8States[s8States.length - 1], mv))
  }
  const oliverMoveLabels = [
    'Gateway!',
    'Glim 1',
    'Glim 2',
    'Glim 3',
    'Hit 1',
    'Hit 2',
    'Hit 3',
    'Hit 4',
    'Hit 5',
    'Fireball!',
    'Close!',
  ]

  const beats: StoryBeat[] = [
    // =========================================================================
    // INTRO — MEET YOUR CUBE!
    // =========================================================================
    {
      id: 'intro-splash',
      chapterId: 'intro',
      isChapterCard: true,
      chapterBadge: 'CUBE BUDDY MOVIE',
      chapterEmoji: '🏆',
      chapterTitle: "Solve the 3×3 Rubik's Cube!",
      chapterSubtitle: '8 Fun Steps — Stories, Ocean Friends, Mario’s Pipe & Oliver’s Final Battle!',
      theme: 'adventure',
      holdCue: 'Grab your cube and follow along — pause anytime!',
      ttsText:
        "Welcome to Cube Buddy! Today you're going to learn how to solve a three by three Rubik's Cube from start to finish in eight super fun steps!",
      subtitleText:
        "Welcome to **Cube Buddy**! Learn to solve the **3×3 Rubik's Cube** from start to finish in **8 fun steps**!",
      ttsRate: '-1%',
      prePauseSec: 0.35,
      postPauseSec: 0.65,
      cubeState: solved,
      sfxCues: [{ name: 'chapter_chime', delaySec: 0.05, volume: 0.85 }],
      sidebar: { heading: 'Welcome!' },
    },
    {
      id: 'intro-centers',
      chapterId: 'intro',
      chapterBadge: 'BEFORE WE START',
      chapterTitle: 'Meet Your 3 Cube Pieces!',
      theme: 'adventure',
      holdCue: 'Centers NEVER move — they are your home base!',
      ttsText:
        'Before we turn anything, meet the three kinds of pieces on your cube! First, the six Center pieces sit right in the middle of each side. Even if you scramble your cube a hundred times, Centers NEVER move — they only spin in place! Yellow is always across from White.',
      subtitleText:
        '**Centers (6 pieces):** Sit in the middle and **NEVER move**! Yellow is always opposite White.',
      ttsRate: '-5%',
      prePauseSec: 0.25,
      postPauseSec: 0.75,
      cubeState: solved,
      highlightCubies: ['0,1,0', '0,0,1', '1,0,0', '0,-1,0', '0,0,-1', '-1,0,0'],
      cameraFrom: { azimuth: 0.56, elevation: 0.44, radius: 7.5 },
      cameraTo: { azimuth: 0.92, elevation: 0.5, radius: 7.5 },
      callouts: [
        { text: 'CENTERS (1 Sticker) — NEVER MOVE!', emoji: '🎯', xPct: 52, yPct: 14, color: 'gold', pulse: true },
      ],
      sfxCues: [{ name: 'match_sparkle', anchorWord: 'Center', volume: 0.6 }],
      sidebar: {
        heading: 'The 3 Kinds of Cube Pieces',
        bullets: [
          {
            icon: '🎯',
            title: 'Centers (6 pieces · 1 sticker)',
            desc: 'Middle of every side. They **NEVER move**! Yellow is always opposite White.',
            highlight: true,
          },
          {
            icon: '🚗',
            title: 'Edges (12 pieces · 2 stickers)',
            desc: 'Sit between two centers — like the 4 White Cars in Step 1!',
          },
          {
            icon: '🐕',
            title: 'Corners (8 pieces · 3 stickers)',
            desc: 'Sit at the 8 corners — like the 4 Lost Dogs in Step 3!',
          },
        ],
      },
    },
    {
      id: 'intro-edges-corners',
      chapterId: 'intro',
      chapterBadge: 'BEFORE WE START',
      chapterTitle: 'Meet Edges & Corners!',
      theme: 'adventure',
      holdCue: 'Edges have 2 colors · Corners have 3 colors',
      ttsText:
        'Next, look at the Edge pieces — they sit between two centers and have two stickers. And finally, the Corner pieces sit at the eight corners and have three stickers! Knowing the difference between an Edge and a Corner makes every single step super easy.',
      subtitleText:
        '**Edges** have **2 stickers** (between centers). **Corners** have **3 stickers** (at the corners).',
      ttsRate: '-5%',
      prePauseSec: 0.2,
      postPauseSec: 0.7,
      cubeState: solved,
      highlightCubies: ['0,1,1', '1,1,0', '1,0,1', '1,1,1', '-1,1,1'],
      cameraFrom: { azimuth: 0.72, elevation: 0.46, radius: 7.5 },
      cameraTo: { azimuth: 0.56, elevation: 0.44, radius: 7.5 },
      callouts: [
        { text: 'EDGE (2 Stickers)', emoji: '🚗', xPct: 33, yPct: 24, color: 'blue' },
        { text: 'CORNER (3 Stickers)', emoji: '🐕', xPct: 72, yPct: 36, color: 'green' },
      ],
      sidebar: {
        heading: 'The 3 Kinds of Cube Pieces',
        bullets: [
          { icon: '🎯', title: 'Centers (6 pieces · 1 sticker)', desc: 'Middle of every side. They never move!' },
          { icon: '🚗', title: 'Edges (12 pieces · 2 stickers)', desc: 'Sit in the middle of each row — always **2 colors**!', highlight: true },
          { icon: '🐕', title: 'Corners (8 pieces · 3 stickers)', desc: 'Sit at every sharp corner — always **3 colors**!', highlight: true },
        ],
      },
    },
    {
      id: 'intro-arrows',
      chapterId: 'intro',
      chapterBadge: 'HOW TO READ MOVES',
      chapterTitle: 'Arrows & Clockwise Turns!',
      theme: 'adventure',
      holdCue: 'Orange = Outer · Green = Middle · 2 = Flip Twice!',
      ttsText:
        'One quick superpower before Step One! Watch the glowing arrows on our three-D cube: an Orange arrow turns an outer side, a Green arrow slides a middle slice, and whenever you see a number two, just flip that side twice — halfway around! And clockwise simply means spinning like a real wall clock hanging on that side. Ready? Let’s start Step One!',
      subtitleText:
        '**Orange** = Outer side · **Green** = Middle slice · **2** = Flip twice (180°) · **Clockwise** = like a wall clock!',
      ttsRate: '-4%',
      prePauseSec: 0.2,
      postPauseSec: 0.75,
      cubeState: solved,
      moves: [
        { move: 'R', anchorWord: 'Orange', durationSec: 0.9, sfx: 'cube_turn' },
        { move: "R'", anchorWord: 'Green', durationSec: 0.9, sfx: 'cube_turn' },
      ],
      callouts: [
        { text: 'ORANGE = Outer Face', emoji: '🟠', xPct: 28, yPct: 16, color: 'orange' },
        { text: 'GREEN = Middle Slice', emoji: '🟢', xPct: 74, yPct: 16, color: 'green' },
      ],
      sidebar: {
        heading: 'Quick Move & Arrow Key',
        bullets: [
          { icon: '🟠', title: 'Orange Arrow', desc: 'Turn an outer face (Right, Left, Top, Bottom, Front, Back).' },
          { icon: '🟢', title: 'Green Arrow', desc: 'Slide a middle layer (Middle Row or Middle Column).' },
          { icon: '🔄', title: 'Number "2" (Double Turn)', desc: 'Flip that face **TWICE (180°)** — either way works!' },
          { icon: '⏰', title: 'Clockwise vs. Counter', desc: 'Imagine a real wall clock hanging flat on that face!' },
        ],
      },
    },

    // =========================================================================
    // STEP 1 — THE DAISY
    // =========================================================================
    {
      id: 's1-splash',
      chapterId: 'step1',
      isChapterCard: true,
      chapterBadge: 'STEP 1 OF 8',
      chapterEmoji: '🌼',
      chapterTitle: 'The Daisy',
      chapterSubtitle: 'Park 4 White Edge "Cars" around the Yellow House!',
      theme: 'daisy',
      holdCue: 'HOLD: Yellow Center ("Yellow House") on TOP',
      ttsText: 'Step One: The Daisy! Let’s park four White Cars around the Yellow House!',
      subtitleText: '**Step 1: The Daisy** — Park 4 White Cars around the Yellow House!',
      ttsRate: '+1%',
      prePauseSec: 0.3,
      postPauseSec: 0.5,
      cubeState: daisyDone,
      stageMask: 1,
      sfxCues: [{ name: 'chapter_chime', delaySec: 0.05, volume: 0.85 }],
      sidebar: { heading: 'Step 1: The Daisy' },
    },
    {
      id: 's1-concept',
      chapterId: 'step1',
      chapterBadge: 'STEP 1 · CONCEPT',
      chapterTitle: 'The Yellow House & White Cars',
      theme: 'daisy',
      holdCue: 'Yellow House on TOP · Ignore White Corners!',
      ttsText:
        'Hold your cube with the Yellow center on top facing the ceiling — that’s the Yellow House! Your goal is to park the four White edge pieces — your White Cars — right around it so the top looks like a sunny Daisy flower. See how the four corners are grayed out? Completely ignore White corners in Step One — only White edges count!',
      subtitleText:
        'Hold **Yellow Center** on TOP! Park the **4 White Edge "Cars"** around it — **ignore White corners**!',
      ttsRate: '-5%',
      prePauseSec: 0.2,
      postPauseSec: 0.8,
      cubeState: daisyDone,
      stageMask: 1,
      highlightCubies: ['0,1,0', '0,1,1', '1,1,0', '0,1,-1', '-1,1,0'],
      cameraFrom: CAM_DEFAULT,
      cameraTo: CAM_TOP,
      callouts: [
        { text: 'YELLOW HOUSE (Center)', emoji: '🏠', xPct: 50, yPct: 16, color: 'gold', pulse: true },
        { text: '4 WHITE CARS (Edges Only!)', emoji: '🚗', xPct: 50, yPct: 84, color: 'dark' },
      ],
      sidebar: {
        heading: 'What Are We Building?',
        bullets: [
          { icon: '🏠', title: 'Yellow House on TOP', desc: 'Always keep the Yellow center pointing straight up at the ceiling!', highlight: true },
          { icon: '🚗', title: '4 White Cars = 4 White Edges', desc: 'Only look for 2-sticker **White edge** pieces.' },
          { icon: '🙈', title: 'Ignore White Corners!', desc: 'Corners can be any color right now — we fix them in Step 3!' },
        ],
        chantBox: '🌼 Goal: Yellow center + 4 White petals around it!',
      },
    },
    {
      id: 's1-nocrash-road',
      chapterId: 'step1',
      chapterBadge: 'STEP 1 · SPOT #1',
      chapterTitle: 'No Car Crashes + Car on the Road!',
      theme: 'daisy',
      holdCue: 'Golden Rule: Open an empty parking spot on TOP first!',
      ttsText:
        'Now learn the Golden Rule of Step One: No Car Crashes! Look at this White Car driving on the right middle road. Wait — there is already a White petal parked directly above it! If we drove straight up, they would crash! So first, spin ONLY the Top layer to slide an empty parking spot right above our car... now the lane is wide open — drive Right side UP and park!',
      subtitleText:
        '**No Car Crashes!** Spin Top (`U\'`) to open an empty spot above the car, then drive Right UP (`R`)!',
      ttsRate: '-4%',
      prePauseSec: 0.2,
      postPauseSec: 0.85,
      cubeState: s1RoadBlocked,
      stageMask: 1,
      highlightCubies: ['1,0,1', '1,1,0'],
      cameraFrom: CAM_DEFAULT,
      cameraTo: CAM_DEFAULT,
      callouts: [
        { text: 'SPOT BLOCKED! Open it first!', emoji: '🚨', xPct: 68, yPct: 20, color: 'red' },
        { text: 'CAR ON THE ROAD', emoji: '🚗', xPct: 74, yPct: 62, color: 'blue' },
      ],
      sfxCues: [{ name: 'car_honk', anchorWord: 'crash', volume: 0.65 }],
      burstCues: [{ kind: 'honk', anchorWord: 'crash', durationSec: 0.9 }],
      moves: [
        {
          move: "U'",
          anchorWord: 'spin',
          durationSec: 0.9,
          sfx: 'cube_turn',
          highlightBefore: ['1,0,1', '1,1,0'],
          highlightAfter: ['1,0,1'],
          moveTrackIndex: 0,
        },
        {
          move: 'R',
          anchorWord: 'drive',
          durationSec: 0.95,
          sfx: 'car_vroom',
          burst: 'sparkle',
          highlightBefore: ['1,0,1'],
          highlightAfter: ['1,1,0', '0,1,0'],
          moveTrackIndex: 1,
        },
      ],
      sidebar: {
        heading: 'Spot #1: Car on the Side Road',
        bullets: [
          { icon: '🚨', title: 'Golden Rule: No Car Crashes!', desc: 'Check the top spot directly above your car. Spin Top to open an empty space first!', highlight: true },
          { icon: '⬆️', title: 'Drive Straight UP!', desc: 'Once the spot above is empty, drive Right UP (`R`) or Left UP (`L\'`).' },
        ],
        moveTrack: {
          title: 'Open Spot → Park!',
          moves: ["U'", 'R'],
          labels: ['Open Spot', 'Drive UP!'],
          activeIndex: -1,
          completedCount: 0,
        },
      },
    },
    {
      id: 's1-bottom',
      chapterId: 'step1',
      chapterBadge: 'STEP 1 · SPOT #2',
      chapterTitle: 'Teleporting Car (Hiding on Bottom!)',
      theme: 'daisy',
      holdCue: 'Line up open spot on TOP → Flip Front TWICE (180°)!',
      ttsText:
        'Can’t find a White Car on the sides? Peek underneath! Look down on the very bottom — there is a White Car hiding right under the front! Line up an empty parking spot directly above it on top, then flip the Front face TWICE — one hundred eighty degrees — to teleport it straight onto the Daisy!',
      subtitleText:
        'Hiding on the **Bottom**? Open the spot above it, then flip Front **TWICE (`F2`)** to teleport it up!',
      ttsRate: '-4%',
      prePauseSec: 0.2,
      postPauseSec: 0.85,
      cubeState: s1Bottom.setup,
      stageMask: 1,
      highlightCubies: ['0,-1,1'],
      cameraFrom: CAM_BOTTOM,
      cameraTo: CAM_DEFAULT,
      callouts: [
        { text: 'HIDING ON BOTTOM!', emoji: '👀', xPct: 48, yPct: 82, color: 'purple', pulse: true },
      ],
      moves: [
        {
          move: 'F2',
          anchorWord: 'flip',
          durationSec: 1.1,
          sfx: 'teleport_zap',
          burst: 'teleport',
          highlightBefore: ['0,-1,1'],
          highlightAfter: ['0,1,1', '0,1,0'],
          moveTrackIndex: 0,
        },
      ],
      sidebar: {
        heading: 'Spot #2: Hiding on the Bottom',
        bullets: [
          { icon: '👀', title: 'Peek Underneath!', desc: 'Bottom White Cars point straight down at the floor.' },
          { icon: '⚡', title: 'Teleport Flip 180°!', desc: 'Put an empty spot above it on top, then flip Front **TWICE (`F2`)**!', highlight: true },
        ],
        moveTrack: {
          title: 'Bottom Teleport',
          moves: ['F2'],
          labels: ['Teleport 180°!'],
          activeIndex: -1,
          completedCount: 0,
        },
      },
    },
    {
      id: 's1-median',
      chapterId: 'step1',
      chapterBadge: 'STEP 1 · SPOT #3',
      chapterTitle: 'Stuck Sideways in the Median!',
      theme: 'daisy',
      holdCue: 'Front onto road (F) → Open spot (U) → Drive UP (R)!',
      ttsText:
        'What about a sneaky White Car stuck sideways in the median — on the top or bottom middle facing right at you? Super easy! First, turn Front once to put it onto the side road. Second, spin Top to slide an empty spot over so cars do not crash. Third, drive Right side UP — boom! All four White Cars are parked, and your Daisy is complete!',
      subtitleText:
        'Stuck in the **Median**? **Front (`F`)** onto road → **Top (`U`)** open spot → **Right (`R`)** drive UP!',
      ttsRate: '-4%',
      prePauseSec: 0.2,
      postPauseSec: 1.0,
      cubeState: s1Median.setup,
      stageMask: 1,
      highlightCubies: ['0,1,1'],
      cameraFrom: CAM_DEFAULT,
      cameraTo: { azimuth: 0.42, elevation: 0.65, radius: 7.5 },
      callouts: [
        { text: 'STUCK IN MEDIAN (Facing You!)', emoji: '🚧', xPct: 45, yPct: 24, color: 'orange' },
      ],
      moves: [
        {
          move: 'F',
          anchorWord: 'First',
          anchorOffsetSec: 0.4,
          durationSec: 0.9,
          sfx: 'cube_turn',
          highlightBefore: ['0,1,1'],
          highlightAfter: ['1,0,1'],
          moveTrackIndex: 0,
        },
        {
          move: 'U',
          anchorWord: 'Second',
          anchorOffsetSec: 0.4,
          durationSec: 0.9,
          sfx: 'cube_turn',
          highlightBefore: ['1,0,1'],
          highlightAfter: ['1,0,1'],
          moveTrackIndex: 1,
        },
        {
          move: 'R',
          anchorWord: 'Third',
          anchorOffsetSec: 0.4,
          durationSec: 0.95,
          sfx: 'park_ding',
          burst: 'sparkle',
          highlightBefore: ['1,0,1'],
          highlightAfter: ['0,1,0', '0,1,1', '1,1,0', '0,1,-1', '-1,1,0'],
          moveTrackIndex: 2,
        },
      ],
      sfxCues: [{ name: 'step_complete', anchorWord: 'complete', volume: 0.7 }],
      sidebar: {
        heading: 'Spot #3: Stuck in the Median',
        bullets: [
          { icon: '1️⃣', title: 'Onto the Road (F)', desc: 'Turn Front once so the car moves onto the side road.' },
          { icon: '2️⃣', title: 'Open a Top Spot (U)', desc: 'Spin Top so an empty parking spot sits above it.' },
          { icon: '3️⃣', title: 'Drive UP (R)', desc: 'Park your 4th White Car — **Daisy Complete!**', highlight: true },
        ],
        moveTrack: {
          title: 'Median Rescue',
          moves: ['F', 'U', 'R'],
          labels: ['To Road', 'Open Spot', 'Park UP!'],
          activeIndex: -1,
          completedCount: 0,
        },
      },
    },

    // =========================================================================
    // STEP 2 — THE WHITE PLUS
    // =========================================================================
    {
      id: 's2-splash',
      chapterId: 'step2',
      isChapterCard: true,
      chapterBadge: 'STEP 2 OF 8',
      chapterEmoji: '➕',
      chapterTitle: 'The White Plus',
      chapterSubtitle: 'Match each Petal Tip to its Center, then Double Flip 180°!',
      theme: 'plus',
      holdCue: 'HOLD: Start with your 4-Petal Daisy on TOP',
      ttsText: 'Step Two: The White Plus! Match each petal tip, then double flip!',
      subtitleText: '**Step 2: The White Plus** — Match each petal tip, then double flip!',
      ttsRate: '+1%',
      prePauseSec: 0.3,
      postPauseSec: 0.5,
      cubeState: whitePlusTop,
      stageMask: 2,
      sfxCues: [{ name: 'chapter_chime', delaySec: 0.05, volume: 0.85 }],
      sidebar: { heading: 'Step 2: The White Plus' },
    },
    {
      id: 's2-concept-and-flip',
      chapterId: 'step2',
      chapterBadge: 'STEP 2 · PETAL TIPS',
      chapterTitle: 'What Is a "Petal Tip"? Match & Flip!',
      theme: 'plus',
      holdCue: 'Spin ONLY Top to match → Flip Front TWICE (F2)!',
      ttsText:
        `Keep your four-petal Daisy on top! Every White petal has a second color hanging right over the edge — we call that side color its petal tip! Look at our highlighted White-${s2FrontColorName} petal. Spin ONLY the Top layer until its ${s2FrontColorName} tip lines up right above the ${s2FrontColorName} center... MATCH! Now flip that front side TWICE — one hundred eighty degrees — straight down to the bottom!`,
      subtitleText:
        `Spin **ONLY Top** until the **${s2FrontColorName} Petal Tip** matches the **${s2FrontColorName} Center**, then **Double Flip (\`F2\`)**!`,
      ttsRate: '-5%',
      prePauseSec: 0.2,
      postPauseSec: 0.9,
      cubeState: s2OnePetal.setupState,
      stageMask: 2,
      highlightCubies: [...findCubieCoordsByColors(s2OnePetal.setupState, s2PetalColors), '0,0,1'],
      cameraFrom: CAM_DEFAULT,
      cameraTo: CAM_FRONT_LOW,
      callouts: [
        { text: `PETAL TIP (${s2FrontColorName})`, emoji: '✨', xPct: 38, yPct: 24, color: 'blue', pulse: true },
        { text: `${s2FrontColorName.toUpperCase()} CENTER`, emoji: '🎯', xPct: 48, yPct: 58, color: 'dark' },
      ],
      moves: [
        {
          move: s2OnePetal.demoMoves[0],
          anchorWord: 'Spin',
          durationSec: 0.95,
          sfx: 'match_sparkle',
          burst: 'sparkle',
          highlightBefore: [...findCubieCoordsByColors(s2OnePetal.setupState, s2PetalColors), '0,0,1'],
          highlightAfter: ['0,1,1', '0,0,1'],
          moveTrackIndex: 0,
        },
        {
          move: 'F2',
          anchorWord: 'flip',
          durationSec: 1.1,
          sfx: 'double_flip',
          highlightBefore: ['0,1,1', '0,0,1'],
          highlightAfter: ['0,-1,1', '0,0,1'],
          moveTrackIndex: 1,
        },
      ],
      sidebar: {
        heading: 'Match the Tip, Then Double Flip!',
        bullets: [
          { icon: '👀', title: 'Find the Petal Tip', desc: 'Look over the edge at the side color attached to a White petal.', highlight: true },
          { icon: '🔄', title: '1. Spin ONLY Top', desc: 'Line up that petal tip right above its matching center color!' },
          { icon: '⬇️', title: '2. Double Flip (F2 · 180°)', desc: 'Flip that front face TWICE straight down to the White bottom!' },
        ],
        moveTrack: {
          title: 'Repeat for All 4 Petals!',
          moves: [s2OnePetal.demoMoves[0], 'F2'],
          labels: ['Match Tip', 'Flip 180°!'],
          activeIndex: -1,
          completedCount: 0,
        },
        chantBox: '🎶 "Match the Tip, Then Double Flip!" × 4',
      },
    },
    {
      id: 's2-flip-over',
      chapterId: 'step2',
      chapterBadge: 'STEP 2 · DONE!',
      chapterTitle: 'Flip Your Cube Over — White Plus on TOP!',
      theme: 'plus',
      holdCue: 'White Plus on TOP · 2 matching colors on every side!',
      ttsText:
        'Once all four White petals have flipped down to the bottom, flip your ENTIRE cube upside down so White is on top! Admire your work: a bright White Plus on top, and on every single side, the top-middle sticker matches the center right underneath it! You are ready for Step Three!',
      subtitleText:
        'Flip your whole cube over (**White on TOP**)! Check: **White Plus** + **2 matching colors** on all 4 sides!',
      ttsRate: '-4%',
      prePauseSec: 0.2,
      postPauseSec: 0.9,
      cubeState: s2FlippedReady,
      stageMask: 2,
      highlightCubies: ['0,-1,0', '0,-1,1', '1,-1,0', '0,-1,-1', '-1,-1,0'],
      cameraFrom: CAM_DEFAULT,
      cameraTo: { azimuth: 0.56, elevation: 0.54, radius: 7.5 },
      moves: [
        {
          move: 'x2',
          anchorWord: 'ENTIRE',
          durationSec: 1.15,
          sfx: 'cube_whoosh',
          burst: 'sparkle',
          highlightAfter: ['0,1,0', '0,1,1', '1,1,0', '0,1,-1', '-1,1,0', '0,0,1', '1,0,0'],
        },
      ],
      sfxCues: [{ name: 'step_complete', anchorWord: 'Admire', volume: 0.75 }],
      sidebar: {
        heading: 'Step 2 Checklist ✅',
        bullets: [
          { icon: '➕', title: 'White Plus on TOP', desc: 'White center with 4 White edges around it!', highlight: true },
          { icon: '🎨', title: '2-Color Side Matches', desc: 'On all 4 sides, top-middle matches the center right below it!', highlight: true },
          { icon: '💡', title: 'Oops Fix', desc: 'One side doesn’t match? Flip Yellow back on top, flip that petal up (`F2`), re-match, and flip back down!' },
        ],
      },
    },

    // =========================================================================
    // STEP 3 — FIND THE LOST DOGS
    // =========================================================================
    {
      id: 's3-splash',
      chapterId: 'step3',
      isChapterCard: true,
      chapterBadge: 'STEP 3 OF 8',
      chapterEmoji: '🐕',
      chapterTitle: 'Find the Lost Dogs',
      chapterSubtitle: 'Match the Dog’s Tail to its Farmer and walk all 4 Dogs Home!',
      theme: 'dogs',
      holdCue: 'HOLD: White Plus ("Farmhouse") on TOP!',
      ttsText: 'Step Three: Find the Lost Dogs! Welcome to the farm — let’s bring all four Lost Dogs safely home!',
      subtitleText: '**Step 3: Find the Lost Dogs** — Bring all 4 White corners safely home!',
      ttsRate: '+1%',
      prePauseSec: 0.3,
      postPauseSec: 0.5,
      cubeState: whiteLayerTop,
      stageMask: 3,
      sfxCues: [{ name: 'chapter_chime', delaySec: 0.05, volume: 0.85 }, { name: 'dog_bark', anchorWord: 'farm', volume: 0.65 }],
      sidebar: { heading: 'Step 3: Find the Lost Dogs' },
    },
    {
      id: 's3-concept-farm',
      chapterId: 'step3',
      chapterBadge: 'STEP 3 · CONCEPT',
      chapterTitle: 'Meet the Farmhouse, Farmers & Lost Dogs!',
      theme: 'dogs',
      holdCue: 'White Plus on TOP · Look on Bottom Row for Dogs!',
      ttsText:
        'Before we move anything, picture a cozy farm! Your White Plus on top is the Farmhouse on the hill. The four colored middle centers are the Farmers! Now look along the bottom row for a White corner piece — that is a Lost Dog! Every Lost Dog has two side stickers: its White sticker is the dog’s NOSE pointing left or right, and its other side color is the dog’s TAIL!',
      subtitleText:
        '**Farmhouse** = White Plus on TOP · **Farmers** = Centers · **Lost Dog** = White Corner (**White = Nose**, **Side Color = Tail**)!',
      ttsRate: '-5%',
      prePauseSec: 0.2,
      postPauseSec: 0.85,
      cubeState: s3RightUnmatched,
      stageMask: 3,
      highlightCubies: ['0,1,0', '0,0,1', '-1,-1,1'],
      cameraFrom: CAM_DEFAULT,
      cameraTo: CAM_FRONT_LOW,
      callouts: [
        { text: 'FARMHOUSE (White Plus)', emoji: '🏡', xPct: 50, yPct: 14, color: 'green' },
        { text: 'FARMER (Center)', emoji: '👨‍🌾', xPct: 45, yPct: 48, color: 'blue' },
        { text: 'LOST DOG (Bottom Row!)', emoji: '🐕', xPct: 26, yPct: 79, color: 'gold', pulse: true },
      ],
      sfxCues: [{ name: 'dog_bark', anchorWord: 'Dog', volume: 0.6 }],
      sidebar: {
        heading: 'Who Is Who on the Farm?',
        bullets: [
          { icon: '🏡', title: 'Farmhouse = White Plus on TOP', desc: 'Where all 4 Lost Dogs want to come home!' },
          { icon: '👨‍🌾', title: 'Farmers = Colored Centers', desc: 'Green Farmer, Red Farmer, Blue Farmer, Orange Farmer.' },
          { icon: '👃', title: 'Dog’s Nose = WHITE Sticker', desc: 'Check whether the White nose points **RIGHT** or **LEFT**!', highlight: true },
          { icon: '🐕', title: 'Dog’s Tail = Other Side Color', desc: 'Spin ONLY Bottom so the dog’s tail sits right under its matching Farmer!', highlight: true },
        ],
      },
    },
    {
      id: 's3-concept-match-and-why',
      chapterId: 'step3',
      chapterBadge: 'STEP 3 · SETUP',
      chapterTitle: 'Match Tail to Farmer — Why We Hide It First!',
      theme: 'dogs',
      holdCue: 'Spin Bottom so Tail matches Farmer → Check Nose Direction!',
      ttsText:
        `Watch how we line up our Lost Dog! Spin ONLY the Bottom layer until the dog’s ${s3RightFarmer} tail sits right underneath the ${s3RightFarmer} Farmer! Now check its White nose — it is pointing RIGHT! Wait: why can’t the farmer just swing straight down? Because that would bump the dog away! So first, we HIDE the dog to the side!`,
      subtitleText:
        `Spin Bottom so the **${s3RightFarmer} Tail** sits under the **${s3RightFarmer} Farmer** — White Nose points **RIGHT**!`,
      ttsRate: '-5%',
      prePauseSec: 0.2,
      postPauseSec: 0.8,
      cubeState: s3RightUnmatched,
      stageMask: 3,
      highlightCubies: ['-1,-1,1', '0,0,1'],
      cameraFrom: CAM_FRONT_LOW,
      cameraTo: CAM_DEFAULT,
      callouts: [
        { text: `${s3RightFarmer.toUpperCase()} TAIL → UNDER FARMER`, emoji: '🎯', xPct: 38, yPct: 82, color: 'green' },
        { text: 'WHITE NOSE POINTS RIGHT →', emoji: '👃', xPct: 74, yPct: 64, color: 'gold', pulse: true },
      ],
      moves: [
        {
          move: 'D',
          anchorWord: 'Spin',
          durationSec: 0.95,
          sfx: 'match_sparkle',
          burst: 'sparkle',
          highlightBefore: ['-1,-1,1', '0,0,1'],
          highlightAfter: ['1,-1,1', '0,0,1'],
        },
      ],
      sidebar: {
        heading: 'Before Moving: Match Tail & Check Nose!',
        bullets: [
          { icon: '1️⃣', title: 'Match Tail to Farmer', desc: `Spin ONLY Bottom until the **${s3RightFarmer} tail** sits right below the **${s3RightFarmer} center**!`, highlight: true },
          { icon: '2️⃣', title: 'Check the White Nose', desc: 'Does the White sticker point **RIGHT** or **LEFT**?' },
          { icon: '🙈', title: 'Why Hide First?', desc: 'Hiding the dog to the side keeps the farmer from bumping it away!' },
        ],
      },
    },
    {
      id: 's3-walk-right',
      chapterId: 'step3',
      chapterBadge: 'STEP 3 · POINTING RIGHT',
      chapterTitle: 'Lost Dog Pointing RIGHT — 4 Easy Moves!',
      theme: 'dogs',
      holdCue: 'White Nose RIGHT: Hide Right (D) · Farmer Down (F) · Smells (D\') · Home (F\')!',
      ttsText:
        'White nose pointing RIGHT? Let’s walk this dog home in four easy moves! One: Hide the dog to the RIGHT — Bottom Right! Two: Front Farmer comes DOWN — Front Clockwise! Three: Dog comes back to smell the farmer — Bottom Left! Four: Farmer takes the dog HOME to the farmhouse — Front Counter-Clockwise! Good dog!',
      subtitleText:
        '**Pointing RIGHT:** 1. Hide Right (`D`) · 2. Farmer Down (`F`) · 3. Dog Smells (`D\'`) · 4. Go Home (`F\'`)!',
      ttsRate: '-4%',
      prePauseSec: 0.2,
      postPauseSec: 0.9,
      cubeState: s3Right.setup,
      stageMask: 3,
      highlightCubies: ['1,-1,1'],
      cameraFrom: CAM_DEFAULT,
      cameraTo: CAM_DEFAULT,
      moves: [
        { move: 'D', anchorWord: 'One', anchorOffsetSec: 0.3, durationSec: 0.9, sfx: 'cube_turn', highlightBefore: ['1,-1,1'], highlightAfter: ['1,-1,-1'], moveTrackIndex: 0 },
        { move: 'F', anchorWord: 'Two', anchorOffsetSec: 0.3, durationSec: 0.9, sfx: 'cube_turn', highlightBefore: ['1,-1,-1'], highlightAfter: ['1,-1,-1'], moveTrackIndex: 1 },
        { move: "D'", anchorWord: 'Three', anchorOffsetSec: 0.3, durationSec: 0.9, sfx: 'dog_sniff', highlightBefore: ['1,-1,-1'], highlightAfter: ['1,-1,1'], moveTrackIndex: 2 },
        { move: "F'", anchorWord: 'Four', anchorOffsetSec: 0.3, durationSec: 0.95, sfx: 'home_chime', burst: 'sparkle', highlightBefore: ['1,-1,1'], highlightAfter: ['1,1,1', '0,1,0'], moveTrackIndex: 3 },
      ],
      sidebar: {
        heading: 'Walk Home — White Nose RIGHT',
        bullets: [
          { icon: '🙈', title: '1. Hide Right (D)', desc: 'Spin Bottom Right to hide the dog safely.' },
          { icon: '👨‍🌾', title: '2. Farmer Down (F)', desc: 'Front Clockwise brings the empty slot down.' },
          { icon: '🐾', title: '3. Dog Smells Farmer (D\')', desc: 'Spin Bottom Left — dog and farmer pair up!' },
          { icon: '🏡', title: '4. Go Home! (F\')', desc: 'Front Counter-Clockwise lifts the dog straight onto the White roof!', highlight: true },
        ],
        moveTrack: {
          title: 'Lost Dog RIGHT',
          moves: ['D', 'F', "D'", "F'"],
          labels: ['Hide R', 'Down', 'Smells', 'Home!'],
          activeIndex: -1,
          completedCount: 0,
        },
      },
    },
    {
      id: 's3-walk-left',
      chapterId: 'step3',
      chapterBadge: 'STEP 3 · POINTING LEFT',
      chapterTitle: 'Lost Dog Pointing LEFT (Exact Mirror!)',
      theme: 'dogs',
      holdCue: 'White Nose LEFT: Hide Left (D\') · Farmer Down (F\') · Smells (D) · Home (F)!',
      ttsText:
        `What if the dog’s ${s3LeftFarmer} tail matches the ${s3LeftFarmer} Farmer, and its White nose points LEFT instead? Just do the exact mirror! One: Hide LEFT — Bottom Left! Two: Farmer comes DOWN — Front Counter-Clockwise! Three: Dog comes back to smell the farmer — Bottom Right! Four: Go HOME — Front Clockwise! Woof!`,
      subtitleText:
        '**Pointing LEFT (Mirror):** 1. Hide Left (`D\'`) · 2. Farmer Down (`F\'`) · 3. Dog Smells (`D`) · 4. Go Home (`F`)!',
      ttsRate: '-4%',
      prePauseSec: 0.2,
      postPauseSec: 0.85,
      cubeState: s3Left.setup,
      stageMask: 3,
      highlightCubies: ['-1,-1,1'],
      cameraFrom: { azimuth: -0.45, elevation: 0.42, radius: 7.5 },
      cameraTo: { azimuth: -0.45, elevation: 0.42, radius: 7.5 },
      moves: [
        { move: "D'", anchorWord: 'One', anchorOffsetSec: 0.3, durationSec: 0.85, sfx: 'cube_turn', highlightBefore: ['-1,-1,1'], highlightAfter: ['-1,-1,-1'], moveTrackIndex: 0 },
        { move: "F'", anchorWord: 'Two', anchorOffsetSec: 0.3, durationSec: 0.85, sfx: 'cube_turn', highlightBefore: ['-1,-1,-1'], highlightAfter: ['-1,-1,-1'], moveTrackIndex: 1 },
        { move: 'D', anchorWord: 'Three', anchorOffsetSec: 0.3, durationSec: 0.85, sfx: 'dog_sniff', highlightBefore: ['-1,-1,-1'], highlightAfter: ['-1,-1,1'], moveTrackIndex: 2 },
        { move: 'F', anchorWord: 'Four', anchorOffsetSec: 0.3, durationSec: 0.9, sfx: 'dog_bark', burst: 'sparkle', highlightBefore: ['-1,-1,1'], highlightAfter: ['-1,1,1', '0,1,0'], moveTrackIndex: 3 },
      ],
      sidebar: {
        heading: 'Exact Mirror — White Nose LEFT',
        bullets: [
          { icon: '🙈', title: '1. Hide Left (D\')', desc: 'Spin Bottom Left to hide the dog safely.' },
          { icon: '👨‍🌾', title: '2. Farmer Down (F\')', desc: 'Front Counter-Clockwise drops the farmer down.' },
          { icon: '🐾', title: '3. Dog Smells (D)', desc: 'Bottom Right brings the dog right back.' },
          { icon: '🏡', title: '4. Go Home! (F)', desc: 'Front Clockwise carries the dog home!', highlight: true },
        ],
        moveTrack: {
          title: 'Lost Dog LEFT (Mirror)',
          moves: ["D'", "F'", 'D', 'F'],
          labels: ['Hide L', 'Down', 'Smells', 'Home!'],
          activeIndex: -1,
          completedCount: 0,
        },
      },
    },
    {
      id: 's3-tricky-bottom',
      chapterId: 'step3',
      chapterBadge: 'STEP 3 · TRICKY DOG #1',
      chapterTitle: 'Tricky Dog #1: Hiding Flat on the Bottom!',
      theme: 'dogs',
      holdCue: 'Under empty top-right → Right DOWN (R\') · Bottom TWICE (D2) · Right UP (R)!',
      ttsText:
        'Watch out for two tricky dogs! Tricky Dog number one has its White nose pointing straight down at the floor on the very bottom! Spin Bottom so it sits right underneath an empty top-right corner, then pop it to the side: Right Down... Bottom TWICE... Right Up! Now its nose points sideways — ready to walk home!',
      subtitleText:
        '**Hiding on Bottom?** Under empty top-right → **Right Down (`R\'`) · Bottom Twice (`D2`) · Right Up (`R`)**!',
      ttsRate: '-4%',
      prePauseSec: 0.2,
      postPauseSec: 0.85,
      cubeState: s3Bottom.setup,
      stageMask: 3,
      highlightCubies: ['1,-1,1'],
      cameraFrom: CAM_BOTTOM,
      cameraTo: CAM_DEFAULT,
      callouts: [
        { text: 'WHITE POINTING AT FLOOR!', emoji: '⬇️', xPct: 52, yPct: 82, color: 'orange', pulse: true },
      ],
      moves: [
        { move: "R'", anchorWord: 'Right', anchorOcc: 1, durationSec: 0.85, sfx: 'cube_turn', moveTrackIndex: 0 },
        { move: 'D2', anchorWord: 'TWICE', durationSec: 0.95, sfx: 'cube_turn', moveTrackIndex: 1 },
        { move: 'R', anchorWord: 'Up', durationSec: 0.85, sfx: 'match_sparkle', burst: 'sparkle', moveTrackIndex: 2 },
      ],
      sidebar: {
        heading: 'Tricky Dog #1: Flat on Bottom',
        bullets: [
          { icon: '👀', title: 'White Facing the Floor', desc: 'Park it directly below an **empty** top-right corner slot.' },
          { icon: '🚀', title: 'Pop to the Side!', desc: '**Right Down (`R\'`) → Bottom Twice (`D2`) → Right Up (`R`)** keeps your White Plus 100% safe!', highlight: true },
        ],
        moveTrack: {
          title: 'Pop Bottom Dog Out',
          moves: ["R'", 'D2', 'R'],
          labels: ['Right ↓', 'Bot 180°', 'Right ↑'],
          activeIndex: -1,
          completedCount: 0,
        },
      },
    },
    {
      id: 's3-tricky-top',
      chapterId: 'step3',
      chapterBadge: 'STEP 3 · TRICKY DOG #2',
      chapterTitle: 'Tricky Dog #2: Stuck Twisted on Top!',
      theme: 'dogs',
      holdCue: 'Hold front-right → Right DOWN (R\') · Bottom LEFT (D\') · Right UP (R)!',
      ttsText:
        'And Tricky Dog number two is already up on the top row, just twisted sideways! Hold that stuck dog at the front-right and drop it gently to the bottom row: Right Down... Bottom Left... Right Up! Now match its tail and walk it home! Bring all four dogs home, and your whole White roof is solid with matching upside-down Ts on every side!',
      subtitleText:
        '**Twisted on Top?** Hold front-right → **Right Down (`R\'`) · Bottom Left (`D\'`) · Right Up (`R`)**! All 4 home = solid White + T-sides!',
      ttsRate: '-4%',
      prePauseSec: 0.2,
      postPauseSec: 0.9,
      cubeState: s3Stuck.setup,
      stageMask: 3,
      highlightCubies: ['1,1,1'],
      cameraFrom: CAM_DEFAULT,
      cameraTo: CAM_DEFAULT,
      callouts: [
        { text: 'STUCK TWISTED ON TOP!', emoji: '🌀', xPct: 68, yPct: 26, color: 'red', pulse: true },
      ],
      moves: [
        { move: "R'", anchorWord: 'Right', anchorOcc: 1, durationSec: 0.85, sfx: 'cube_turn', highlightBefore: ['1,1,1'], highlightAfter: ['1,-1,1'], moveTrackIndex: 0 },
        { move: "D'", anchorWord: 'Left', durationSec: 0.85, sfx: 'cube_turn', highlightBefore: ['1,-1,1'], highlightAfter: ['-1,-1,1'], moveTrackIndex: 1 },
        { move: 'R', anchorWord: 'Up', durationSec: 0.85, sfx: 'step_complete', burst: 'sparkle', highlightBefore: ['-1,-1,1'], highlightAfter: ['-1,-1,1'], moveTrackIndex: 2 },
      ],
      sidebar: {
        heading: 'Tricky Dog #2: Twisted on Top',
        bullets: [
          { icon: '🌀', title: 'Drop to Layer 3', desc: 'Hold stuck corner at front-right → **Right Down (`R\'`) · Bottom Left (`D\'`) · Right Up (`R`)**!', highlight: true },
          { icon: '✅', title: 'Step 3 Complete!', desc: 'All 9 Whites on TOP + upside-down **"T"** on all 4 sides!' },
        ],
        moveTrack: {
          title: 'Drop Twisted Top Dog',
          moves: ["R'", "D'", 'R'],
          labels: ['Right ↓', 'Bot L', 'Right ↑'],
          activeIndex: -1,
          completedCount: 0,
        },
      },
    },

    // =========================================================================
    // STEP 4 — ABC'S: DELICIOUS SANDWICH! (Unhurried, Rotating Whites & Stuck Case!)
    // =========================================================================
    {
      id: 's4-splash',
      chapterId: 'step4',
      isChapterCard: true,
      chapterBadge: 'STEP 4 OF 8',
      chapterEmoji: '🥪',
      chapterTitle: "ABC's — Delicious Sandwich!",
      chapterSubtitle: 'Solve the Middle Layer with A · B · C · D · E · F!',
      theme: 'abc',
      holdCue: 'HOLD: Yellow in FRONT · Solved White in BACK!',
      ttsText: "Step Four: The A B C's — The Delicious Sandwich! Time to solve the entire middle layer!",
      subtitleText: "**Step 4: ABC's — Delicious Sandwich!** Solve the Middle Layer!",
      ttsRate: '+1%',
      prePauseSec: 0.3,
      postPauseSec: 0.55,
      cubeState: f2lYellowTop,
      stageMask: 4,
      sfxCues: [{ name: 'chapter_chime', delaySec: 0.05, volume: 0.85 }],
      sidebar: { heading: "Step 4: ABC's" },
    },
    {
      id: 's4-concept-hold',
      chapterId: 'step4',
      chapterBadge: 'STEP 4 · SETUP 1',
      chapterTitle: 'Hold Yellow in FRONT & Skip Yellow Edges!',
      theme: 'abc',
      holdCue: 'Yellow in FRONT · Solved White in BACK!',
      ttsText:
        'First, turn your whole cube so the Yellow center faces right at you in front, and your solved White side sits safely in the back! Now look ONLY at the four edge pieces touching the Yellow center — top, bottom, left, and right. Check both colors on each edge, and pick one with NO Yellow on either sticker! Why? Because any edge with Yellow belongs on the Yellow layer later — edges with no Yellow belong in our middle layer right now!',
      subtitleText:
        'Hold **Yellow FRONT** & **White BACK**! Look at the 4 front edges and pick one with **NO Yellow** on either sticker!',
      ttsRate: '-6%',
      prePauseSec: 0.25,
      postPauseSec: 0.9,
      cubeState: s4BeforeT,
      stageMask: null,
      highlightCubies: [...findCubieCoordsByColors(s4BeforeT, s4EdgeColors), '0,0,1'],
      cameraFrom: { azimuth: 1.35, elevation: 0.42, radius: 8.1 },
      cameraTo: { azimuth: 0.35, elevation: 0.42, radius: 8.1 },
      callouts: [
        { text: 'YELLOW IN FRONT · WHITE IN BACK!', emoji: '🟡', xPct: 50, yPct: 7.5, color: 'gold' },
        { text: 'PICK A NO-YELLOW FRONT EDGE!', emoji: '🎯', xPct: 48, yPct: 92.5, color: 'orange', pulse: true },
      ],
      sidebar: {
        heading: 'Setup 1: Hold & Spot a Good Edge',
        bullets: [
          { icon: '🟡', title: 'Yellow FRONT · White BACK', desc: 'Your finished White layer sits safely behind the cube.' },
          { icon: '🔍', title: 'Check the 4 Front Edges', desc: 'Look at Top, Bottom, Left, and Right around the Yellow center (ignore corners!).', highlight: true },
          { icon: '🚫', title: 'Skip Any Edge With Yellow!', desc: 'Yellow edges wait until Step 5 — pick an edge with **NO Yellow** at all!', highlight: true },
        ],
      },
    },
    {
      id: 's4-concept-t-keyword',
      chapterId: 'step4',
      chapterBadge: 'STEP 4 · SETUP 2',
      chapterTitle: 'Make a Big "T" & Find Your Secret Keyword!',
      theme: 'abc',
      holdCue: 'Spin Front → Big "T" → Tip = LEFT or RIGHT!',
      ttsText:
        `Once you spot a front edge with no Yellow, spin ONLY the Front face until its top color lines up with the matching ${s4TopName} top center — making a giant ${s4TopName} T on top! Now peek at its other sticker — the front tip right above the Yellow center! It is ${s4LeftName}! Check your Left and Right centers: the ${s4LeftName} center is on the LEFT, so our Secret Keyword is LEFT!`,
      subtitleText:
        `Spin Front to make a **Big "${s4TopName} T"** on top → front tip (**${s4LeftName}**) matches **LEFT** center → **Keyword = LEFT**!`,
      ttsRate: '-6%',
      prePauseSec: 0.2,
      postPauseSec: 0.95,
      cubeState: s4BeforeT,
      stageMask: 4,
      highlightCubies: [...findCubieCoordsByColors(s4BeforeT, s4EdgeColors), '0,1,0'],
      cameraFrom: CAM_DEFAULT,
      cameraTo: { azimuth: -0.34, elevation: 0.54, radius: 8.1 },
      callouts: [
        { text: `BIG "${s4TopName.toUpperCase()} T" ON TOP!`, emoji: '🔤', xPct: 50, yPct: 7.5, color: 'orange', pulse: true },
        { text: `FRONT TIP (${s4LeftName}) = KEYWORD LEFT!`, emoji: '🔑', xPct: 48, yPct: 92.5, color: 'blue', pulse: true },
      ],
      moves: [
        {
          move: 'F',
          anchorWord: 'spin',
          durationSec: 1.0,
          sfx: 'match_sparkle',
          burst: 'sparkle',
          highlightBefore: findCubieCoordsByColors(s4BeforeT, s4EdgeColors),
          highlightAfter: ['0,1,1', '0,1,0', '-1,0,0'],
        },
      ],
      sidebar: {
        heading: 'Setup 2: Big "T" + Secret Keyword',
        bullets: [
          { icon: '🔤', title: '1. Spin Front → Make a Big "T"', desc: `Line up the **${s4TopName}** sticker with the **${s4TopName}** top center!`, highlight: true },
          { icon: '🔑', title: '2. Read Your Front Tip', desc: `Front tip is **${s4LeftName}** → check Left & Right centers → matches **LEFT**!`, highlight: true },
          { icon: '💡', title: 'Remember Your Keyword!', desc: 'Every move in A-B-C-D-E uses your Keyword (**LEFT** here, or **RIGHT** if it matched the Right center!).' },
        ],
      },
    },
    {
      id: 's4-abcde',
      chapterId: 'step4',
      chapterBadge: 'STEP 4 · PART 1',
      chapterTitle: 'A · B · C · D (Delicious Sandwich!) · E',
      theme: 'abc',
      holdCue: 'Keyword = LEFT: Away · Bottom · Column · Sandwich · Up!',
      ttsText:
        'Now let’s go nice and slow through A, B, C, D, E using our keyword Left! Letter A — Away! Spin Front clockwise so the top edge swings away from Left. Letter B — Bottom! Spin the Bottom row to the Left. Letter C — Column! Pull the Left column straight down toward you. Letter D — Delicious Sandwich! Watch the glowing Green arrow slide the middle horizontal row to the Left, like yummy filling in a sandwich! And Letter E — Everything back up! Push the Left column straight back up!',
      subtitleText:
        '**A** Away (`F`) · **B** Bottom L (`D\'`) · **C** Left Down (`L`) · **D** **Delicious Sandwich (`E\'`)** · **E** Left Up (`L\'`)!',
      ttsRate: '-6%',
      prePauseSec: 0.25,
      postPauseSec: 1.0,
      cubeState: s4States[0],
      stageMask: 4,
      highlightCubies: findCubieCoordsByColors(s4States[0], s4EdgeColors),
      cameraFrom: CAM_DEFAULT,
      cameraTo: CAM_FRONT_LOW,
      moves: [
        { move: 'F', anchorWord: 'Away', anchorOcc: 1, durationSec: 0.95, sfx: 'abc_chime', highlightAfter: findCubieCoordsByColors(s4States[1], s4EdgeColors), moveTrackIndex: 0 },
        { move: "D'", anchorWord: 'Bottom', anchorOcc: 1, durationSec: 0.95, sfx: 'abc_chime', highlightAfter: findCubieCoordsByColors(s4States[2], s4EdgeColors), moveTrackIndex: 1 },
        { move: 'L', anchorWord: 'Column', anchorOcc: 1, durationSec: 0.95, sfx: 'abc_chime', highlightAfter: findCubieCoordsByColors(s4States[3], s4EdgeColors), moveTrackIndex: 2 },
        { move: "E'", anchorWord: 'Sandwich', anchorOcc: 1, durationSec: 1.15, sfx: 'sandwich_crunch', burst: 'sandwich', highlightAfter: findCubieCoordsByColors(s4States[4], s4EdgeColors), moveTrackIndex: 3 },
        { move: "L'", anchorWord: 'Everything', anchorOcc: 1, durationSec: 1.0, sfx: 'match_sparkle', burst: 'sparkle', highlightAfter: findCubieCoordsByColors(s4States[5], s4EdgeColors), moveTrackIndex: 4 },
      ],
      sidebar: {
        heading: 'Part 1: A – B – C – D – E (LEFT)',
        bullets: [
          { icon: '🅰️', title: 'A — Away (F)', desc: 'Swing top edge AWAY from Left.' },
          { icon: '🅱️', title: 'B — Bottom (D\')', desc: 'Spin Bottom row toward LEFT.' },
          { icon: '⬇️', title: 'C — Column Down (L)', desc: 'Pull LEFT column DOWN toward you.' },
          { icon: '🥪', title: 'D — Delicious Sandwich! (E\')', desc: 'Slide the **MIDDLE horizontal row** LEFT (Green Arrow)!', highlight: true },
          { icon: '⬆️', title: 'E — Everything Up! (L\')', desc: 'Push LEFT column back UP!' },
        ],
        moveTrack: {
          title: 'A · B · C · D · E',
          moves: ['F', "D'", 'L', "E'", "L'"],
          labels: ['A Away', 'B Bot', 'C Down', 'D Sandw', 'E Up'],
          activeIndex: -1,
          completedCount: 0,
        },
      },
    },
    {
      id: 's4-fix-spot-whites',
      chapterId: 'step4',
      chapterBadge: 'STEP 4 · PART 2 (F)',
      chapterTitle: 'F — Look Where Your 9 Whites Spread Out!',
      theme: 'abc',
      holdCue: '5 Right + 3 Back-Top + 1 Lonely = 9 Whites!',
      ttsText:
        'Awesome — our middle edge is in place! Now it is time for Letter F: Fix Your Whites! Wait — where did all nine White stickers go? Let’s rotate around the cube so you can see every single one! Over here on the Right side, count them — there is a big group of FIVE Whites! Now keep turning to the Back side: look along the top row — there are THREE Whites sitting right at the top, plus ONE lonely White hiding right behind them! Five, plus three, plus one makes all nine Whites!',
      subtitleText:
        'Look around the cube: **5 Whites on the Right** + **3 Whites on Back-Top** + **1 Lonely White** = all **9 Whites**!',
      ttsRate: '-6%',
      prePauseSec: 0.25,
      postPauseSec: 1.0,
      cubeState: s4States[5],
      stageMask: null,
      highlightCubies: [
        '1,0,1',
        '1,0,0',
        '1,-1,1',
        '1,-1,0',
        '1,-1,-1',
        '1,1,-1',
        '0,1,-1',
        '-1,1,-1',
        '-1,0,-1',
      ],
      cameraFrom: { azimuth: 0.65, elevation: 0.36, radius: 8.2 },
      cameraTo: { azimuth: 2.48, elevation: 0.42, radius: 8.2 },
      callouts: [
        { text: '5 WHITES ON RIGHT SIDE!', emoji: '🖐️', xPct: 36, yPct: 92.5, color: 'green', pulse: true },
        { text: '3 WHITES ON BACK-TOP + 1 LONELY!', emoji: '👀', xPct: 55, yPct: 7.5, color: 'gold', pulse: true },
      ],
      sfxCues: [{ name: 'match_sparkle', anchorWord: 'five', volume: 0.55 }],
      sidebar: {
        heading: 'Where Did All 9 Whites Go?',
        bullets: [
          { icon: '🖐️', title: '5 Whites on the Right Face', desc: 'Sitting together in the middle and bottom of the Right side!', highlight: true },
          { icon: '3️⃣', title: '3 Whites Along the Top Row (Back)', desc: 'Just 1 Top spin away from joining the 5 Whites!', highlight: true },
          { icon: '1️⃣', title: '1 Lonely White on the Back', desc: 'We will bring this last White home right after merging 3 + 5 = 8!' },
        ],
        tipBox: '💡 Watch how rotating the cube makes all **5 + 3 + 1 = 9 Whites** super easy to spot!',
      },
    },
    {
      id: 's4-fix-merge-roll',
      chapterId: 'step4',
      chapterBadge: 'STEP 4 · F (1 OF 2)',
      chapterTitle: 'Merge 3 + 5 = 8 Whites & Roll Them to TOP!',
      theme: 'abc',
      holdCue: 'Top (U) → 8 Whites → Roll TOP (gap front)!',
      ttsText:
        'Watch how smoothly we join them together! First, spin ONLY the Top layer toward your keyword Left — watch those three Whites glide right over and snap onto the five Whites! Boom — now you have a big block of EIGHT Whites on one side! Next, roll your whole cube so those eight Whites sit flat on TOP... and turn the cube around so the ONE missing empty spot faces straight toward you in front! Look right underneath that empty spot on the front bottom — there is our lonely ninth White!',
      subtitleText:
        '1. Spin Top (`U`) → **3 + 5 = 8 Whites!** · 2. Roll **8 Whites to TOP** with the **1 empty gap in FRONT**!',
      ttsRate: '-6%',
      prePauseSec: 0.25,
      postPauseSec: 1.0,
      cubeState: s4States[5],
      stageMask: null,
      highlightCubies: ['1,1,-1', '0,1,-1', '-1,1,-1', '1,0,0', '1,0,1', '1,-1,0'],
      cameraFrom: { azimuth: 2.15, elevation: 0.44, radius: 8.2 },
      cameraTo: { azimuth: 0.48, elevation: 0.48, radius: 8.2 },
      callouts: [
        { text: '3 + 5 = 8 WHITES!', emoji: '🧩', xPct: 50, yPct: 7.5, color: 'green', pulse: true },
        { text: 'ROLL 8 WHITES TO TOP · GAP IN FRONT!', emoji: '🔄', xPct: 50, yPct: 92.5, color: 'gold' },
      ],
      moves: [
        {
          move: 'U',
          anchorWord: 'watch',
          anchorOcc: 2,
          durationSec: 1.45,
          sfx: 'match_sparkle',
          burst: 'sparkle',
          highlightBefore: ['1,1,-1', '0,1,-1', '-1,1,-1', '1,0,0', '1,0,1', '1,-1,0', '1,-1,1', '1,-1,-1'],
          highlightAfter: ['1,1,1', '1,1,0', '1,1,-1', '1,0,1', '1,0,0', '1,-1,1', '1,-1,0', '1,-1,-1'],
          moveTrackIndex: 0,
        },
        {
          move: "z'",
          anchorWord: 'roll',
          durationSec: 1.25,
          sfx: 'cube_whoosh',
          highlightAfter: ['0,1,0', '1,1,1', '0,1,1', '-1,1,1', '1,1,0', '-1,1,0', '1,1,-1', '-1,1,-1'],
          moveTrackIndex: 1,
        },
        {
          move: 'y2',
          anchorWord: 'turn',
          durationSec: 1.35,
          sfx: 'cube_whoosh',
          highlightAfter: ['0,1,0', '0,1,1', '0,-1,1'],
          moveTrackIndex: 2,
        },
      ],
      sidebar: {
        heading: 'F Part 1: Make 8 & Roll to TOP',
        bullets: [
          { icon: '➕', title: '1. Spin Top Left (U)', desc: 'Watch the **3 Whites** slide over and join the **5 Whites** → **8 Whites**!', highlight: true },
          { icon: '🔄', title: '2. Roll 8 Whites to TOP', desc: 'Hold all 8 Whites flat on the top face!' },
          { icon: '👀', title: '3. Put the 1 Empty Gap in FRONT', desc: 'Turn the cube so the missing slot faces you — the lonely 9th White sits right below it on front-bottom!', highlight: true },
        ],
        moveTrack: {
          title: 'F Part 1: Setup All 8 Whites',
          moves: ['U', "z'", 'y2'],
          labels: ['3+5=8!', 'Roll TOP', 'Gap Front'],
          activeIndex: -1,
          completedCount: 0,
        },
      },
    },
    {
      id: 's4-fix-reunite',
      chapterId: 'step4',
      chapterBadge: 'STEP 4 · F (2 OF 2)',
      chapterTitle: 'Bring Home the Lonely 9th White! (D · M · D\' · M\')',
      theme: 'abc',
      holdCue: 'Hide (D) · Mid Down (M) · Back (D\') · Mid Up (M\')',
      ttsText:
        'Now let’s bring that lonely ninth White straight up into the empty front gap! Four super easy moves: One — Hide the lonely White away to the Right, Bottom Right! Two — Watch the glowing Green arrow and pull the Middle vertical column straight DOWN! Three — Slide that lonely White back to the middle, Bottom Left! Four — Push the Middle vertical column right back UP! Look at the top: all NINE Whites are 100 percent reunited, and our middle edge is solved!',
      subtitleText:
        '1. **Hide (`D`)** · 2. **Middle Down (`M`)** · 3. **Bring Back (`D\'`)** · 4. **Middle Up (`M\'`)** → All **9 Whites Reunited!**',
      ttsRate: '-6%',
      prePauseSec: 0.25,
      postPauseSec: 1.0,
      cubeState: s4States[8],
      stageMask: null,
      highlightCubies: ['0,-1,1', '0,1,1', '0,1,0'],
      cameraFrom: { azimuth: 0.48, elevation: 0.50, radius: 8.1 },
      cameraTo: { azimuth: 0.56, elevation: 0.56, radius: 8.1 },
      callouts: [
        { text: '1 EMPTY GAP IN FRONT!', emoji: '🧩', xPct: 50, yPct: 7.5, color: 'orange' },
        { text: 'LONELY 9TH WHITE HERE!', emoji: '⭐', xPct: 48, yPct: 92.5, color: 'green', pulse: true },
      ],
      moves: [
        { move: 'D', anchorWord: 'Hide', durationSec: 1.0, sfx: 'cube_turn', highlightBefore: ['0,-1,1'], highlightAfter: ['1,-1,0'], moveTrackIndex: 0 },
        { move: 'M', anchorWord: 'pull', durationSec: 1.15, sfx: 'cube_turn', highlightBefore: ['1,-1,0', '0,1,0'], highlightAfter: ['1,-1,0', '0,0,1'], moveTrackIndex: 1 },
        { move: "D'", anchorWord: 'Slide', durationSec: 1.0, sfx: 'cube_turn', highlightBefore: ['1,-1,0'], highlightAfter: ['0,-1,1'], moveTrackIndex: 2 },
        { move: "M'", anchorWord: 'Push', durationSec: 1.15, sfx: 'whites_reunite', burst: 'sparkle', highlightBefore: ['0,-1,1'], highlightAfter: ['0,1,0', '0,1,1', '1,1,1', '-1,1,1', '1,1,0', '-1,1,0', '0,1,-1', '1,1,-1', '-1,1,-1'], moveTrackIndex: 3 },
      ],
      sidebar: {
        heading: 'F Part 2: Reunite the 9th White!',
        bullets: [
          { icon: '🙈', title: '1. Hide Lonely White (D)', desc: 'Spin Bottom Right so the middle column won’t knock it away.' },
          { icon: '🟢', title: '2. Middle Column DOWN (M)', desc: 'Pull the center vertical slice DOWN (Green Arrow)!', highlight: true },
          { icon: '↩️', title: '3. Bring Back (D\')', desc: 'Spin Bottom Left — lonely White snaps into the White strip!' },
          { icon: '⬆️', title: '4. Middle Column UP (M\')', desc: 'Push the middle column UP — **ALL 9 WHITES REUNITED!**', highlight: true },
        ],
        moveTrack: {
          title: 'Reunite the 9th White',
          moves: ['D', 'M', "D'", "M'"],
          labels: ['Hide', 'Mid ↓', 'Back', 'Mid ↑!'],
          activeIndex: -1,
          completedCount: 0,
        },
      },
    },
    {
      id: 's4-right-mirror',
      chapterId: 'step4',
      chapterBadge: 'STEP 4 · MIRROR',
      chapterTitle: 'Keyword = RIGHT (Exact Mirror of LEFT!)',
      theme: 'abc',
      holdCue: 'Front tip matches RIGHT? Mirror everything!',
      ttsText:
        `What if you make a Big ${s4RightTopName} T on top, and the front tip is ${s4RightSideName} — matching the RIGHT center instead of the Left? Then your Secret Keyword is RIGHT! Simply run the exact mirror: Away goes Left, Bottom goes Right, Right column goes down, Delicious Sandwich goes Right, Right column goes up — and Fix Your Whites merges with Top Right and hides to the Left!`,
      subtitleText:
        `**Keyword = RIGHT (Exact Mirror):** Away (\`F'\`) · Bot R (\`D\`) · Right Dn (\`R'\`) · Sandwich (\`E\`) · Right Up (\`R\`) · Fix Whites (\`U'\` → \`D' M D M'\`)!`,
      ttsRate: '-5%',
      prePauseSec: 0.25,
      postPauseSec: 0.9,
      cubeState: s4Right.setup,
      stageMask: 4,
      highlightCubies: ['0,1,1', '0,1,0', '1,0,0'],
      cameraFrom: { azimuth: 0.42, elevation: 0.48, radius: 8.1 },
      cameraTo: { azimuth: 0.68, elevation: 0.46, radius: 8.1 },
      callouts: [
        { text: `BIG "${s4RightTopName.toUpperCase()} T" ON TOP!`, emoji: '🔤', xPct: 48, yPct: 7.5, color: 'orange' },
        { text: `FRONT TIP (${s4RightSideName}) = KEYWORD RIGHT!`, emoji: '➡️', xPct: 54, yPct: 92.5, color: 'blue', pulse: true },
      ],
      sidebar: {
        heading: 'Keyword = RIGHT (Exact Mirror)',
        bullets: [
          { icon: '🅰️', title: 'A–E (All Mirrored RIGHT!)', desc: 'A Away (`F\'`) · B Bot R (`D`) · C Right Dn (`R\'`) · D Sandwich (`E`) · E Right Up (`R`).', highlight: true },
          { icon: '🧩', title: 'F — Fix Your Whites (Mirror)', desc: 'Merge 3+5=8 (`U\'`) → Roll 8 Whites TOP (gap front) → **Hide L (`D\'`) · Mid Down (`M`) · Back R (`D`) · Mid Up (`M\'`)**!', highlight: true },
        ],
        moveTrack: {
          title: 'Keyword = RIGHT',
          moves: ["F'", 'D', "R'", 'E', 'R'],
          labels: ['A Away', 'B Bot R', 'C R ↓', 'D Sandw', 'E R ↑'],
          activeIndex: -1,
          completedCount: 0,
        },
      },
    },
    {
      id: 's4-stuck-concept',
      chapterId: 'step4',
      chapterBadge: 'STEP 4 · EDGE CASE!',
      chapterTitle: 'Uh-Oh! What If ALL 4 Front Edges Have Yellow?!',
      theme: 'abc',
      holdCue: 'All 4 front edges Yellow → Edge trapped!',
      ttsText:
        `Hold on — here is a super important edge case! What if you check both stickers on all four front edges around Yellow, and EVERY SINGLE ONE of them has Yellow on it? Look as we turn the cube: Yellow-Red on top, Green-Yellow on the left, Orange-Yellow on the right, and Yellow-Blue on the bottom! Not a single non-Yellow edge left in front! Why did that happen? Look up here at the top-right middle slot — our ${s4StuckEdgeLabel} edge is trapped inside the middle layer in the wrong spot!`,
      subtitleText:
        '**All 4 front edges have Yellow?!** That means a middle edge (like **' + s4StuckEdgeLabel + '**) is **trapped** in the middle layer!',
      ttsRate: '-6%',
      prePauseSec: 0.25,
      postPauseSec: 0.95,
      cubeState: s4StuckSetup,
      stageMask: null,
      highlightCubies: ['0,1,1', '-1,0,1', '1,0,1', '0,-1,1', '1,1,0'],
      cameraFrom: { azimuth: -0.52, elevation: 0.34, radius: 8.2 },
      cameraTo: { azimuth: 0.78, elevation: 0.50, radius: 8.2 },
      callouts: [
        { text: 'ALL 4 FRONT EDGES HAVE YELLOW! ⚠️', emoji: '🟡', xPct: 48, yPct: 92.5, color: 'red', pulse: true },
        { text: `TRAPPED ${s4StuckEdgeLabel.toUpperCase()} EDGE HERE!`, emoji: '🔒', xPct: 56, yPct: 7.5, color: 'purple', pulse: true },
      ],
      sfxCues: [{ name: 'car_honk', anchorWord: 'EVERY', volume: 0.5 }],
      sidebar: {
        heading: 'Edge Case: Only Yellow Edges in Front!',
        bullets: [
          { icon: '⚠️', title: 'All 4 Front Edges Have Yellow!', desc: 'Top, Left, Right, and Bottom around Yellow all contain Yellow — so you can’t make a Big "T" yet!', highlight: true },
          { icon: '🔒', title: 'Spot the Trapped Middle Edge', desc: `Look around the middle ring: the **${s4StuckEdgeLabel}** edge is stuck in the wrong spot (or flipped backwards)!`, highlight: true },
          { icon: '🔓', title: 'Easy Fix Coming Next!', desc: 'Put the trapped edge at **top-right** and run **ABC’s RIGHT** once to pop it straight out!' },
        ],
      },
    },
    {
      id: 's4-stuck-pop',
      chapterId: 'step4',
      chapterBadge: 'STEP 4 · EDGE CASE FIX',
      chapterTitle: 'Pop the Trapped Edge Out With ABC’s RIGHT!',
      theme: 'abc',
      holdCue: 'Trapped edge Top-Right → ABC’s RIGHT once!',
      ttsText:
        `Watch how easily we pop that trapped ${s4StuckEdgeLabel} edge free! Put it right here at the top-right slot, and simply run A, B, C, D, E, F RIGHT once — pretending a Yellow edge goes into that slot! Watch the glowing ${s4StuckEdgeLabel} piece as we do Away, Bottom, Right Down — there it drops out! — Delicious Sandwich, Right Up, and Fix Your Whites: merge three plus five, roll to top, and reunite that ninth White! Now tilt Yellow back to the front... POP!! Look right there on the front-left: our ${s4StuckEdgeLabel} edge popped straight out onto the Yellow front, ready to make a Big T!`,
      subtitleText:
        `Run **ABC's RIGHT** once on the top-right stuck slot → **${s4StuckEdgeLabel}** pops straight out onto the **Yellow front**! 🎉`,
      ttsRate: '-5%',
      prePauseSec: 0.25,
      postPauseSec: 1.05,
      cubeState: s4StuckSetup,
      stageMask: null,
      highlightCubies: ['1,1,0'],
      cameraFrom: CAM_DEFAULT,
      cameraTo: { azimuth: -0.35, elevation: 0.42, radius: 8.1 },
      callouts: [
        { text: `WATCH THE ${s4StuckEdgeLabel.toUpperCase()} EDGE POP FREE!`, emoji: '🔓', xPct: 50, yPct: 7.5, color: 'green', pulse: true },
      ],
      moves: [
        { move: "F'", anchorWord: 'Away', durationSec: 0.65, sfx: 'cube_turn', highlightAfter: findCubieCoordsByColors(s4StuckStates[1], s4StuckEdgeColors), moveTrackIndex: 0 },
        { move: 'D', anchorWord: 'Bottom', durationSec: 0.65, sfx: 'cube_turn', highlightAfter: findCubieCoordsByColors(s4StuckStates[2], s4StuckEdgeColors), moveTrackIndex: 1 },
        { move: "R'", anchorWord: 'Down', durationSec: 0.72, sfx: 'cube_turn', highlightAfter: findCubieCoordsByColors(s4StuckStates[3], s4StuckEdgeColors), moveTrackIndex: 2 },
        { move: 'E', anchorWord: 'Sandwich', durationSec: 0.75, sfx: 'sandwich_crunch', burst: 'sandwich', highlightAfter: findCubieCoordsByColors(s4StuckStates[4], s4StuckEdgeColors), moveTrackIndex: 3 },
        { move: 'R', anchorWord: 'Up', durationSec: 0.7, sfx: 'cube_turn', highlightAfter: findCubieCoordsByColors(s4StuckStates[5], s4StuckEdgeColors), moveTrackIndex: 4 },
        { move: "U'", anchorWord: 'merge', durationSec: 0.62, sfx: 'cube_turn', highlightAfter: findCubieCoordsByColors(s4StuckStates[6], s4StuckEdgeColors), moveTrackIndex: 5 },
        { move: 'z', anchorWord: 'roll', durationSec: 0.62, sfx: 'cube_whoosh', highlightAfter: findCubieCoordsByColors(s4StuckStates[7], s4StuckEdgeColors) },
        { move: 'y2', anchorWord: 'roll', anchorOffsetSec: 0.7, durationSec: 0.62, sfx: 'cube_whoosh', highlightAfter: findCubieCoordsByColors(s4StuckStates[8], s4StuckEdgeColors) },
        { move: "D'", anchorWord: 'reunite', durationSec: 0.55, sfx: 'cube_turn', highlightAfter: findCubieCoordsByColors(s4StuckStates[9], s4StuckEdgeColors) },
        { move: 'M', anchorWord: 'reunite', anchorOffsetSec: 0.62, durationSec: 0.58, sfx: 'cube_turn', highlightAfter: findCubieCoordsByColors(s4StuckStates[10], s4StuckEdgeColors) },
        { move: 'D', anchorWord: 'reunite', anchorOffsetSec: 1.28, durationSec: 0.55, sfx: 'cube_turn', highlightAfter: findCubieCoordsByColors(s4StuckStates[11], s4StuckEdgeColors) },
        { move: "M'", anchorWord: 'reunite', anchorOffsetSec: 1.9, durationSec: 0.62, sfx: 'whites_reunite', highlightAfter: findCubieCoordsByColors(s4StuckStates[12], s4StuckEdgeColors) },
        { move: 'x', anchorWord: 'tilt', durationSec: 0.9, sfx: 'match_sparkle', burst: 'sparkle', highlightAfter: findCubieCoordsByColors(s4StuckStates[13], s4StuckEdgeColors), moveTrackIndex: 6 },
      ],
      sidebar: {
        heading: 'Pop Out Stuck Edge (Live Demo!)',
        bullets: [
          { icon: '1️⃣', title: 'Put Stuck Edge at Top-Right', desc: 'Hold Yellow in Front with the wrong middle edge at top-right.' },
          { icon: '2️⃣', title: 'Run ABC’s RIGHT Once', desc: 'Drops the trapped colored edge out while keeping all 9 Whites safe!', highlight: true },
          { icon: '🎉', title: 'Popped Free onto Yellow Front!', desc: `Now **${s4StuckEdgeLabel}** sits right on the Yellow front — ready to make a Big "T"!`, highlight: true },
        ],
        moveTrack: {
          title: 'Pop Free Sequence',
          moves: ["F'", 'D', "R'", 'E', 'R', "U'", 'x'],
          labels: ['A', 'B', 'C Drop!', 'D Sandw', 'E', 'F Fix W', 'Front!'],
          activeIndex: -1,
          completedCount: 0,
        },
      },
    },
    {
      id: 's4-done',
      chapterId: 'step4',
      chapterBadge: 'STEP 4 · COMPLETE!',
      chapterTitle: 'Flip Yellow on TOP — 2 Whole Layers Solved!',
      theme: 'abc',
      holdCue: 'Bottom + Middle rows 100% solid on all 4 sides!',
      ttsText:
        'Repeat A, B, C, D, E, F until all four middle edges match their centers! Then flip Yellow back on top and admire your cube: the entire bottom layer AND the entire middle layer are 100 percent solid all the way around! You are officially halfway done — ready for Step Five!',
      subtitleText:
        'Flip **Yellow back on TOP** — your first **TWO WHOLE LAYERS** are **100% solved** on all 4 sides! 🎉',
      ttsRate: '-4%',
      prePauseSec: 0.25,
      postPauseSec: 1.0,
      cubeState: f2lYellowTop,
      stageMask: 4,
      highlightCubies: ['1,0,1', '-1,0,1', '1,0,-1', '-1,0,-1'],
      cameraFrom: { azimuth: 0.32, elevation: 0.36, radius: 7.6 },
      cameraTo: { azimuth: 2.15, elevation: 0.44, radius: 7.6 },
      sfxCues: [{ name: 'step_complete', anchorWord: 'admire', volume: 0.8 }],
      burstCues: [{ kind: 'sparkle', anchorWord: 'admire', durationSec: 1.1 }],
      sidebar: {
        heading: 'Step 4 Checklist ✅',
        bullets: [
          { icon: '🟡', title: 'Yellow Back on TOP', desc: 'Solid White on bottom, Yellow center facing up.' },
          { icon: '🧱', title: 'Bottom 2 Layers 100% Solid!', desc: 'Both bottom rows match all the way around all 4 sides!', highlight: true },
          { icon: '🚀', title: 'Up Next: Step 5', desc: 'Only the top Yellow layer left — time for the **Furry Yellow Plus**!' },
        ],
        chantBox: '🥪 "A-Away · B-Bottom · C-Column · D-Delicious Sandwich · E-Up · F-Fix Whites!"',
      },
    },

    // =========================================================================
    // STEP 5 — FURRY YELLOW PLUS ("F-U-R, U-R-F!") — ALL 3 STARTING PATTERNS!
    // =========================================================================
    {
      id: 's5-splash',
      chapterId: 'step5',
      isChapterCard: true,
      chapterBadge: 'STEP 5 OF 8',
      chapterEmoji: '🐾',
      chapterTitle: 'Furry Yellow Plus',
      chapterSubtitle: 'Chant F-U-R Clockwise, U-R-F Counter-Clockwise (1–3× → STOP!)',
      theme: 'yplus',
      holdCue: 'HOLD: Yellow on TOP · Ignore Yellow Corners!',
      ttsText:
        'Step Five: The Furry Yellow Plus! Learn our super catchy six-letter chant — F, U, R, clockwise... U, R, F, counter-clockwise — repeated up to three times until you see your Yellow Plus!',
      subtitleText: '**Step 5: Furry Yellow Plus** — Spell & chant **"F-U-R Clockwise · U-R-F Counter-Clockwise!"** (1–3× → STOP!)',
      ttsRate: '+0%',
      prePauseSec: 0.3,
      postPauseSec: 0.55,
      cubeState: yellowPlusBase,
      stageMask: 5,
      sfxCues: [{ name: 'chapter_chime', delaySec: 0.05, volume: 0.85 }],
      sidebar: { heading: 'Step 5: Furry Yellow Plus' },
    },
    {
      id: 's5-concept-shapes',
      chapterId: 'step5',
      chapterBadge: 'STEP 5 · 3 SHAPES',
      chapterTitle: 'Ignore Corners! Repeat 1–3 Times & STOP at Plus!',
      theme: 'yplus',
      holdCue: 'Ignore corners · Run 1–3× · STOP at Plus!',
      ttsText:
        'Keep Yellow on top and pretend the four corners are completely invisible — they are grayed out here so we ONLY look at the Yellow center and four edges! You will see one of three starting shapes: a single Yellow Dot, a Flat Horizontal Bar lying left-to-right, or a nine o’clock Boomerang pointing to the Back and Left! Here is the golden rule: you may have to run our magic F, U, R, U, R, F chant one, two, or up to three times depending on which shape you start with — always check the top after each round, and STOP the exact moment you see your Yellow Plus! Already have a Yellow Plus? Lucky you — skip straight to Step Six!',
      subtitleText:
        'Ignore corners! Run **F-U-R · U-R-F** **1× (Boomerang)**, **2× (Flat Bar)**, or **3× (Dot)** — **STOP** at the **Yellow Plus**!',
      ttsRate: '-6%',
      prePauseSec: 0.25,
      postPauseSec: 0.95,
      cubeState: s5Boom.setup,
      stageMask: 5,
      highlightCubies: ['0,1,0', '0,1,-1', '-1,1,0'],
      cameraFrom: { azimuth: 0.48, elevation: 0.58, radius: 8.1 },
      cameraTo: { azimuth: 0.24, elevation: 0.98, radius: 8.1 },
      callouts: [
        { text: 'RUN 1, 2, OR 3 TIMES → STOP AT PLUS! 🛑', emoji: '🐾', xPct: 50, yPct: 7.5, color: 'red', pulse: true },
        { text: 'IGNORE THE 4 TOP CORNERS FOR NOW!', emoji: '👀', xPct: 50, yPct: 92.5, color: 'gold' },
      ],
      sfxCues: [{ name: 'clock_tick', anchorWord: 'clock', volume: 0.65 }],
      sidebar: {
        heading: 'The 3 Starting Shapes → Plus!',
        topPatterns: [
          buildTopPatternFromState(s5Dot.setup, '1. Yellow Dot (3×)', 'Hold any side in front', { ignoreCorners: true }),
          buildTopPatternFromState(s5Bar.setup, '2. Flat Bar (2×)', 'Flat left-to-right (—)!', { ignoreCorners: true }),
          buildTopPatternFromState(s5Boom.setup, '3. Boomerang (1×)', '9 o’clock: Back & Left!', { ignoreCorners: true, badge: '1×' }),
          buildTopPatternFromState(yellowPlusBase, '4. Yellow Plus 🛑', 'STOP! Go to Step 6!', { ignoreCorners: true }),
        ],
        chantBox: '🛑 Check the top after every round — STOP the instant you see the Yellow Plus!',
      },
    },
    {
      id: 's5-chant-practice',
      chapterId: 'step5',
      chapterBadge: 'STEP 5 · MAGIC CHANT',
      chapterTitle: 'Say the Letters! F-U-R Clockwise · U-R-F Counter!',
      theme: 'yplus',
      holdCue: 'Spell it: F-U-R (CW) · U-R-F (CCW)!',
      ttsText:
        'Before we turn a single piece, let’s lock our six-letter magic chant into your brain! F means Front, U means Up — your Top face — and R means Right! Now spell every letter out loud with me: F... U... R... clockwise! U... R... F... counter-clockwise! Hear how catchy that is? Say it again together! F, U, R, clockwise... U, R, F, counter-clockwise! One last time nice and proud so you never forget it: F, U, R, clockwise — U, R, F, counter-clockwise!',
      subtitleText:
        'Spell it out loud! **F · U · R Clockwise (`F U R`)** — **U · R · F Counter-Clockwise (`U\' R\' F\'`)**!',
      ttsRate: '-6%',
      prePauseSec: 0.25,
      postPauseSec: 0.95,
      cubeState: s5Boom.setup,
      stageMask: 5,
      highlightCubies: ['0,1,0', '0,1,-1', '-1,1,0'],
      cameraFrom: { azimuth: 0.32, elevation: 0.72, radius: 8.1 },
      cameraTo: { azimuth: 0.56, elevation: 0.58, radius: 8.1 },
      callouts: [
        { text: 'F · U · R CLOCKWISE  ↻', emoji: '🎵', xPct: 50, yPct: 7.5, color: 'gold', pulse: true },
        { text: 'U · R · F COUNTER-CLOCKWISE  ↺', emoji: '🎶', xPct: 50, yPct: 92.5, color: 'blue', pulse: true },
      ],
      sfxCues: [{ name: 'match_sparkle', anchorWord: 'proud', volume: 0.6 }],
      sidebar: {
        heading: 'Memorize the 6-Letter Chant!',
        chantSpotlight: 'fur_urf',
        bullets: [
          { icon: '🔤', title: 'What Each Letter Means', desc: '**F** = Front · **U** = Up (Top layer) · **R** = Right side!', highlight: true },
          { icon: '🧠', title: 'Easy Memory Trick!', desc: 'First 3 letters **F–U–R** go **Clockwise (↻)** — last 3 letters **U–R–F** go **Counter-Clockwise (↺)**!' },
        ],
      },
    },
    {
      id: 's5-demo-boomerang',
      chapterId: 'step5',
      chapterBadge: 'PATTERN #1 · 1 ROUND',
      chapterTitle: '9 o’clock Boomerang → 1× F-U-R, U-R-F → STOP!',
      theme: 'yplus',
      holdCue: 'Aim Back & Left (9 o’clock) → 1× F-U-R, U-R-F!',
      ttsText:
        'Now let’s watch all three starting shapes in action, starting with the fastest one: the nine o’clock Boomerang! Aim its two Yellow arms to twelve o’clock in the Back and nine o’clock on the Left. Do not panic if your bottom layers look messy during moves one through five — they snap cleanly back on move six! Chant every letter with me nice and slow: F — Front clockwise... U — Top clockwise... R — Right clockwise! Now reverse: U prime — Top counter-clockwise... R prime — Right counter-clockwise... F prime — Front counter-clockwise! BOOM — Yellow Plus in just ONE round! STOP right away!',
      subtitleText:
        '**9 o’clock Boomerang:** **F · U · R** (Clockwise) · **U\' · R\' · F\'** (Counter-Clockwise) → **Yellow Plus in 1 Round — STOP!** 🛑',
      ttsRate: '-5%',
      prePauseSec: 0.25,
      postPauseSec: 0.95,
      cubeState: s5Boom.setup,
      stageMask: 5,
      highlightCubies: ['0,1,0', '0,1,-1', '-1,1,0'],
      cameraFrom: { azimuth: 0.36, elevation: 0.78, radius: 8.1 },
      cameraTo: { azimuth: 0.28, elevation: 0.88, radius: 8.1 },
      callouts: [
        { text: '12 O’CLOCK (Back) & 9 O’CLOCK (Left)!', emoji: '⏰', xPct: 50, yPct: 7.5, color: 'gold', pulse: true },
        { text: '1 ROUND → YELLOW PLUS → STOP! 🛑', emoji: '✅', xPct: 50, yPct: 92.5, color: 'green' },
      ],
      moves: [
        { move: 'F', anchorWord: 'Front', anchorOcc: 1, durationSec: 0.85, sfx: 'clock_tick', moveTrackIndex: 0 },
        { move: 'U', anchorWord: 'Top', anchorOcc: 1, durationSec: 0.85, sfx: 'clock_tick', moveTrackIndex: 1 },
        { move: 'R', anchorWord: 'Right', anchorOcc: 1, durationSec: 0.85, sfx: 'clock_tick', moveTrackIndex: 2 },
        { move: "U'", anchorWord: 'Top', anchorOcc: 2, durationSec: 0.85, sfx: 'clock_tick', moveTrackIndex: 3 },
        { move: "R'", anchorWord: 'Right', anchorOcc: 2, durationSec: 0.85, sfx: 'clock_tick', moveTrackIndex: 4 },
        {
          move: "F'",
          anchorWord: 'Front',
          anchorOcc: 2,
          durationSec: 0.95,
          sfx: 'step_complete',
          burst: 'sparkle',
          highlightAfter: ['0,1,0', '0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
          moveTrackIndex: 5,
        },
      ],
      sidebar: {
        heading: 'Pattern #1: Boomerang (1 Round!)',
        chantSpotlight: 'fur_urf',
        bullets: [
          { icon: '⏰', title: 'Aim at 9 o’clock (Back & Left)', desc: 'Spin Top first if your Boomerang points another way.' },
          { icon: '🛑', title: '1 Round → Yellow Plus → STOP!', desc: 'Spell **F-U-R** clockwise, **U-R-F** counter-clockwise once — done!', highlight: true },
        ],
        moveTrack: {
          title: 'F-U-R · U-R-F (1 Round → STOP!)',
          moves: ['F', 'U', 'R', "U'", "R'", "F'"],
          labels: ['F CW', 'U CW', 'R CW', 'U\' CCW', 'R\' CCW', 'F\' CCW'],
          activeIndex: -1,
          completedCount: 0,
        },
      },
    },
    {
      id: 's5-demo-bar',
      chapterId: 'step5',
      chapterBadge: 'PATTERN #2 · 2 ROUNDS',
      chapterTitle: 'Flat Horizontal Bar (—) → 2× F-U-R, U-R-F!',
      theme: 'yplus',
      holdCue: 'Bar FLAT left-to-right (—) → 2× F-U-R, U-R-F!',
      ttsText:
        'Now what if you start with the Flat Horizontal Bar — a Yellow line going straight across from Left to Right? Always lay the bar FLAT side-to-side, NEVER straight up and down! This shape takes TWO rounds! Chant Round One: F, U, R, clockwise... U, R, F, backwards! Pause and check the top — WOW! Our Flat Bar automatically became a nine o’clock Boomerang, already aimed at Back and Left — no turning needed! Now chant Round Two: F, U, R, clockwise... U, R, F, backwards! BOOM — Yellow Plus in TWO rounds! STOP right there!',
      subtitleText:
        '**Flat Bar (—):** Round 1 (`F-U-R · U-R-F`) → **9 o’clock Boomerang** → Round 2 → **Yellow Plus — STOP!** 🛑',
      ttsRate: '-5%',
      prePauseSec: 0.25,
      postPauseSec: 0.95,
      cubeState: s5Bar.setup,
      stageMask: 5,
      highlightCubies: ['0,1,0', '-1,1,0', '1,1,0'],
      cameraFrom: { azimuth: 0.32, elevation: 0.84, radius: 8.1 },
      cameraTo: { azimuth: 0.26, elevation: 0.92, radius: 8.1 },
      callouts: [
        { text: 'LAY BAR FLAT LEFT-TO-RIGHT (—)!', emoji: '➖', xPct: 50, yPct: 7.5, color: 'orange', pulse: true },
        { text: 'BAR → BOOMERANG → PLUS (2 ROUNDS!)', emoji: '✌️', xPct: 50, yPct: 92.5, color: 'green' },
      ],
      moves: [
        // Round 1: Bar -> 9 o'clock Boomerang
        { move: 'F', anchorWord: 'One', anchorOffsetSec: 0.35, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 0 },
        { move: 'U', anchorWord: 'One', anchorOffsetSec: 0.98, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 1 },
        { move: 'R', anchorWord: 'One', anchorOffsetSec: 1.61, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 2 },
        { move: "U'", anchorWord: 'backwards', anchorOcc: 1, anchorOffsetSec: -1.35, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 3 },
        { move: "R'", anchorWord: 'backwards', anchorOcc: 1, anchorOffsetSec: -0.72, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 4 },
        {
          move: "F'",
          anchorWord: 'backwards',
          anchorOcc: 1,
          anchorOffsetSec: -0.09,
          durationSec: 0.62,
          sfx: 'match_sparkle',
          burst: 'sparkle',
          highlightAfter: ['0,1,0', '0,1,-1', '-1,1,0'],
          moveTrackIndex: 5,
        },
        // Round 2: Boomerang -> Yellow Plus!
        { move: 'F', anchorWord: 'Two', anchorOcc: 2, anchorOffsetSec: 0.35, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 0 },
        { move: 'U', anchorWord: 'Two', anchorOcc: 2, anchorOffsetSec: 0.98, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 1 },
        { move: 'R', anchorWord: 'Two', anchorOcc: 2, anchorOffsetSec: 1.61, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 2 },
        { move: "U'", anchorWord: 'backwards', anchorOcc: 2, anchorOffsetSec: -1.35, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 3 },
        { move: "R'", anchorWord: 'backwards', anchorOcc: 2, anchorOffsetSec: -0.72, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 4 },
        {
          move: "F'",
          anchorWord: 'backwards',
          anchorOcc: 2,
          anchorOffsetSec: -0.09,
          durationSec: 0.68,
          sfx: 'step_complete',
          burst: 'sparkle',
          highlightAfter: ['0,1,0', '0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
          moveTrackIndex: 5,
        },
      ],
      sidebar: {
        heading: 'Pattern #2: Flat Bar (2 Rounds!)',
        bullets: [
          { icon: '➖', title: 'Lay Bar FLAT Left-to-Right', desc: 'Spin Top if your bar is vertical — **never** run `F-U-R` up-and-down!', highlight: true },
          { icon: '1️⃣', title: 'Round 1 → 9 o’clock Boomerang', desc: 'Automatically lands aimed at Back & Left (zero re-aim needed!).' },
          { icon: '2️⃣', title: 'Round 2 → Yellow Plus! 🛑', desc: 'Run **F-U-R · U-R-F** one more time and **STOP** at the Yellow Plus!', highlight: true },
        ],
        moveTrack: {
          title: 'F-U-R · U-R-F × 2 (Both Rounds!)',
          moves: ['F', 'U', 'R', "U'", "R'", "F'"],
          labels: ['F CW', 'U CW', 'R CW', 'U\' CCW', 'R\' CCW', 'F\' CCW'],
          activeIndex: -1,
          completedCount: 0,
        },
      },
    },
    {
      id: 's5-demo-dot-1',
      chapterId: 'step5',
      chapterBadge: 'PATTERN #3 · ROUND 1 OF 3',
      chapterTitle: 'Yellow Dot (3 Rounds!) — Round 1 + Lay Bar Flat!',
      theme: 'yplus',
      holdCue: 'Dot (any side) → Round 1 → Lay Bar FLAT (U)!',
      ttsText:
        'What if you have ONLY a single Yellow Dot in the center — zero Yellow edges on top? No sweat! Hold ANY side in front — the Yellow Dot simply takes all THREE rounds! Chant Round One: F, U, R, clockwise... U, R, F, backwards! Now pause and check the top! Look closely — Round One turned our Dot into a Vertical Bar pointing straight up and down! Remember our rule: NEVER run F, U, R, U, R, F on a vertical bar! Spin ONLY the Top layer once so that bar lies FLAT left-to-right!',
      subtitleText:
        '**Yellow Dot (3 Rounds!):** Round 1 (`F-U-R · U-R-F`) gives a **Vertical Bar** → spin Top once (`U`) to lay it **FLAT (—)**!',
      ttsRate: '-6%',
      prePauseSec: 0.25,
      postPauseSec: 0.95,
      cubeState: s5Dot.setup,
      stageMask: 5,
      highlightCubies: ['0,1,0'],
      cameraFrom: { azimuth: 0.34, elevation: 0.84, radius: 8.1 },
      cameraTo: { azimuth: 0.24, elevation: 0.94, radius: 8.1 },
      callouts: [
        { text: 'YELLOW DOT (0 EDGES) → TAKES 3 ROUNDS!', emoji: '🟡', xPct: 50, yPct: 7.5, color: 'purple', pulse: true },
        { text: 'ROUND 1 MAKES VERTICAL BAR → SPIN TOP FLAT!', emoji: '🔄', xPct: 50, yPct: 92.5, color: 'orange' },
      ],
      moves: [
        { move: 'F', anchorWord: 'One', anchorOcc: 1, anchorOffsetSec: 0.35, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 0 },
        { move: 'U', anchorWord: 'One', anchorOcc: 1, anchorOffsetSec: 0.98, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 1 },
        { move: 'R', anchorWord: 'One', anchorOcc: 1, anchorOffsetSec: 1.61, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 2 },
        { move: "U'", anchorWord: 'backwards', anchorOcc: 1, anchorOffsetSec: -1.35, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 3 },
        { move: "R'", anchorWord: 'backwards', anchorOcc: 1, anchorOffsetSec: -0.72, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 4 },
        {
          move: "F'",
          anchorWord: 'backwards',
          anchorOcc: 1,
          anchorOffsetSec: -0.09,
          durationSec: 0.62,
          sfx: 'car_honk',
          highlightAfter: ['0,1,0', '0,1,-1', '0,1,1'],
          moveTrackIndex: 5,
        },
        {
          move: 'U',
          anchorWord: 'Spin',
          durationSec: 1.0,
          sfx: 'match_sparkle',
          burst: 'sparkle',
          highlightAfter: ['0,1,0', '-1,1,0', '1,1,0'],
          moveTrackIndex: 6,
        },
      ],
      sidebar: {
        heading: 'Pattern #3: Yellow Dot (Round 1 of 3)',
        bullets: [
          { icon: '🟡', title: 'Dot = 0 Yellow Edges on Top', desc: 'Hold **ANY** side in front — Yellow Dot takes all **3 rounds**!' },
          { icon: '⚠️', title: 'Round 1 Makes a Vertical Bar!', desc: 'Always check the top after Round 1 — don’t leave it up-and-down!', highlight: true },
          { icon: '🔄', title: 'Spin Top Once (U) → Lay FLAT!', desc: 'Now your Bar lies flat left-to-right, ready for Rounds 2 & 3!', highlight: true },
        ],
        moveTrack: {
          title: 'Round 1 (F-U-R · U-R-F) + Lay Flat',
          moves: ['F', 'U', 'R', "U'", "R'", "F'", 'U'],
          labels: ['F', 'U', 'R', "U'", "R'", "F'", 'Flat!'],
          activeIndex: -1,
          completedCount: 0,
        },
      },
    },
    {
      id: 's5-demo-dot-2',
      chapterId: 'step5',
      chapterBadge: 'PATTERN #3 · ROUNDS 2 & 3',
      chapterTitle: 'Yellow Dot — Rounds 2 & 3 → Yellow Plus! (STOP!)',
      theme: 'yplus',
      holdCue: 'Flat Bar → Round 2 (Boomerang) → Round 3 (Plus!)',
      ttsText:
        'Now finish our Yellow Dot with Rounds Two and Three! Our bar is flat left-to-right, so chant Round Two: F, U, R, clockwise... U, R, F, backwards! Check the top — there is our nine o’clock Boomerang, already aimed at Back and Left! Now the third and final round — Round Three: F, U, R, clockwise... U, R, F, backwards! BOOM — Yellow Plus complete in THREE rounds! STOP right there — do not do an extra round or you will undo your Plus!',
      subtitleText:
        'Round 2 → **9 o’clock Boomerang** → Round 3 → **Yellow Plus!** **STOP** immediately so you don’t undo it! 🛑',
      ttsRate: '-5%',
      prePauseSec: 0.25,
      postPauseSec: 0.95,
      cubeState: s5DotAfter1,
      stageMask: 5,
      highlightCubies: ['0,1,0', '-1,1,0', '1,1,0'],
      cameraFrom: { azimuth: 0.28, elevation: 0.86, radius: 8.1 },
      cameraTo: { azimuth: 0.36, elevation: 0.88, radius: 8.1 },
      callouts: [
        { text: 'ROUND 2 → BOOMERANG · ROUND 3 → PLUS!', emoji: '✨', xPct: 50, yPct: 7.5, color: 'blue', pulse: true },
        { text: 'SEE THE YELLOW PLUS? STOP RIGHT AWAY! 🛑', emoji: '🎉', xPct: 50, yPct: 92.5, color: 'green', pulse: true },
      ],
      moves: [
        // Round 2: Flat Bar -> 9 o'clock Boomerang
        { move: 'F', anchorWord: 'Two', anchorOcc: 2, anchorOffsetSec: 0.35, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 0 },
        { move: 'U', anchorWord: 'Two', anchorOcc: 2, anchorOffsetSec: 0.98, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 1 },
        { move: 'R', anchorWord: 'Two', anchorOcc: 2, anchorOffsetSec: 1.61, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 2 },
        { move: "U'", anchorWord: 'backwards', anchorOcc: 1, anchorOffsetSec: -1.35, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 3 },
        { move: "R'", anchorWord: 'backwards', anchorOcc: 1, anchorOffsetSec: -0.72, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 4 },
        {
          move: "F'",
          anchorWord: 'backwards',
          anchorOcc: 1,
          anchorOffsetSec: -0.09,
          durationSec: 0.62,
          sfx: 'match_sparkle',
          burst: 'sparkle',
          highlightAfter: ['0,1,0', '0,1,-1', '-1,1,0'],
          moveTrackIndex: 5,
        },
        // Round 3: 9 o'clock Boomerang -> Yellow Plus!
        { move: 'F', anchorWord: 'Three', anchorOcc: 2, anchorOffsetSec: 0.35, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 0 },
        { move: 'U', anchorWord: 'Three', anchorOcc: 2, anchorOffsetSec: 0.98, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 1 },
        { move: 'R', anchorWord: 'Three', anchorOcc: 2, anchorOffsetSec: 1.61, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 2 },
        { move: "U'", anchorWord: 'backwards', anchorOcc: 2, anchorOffsetSec: -1.35, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 3 },
        { move: "R'", anchorWord: 'backwards', anchorOcc: 2, anchorOffsetSec: -0.72, durationSec: 0.56, sfx: 'clock_tick', moveTrackIndex: 4 },
        {
          move: "F'",
          anchorWord: 'backwards',
          anchorOcc: 2,
          anchorOffsetSec: -0.09,
          durationSec: 0.72,
          sfx: 'step_complete',
          burst: 'sparkle',
          highlightAfter: ['0,1,0', '0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
          moveTrackIndex: 5,
        },
      ],
      sidebar: {
        heading: 'Pattern #3: Dot (Rounds 2 & 3!)',
        bullets: [
          { icon: '2️⃣', title: 'Round 2: Flat Bar → Boomerang', desc: 'Lands right at 9 o’clock (Back & Left) automatically!' },
          { icon: '3️⃣', title: 'Round 3: Boomerang → Yellow Plus!', desc: 'All 4 Yellow edges flip up to form your Plus!', highlight: true },
          { icon: '🛑', title: 'STOP Immediately at the Plus!', desc: 'Do **not** run another round once your Yellow Plus appears!', highlight: true },
        ],
        moveTrack: {
          title: 'F-U-R · U-R-F (Rounds 2 & 3)',
          moves: ['F', 'U', 'R', "U'", "R'", "F'"],
          labels: ['F CW', 'U CW', 'R CW', 'U\' CCW', 'R\' CCW', 'F\' CCW'],
          activeIndex: -1,
          completedCount: 0,
        },
      },
    },
    {
      id: 's5-done',
      chapterId: 'step5',
      chapterBadge: 'STEP 5 · COMPLETE!',
      chapterTitle: 'Furry Yellow Plus Done — Check & STOP!',
      theme: 'yplus',
      holdCue: 'Dot 3× · Flat Bar 2× · Boomerang 1× · Plus STOP!',
      ttsText:
        'Look at that bright Yellow Plus on top — and your bottom two layers stayed 100 percent spotless! One last time, say our chant so it stays locked in: F, U, R, clockwise — U, R, F, counter-clockwise! Dot takes three rounds, Flat Bar takes two rounds, nine o’clock Boomerang takes one round — and the instant you see a Yellow Plus, STOP! You are ready for Step Six: The Yellow Fish!',
      subtitleText:
        '**F-U-R Clockwise · U-R-F Counter-Clockwise!** Dot **3×** · Bar **2×** · Boomerang **1×** → **STOP** at **Yellow Plus**! 🎉',
      ttsRate: '-5%',
      prePauseSec: 0.25,
      postPauseSec: 1.0,
      cubeState: yellowPlusBase,
      stageMask: 5,
      highlightCubies: ['0,1,0', '0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
      cameraFrom: { azimuth: 0.34, elevation: 0.78, radius: 8.1 },
      cameraTo: { azimuth: 1.25, elevation: 0.68, radius: 8.1 },
      sfxCues: [{ name: 'step_complete', anchorWord: 'spotless', volume: 0.8 }],
      burstCues: [{ kind: 'sparkle', anchorWord: 'spotless', durationSec: 1.1 }],
      sidebar: {
        heading: 'Step 5 Quick Cheat Sheet ✅',
        chantSpotlight: 'fur_urf',
        bullets: [
          { icon: '🟡', title: 'Dot 3× · Flat Bar 2× · Boomerang 1×', desc: 'After Dot Round 1, spin Top (`U`) to lay the vertical bar **FLAT**!' },
          { icon: '🛑', title: 'See the Yellow Plus? STOP!', desc: 'Extra Yellow corners are totally fine — jump straight to Step 6!', highlight: true },
        ],
      },
    },

    // =========================================================================
    // STEP 6 — THE YELLOW FISH (4 OCEAN FRIENDS + OCEAN FLOOR ROCK CHANT!)
    // =========================================================================
    {
      id: 's6-splash',
      chapterId: 'step6',
      isChapterCard: true,
      chapterBadge: 'STEP 6 OF 8',
      chapterEmoji: '🐟',
      chapterTitle: 'The Yellow Fish',
      chapterSubtitle: '4 Ocean Friends + the Ocean Rock Chant: Clock, Clock, Counter!',
      theme: 'fish',
      holdCue: 'HOLD: Yellow on TOP · Spin Top to aim your Ocean Friend!',
      ttsText:
        'Step Six: The Yellow Fish! Dive to the bottom of the ocean to meet our four Ocean Friends and read the magic chant carved on the ocean rock!',
      subtitleText: '**Step 6: The Yellow Fish** — Meet all **4 Ocean Friends** & read the **Ocean Rock Chant**!',
      ttsRate: '+0%',
      prePauseSec: 0.3,
      postPauseSec: 0.55,
      cubeState: yellowTopBase,
      stageMask: 6,
      sfxCues: [{ name: 'chapter_chime', delaySec: 0.05, volume: 0.85 }, { name: 'water_bloop', anchorWord: 'ocean', volume: 0.7 }],
      sidebar: { heading: 'Step 6: The Yellow Fish' },
    },
    {
      id: 's6-concept-fish',
      chapterId: 'step6',
      chapterBadge: 'OCEAN FRIEND #1',
      chapterTitle: '🐟 The Yellow Fish (& Bonus "Fish Food"!)',
      theme: 'fish',
      holdCue: '1 Yellow Corner → Point Nose BOTTOM-LEFT!',
      ttsText:
        'Now we look at ALL nine stickers on top — corners count again! Ocean Friend number one is the Yellow Fish: that is your Yellow Plus plus EXACTLY ONE Yellow corner! See how it looks like a swimming fish with a square body, two tail fins, and a pointy nose? Spin ONLY Top so the fish’s nose points to the BOTTOM-LEFT — feed the fish! And look at our bonus clue on the front-right side: see that Yellow sticker peeking at you? That is Fish Food! When you see Fish Food, ONE round solves the whole Yellow top! No Fish Food yet? No worries — just do it twice!',
      subtitleText:
        '🐟 **The Fish (1 Corner):** Point nose **BOTTOM-LEFT**! Yellow **Fish Food** on front-right = **1 round solves Yellow**!',
      ttsRate: '-5%',
      prePauseSec: 0.25,
      postPauseSec: 0.85,
      cubeState: s6Fish.setupState,
      stageMask: 6,
      highlightCubies: ['-1,1,1', '1,1,1', '0,1,0'],
      cameraFrom: { azimuth: 0.24, elevation: 1.02, radius: 8.1 },
      cameraTo: { azimuth: 0.44, elevation: 0.68, radius: 8.1 },
      callouts: [
        { text: '🐟 NOSE POINTS BOTTOM-LEFT!', emoji: '↙️', xPct: 48, yPct: 7.5, color: 'blue', pulse: true },
        { text: '🍤 FISH FOOD (Front-Right)!', emoji: '✨', xPct: 54, yPct: 92.5, color: 'gold', pulse: true },
      ],
      sfxCues: [{ name: 'fish_chomp', anchorWord: 'Food', volume: 0.7 }],
      burstCues: [{ kind: 'water_splash', anchorWord: 'Food', durationSec: 0.9 }],
      sidebar: {
        heading: 'Ocean Friend #1: 🐟 The Fish',
        topPatterns: [patFish],
        bullets: [
          { icon: '🐟', title: '1 Yellow Corner = Fish!', desc: 'Square body + 2 tail fins + pointy nose.' },
          { icon: '↙️', title: 'Point Nose BOTTOM-LEFT', desc: 'Spin ONLY Top until the fish mouth points bottom-left ("feed the fish!").', highlight: true },
          { icon: '🍤', title: 'Bonus "Fish Food" Clue', desc: 'Yellow sticker facing you on front-right? **1 round solves all 9 Yellows!** (No food? Do 2×!)' },
        ],
      },
    },
    {
      id: 's6-concept-turtle',
      chapterId: 'step6',
      chapterBadge: 'OCEAN FRIEND #2',
      chapterTitle: '🐢 The Turtle (2 Side-by-Side Corners)',
      theme: 'fish',
      holdCue: '2 Yellow Corners in BACK · Head faces YOU!',
      ttsText:
        'Ocean Friend number two is the Turtle! You will spot the Turtle when you have TWO Yellow corners sitting right next to each other side-by-side — forming a big wide Turtle shell with a little Yellow head poking out! Spin ONLY Top so BOTH Yellow corners sit in the BACK, and the Turtle’s little head points straight toward YOU!',
      subtitleText:
        '🐢 **The Turtle (2 Side-by-Side Corners):** Put **BOTH Yellow corners in the BACK** so its head points at **YOU**!',
      ttsRate: '-5%',
      prePauseSec: 0.25,
      postPauseSec: 0.85,
      cubeState: s6Turtle.setupState,
      stageMask: 6,
      highlightCubies: ['-1,1,-1', '1,1,-1', '0,1,1'],
      cameraFrom: { azimuth: 0.24, elevation: 1.02, radius: 8.1 },
      cameraTo: { azimuth: 0.36, elevation: 0.82, radius: 8.1 },
      callouts: [
        { text: '🐢 SHELL (2 Corners in BACK!)', emoji: '⬆️', xPct: 50, yPct: 7.5, color: 'green', pulse: true },
        { text: 'HEAD POINTS STRAIGHT AT YOU!', emoji: '👇', xPct: 50, yPct: 92.5, color: 'gold' },
      ],
      sfxCues: [{ name: 'water_bloop', anchorWord: 'Turtle', volume: 0.6 }],
      sidebar: {
        heading: 'Ocean Friend #2: 🐢 The Turtle',
        topPatterns: [patTurtle],
        bullets: [
          { icon: '🐢', title: '2 Side-by-Side Yellow Corners', desc: 'Looks like a big Turtle shell with a little head sticking out!' },
          { icon: '🎯', title: 'How to Aim the Turtle', desc: 'Spin ONLY Top so **BOTH Yellow corners are in the BACK** and the head points straight at YOU!', highlight: true },
        ],
      },
    },
    {
      id: 's6-concept-crab',
      chapterId: 'step6',
      chapterBadge: 'OCEAN FRIEND #3',
      chapterTitle: '🦀 The Crab (2 Diagonal Corners)',
      theme: 'fish',
      holdCue: 'Diagonal Claws + Yellow facing YOU Front-Left!',
      ttsText:
        'Ocean Friend number three is the Crab! See two Yellow corners sitting diagonally across from each other like snappy Crab claws? Spin ONLY Top so the claws sit at Back-Left and Front-Right, AND check that a Yellow sticker peeks straight toward YOU on the front-left corner!',
      subtitleText:
        '🦀 **The Crab (2 Diagonal Corners):** Claws **Back-Left & Front-Right** + **Yellow facing YOU** on front-left!',
      ttsRate: '-5%',
      prePauseSec: 0.25,
      postPauseSec: 0.85,
      cubeState: s6Crab.setupState,
      stageMask: 6,
      highlightCubies: ['-1,1,-1', '1,1,1', '-1,1,1'],
      cameraFrom: { azimuth: 0.24, elevation: 1.02, radius: 8.1 },
      cameraTo: { azimuth: -0.22, elevation: 0.62, radius: 8.1 },
      callouts: [
        { text: '🦀 DIAGONAL CLAWS (Back-Left & Front-Right)!', emoji: '✂️', xPct: 50, yPct: 7.5, color: 'red' },
        { text: 'YELLOW FACING YOU ON FRONT-LEFT!', emoji: '👀', xPct: 50, yPct: 92.5, color: 'gold', pulse: true },
      ],
      sfxCues: [{ name: 'crab_snip', anchorWord: 'Crab', volume: 0.65 }],
      sidebar: {
        heading: 'Ocean Friend #3: 🦀 The Crab',
        topPatterns: [patCrab],
        bullets: [
          { icon: '🦀', title: '2 Diagonal Yellow Corners', desc: 'Sit opposite each other at **Back-Left & Front-Right**.' },
          { icon: '👀', title: 'Check Front-Left!', desc: 'Make sure a **Yellow sticker faces straight toward YOU** on the front-left corner!', highlight: true },
        ],
      },
    },
    {
      id: 's6-concept-starfish',
      chapterId: 'step6',
      chapterBadge: 'OCEAN FRIEND #4',
      chapterTitle: '⭐ The Starfish / Clean Plus (0 Corners)',
      theme: 'fish',
      holdCue: '2 Yellow side stickers on LEFT (not Front)!',
      ttsText:
        'And Ocean Friend number four is the Starfish — a clean Yellow Plus with ZERO corners on top! Look around the top row for TWO Yellow corner stickers sitting together, and spin ONLY Top so BOTH of them sit on the LEFT side — never the front! That jumps you straight into a winning Fish!',
      subtitleText:
        '⭐ **The Starfish (0 Corners):** Put **BOTH Yellow side stickers on the LEFT** (not Front!) → jumps straight to winning Fish!',
      ttsRate: '-5%',
      prePauseSec: 0.25,
      postPauseSec: 0.85,
      cubeState: s6Starfish.setupState,
      stageMask: 6,
      highlightCubies: ['-1,1,1', '-1,1,-1', '0,1,0'],
      cameraFrom: { azimuth: -0.62, elevation: 0.66, radius: 8.1 },
      cameraTo: { azimuth: -0.45, elevation: 0.72, radius: 8.1 },
      callouts: [
        { text: '⭐ 2 YELLOWS ON LEFT SIDE (NOT FRONT!)', emoji: '⬅️', xPct: 50, yPct: 7.5, color: 'purple', pulse: true },
      ],
      sfxCues: [{ name: 'starfish_twinkle', anchorWord: 'Starfish', volume: 0.7 }],
      sidebar: {
        heading: 'All 4 Ocean Friends Cheat Sheet',
        topPatterns: [patFish, patTurtle, patCrab, patStarfish],
        tipBox: '💡 Starfish Tip: Keep those 2 Yellows on the **LEFT** (not Front!) to avoid looping!',
      },
    },
    {
      id: 's6-chant-rock',
      chapterId: 'step6',
      chapterBadge: 'STEP 6 · OCEAN ROCK CHANT',
      chapterTitle: 'Read the Ocean Rock! Clock, Clock, Counter!',
      theme: 'fish',
      holdCue: 'Clock, Clock, Counter — Clock, Clock, FLIP, Counter!',
      ttsText:
        'Now swim down to the bottom of the ocean with our Yellow Fish and read the magic chant carved right onto this rock! Every single Ocean Friend uses this exact seven-move chant — you ONLY alternate Right and Top, starting and ending with Right! Read the ocean rock out loud with me: Clock... Clock... Counter! Clock... Clock... FLIP... Counter! Let’s say it again together! Clock, Clock, Counter — Clock, Clock, FLIP, Counter! One more time so it sticks forever: Clock, Clock, Counter... Clock, Clock, FLIP, Counter! Remember: FLIP means spin Top TWICE — one hundred eighty degrees!',
      subtitleText:
        '🪨 **Ocean Rock Chant:** **Clock, Clock, Counter — Clock, Clock, FLIP, Counter!** *(Alternate Right & Top!)*',
      ttsRate: '-6%',
      prePauseSec: 0.25,
      postPauseSec: 0.95,
      cubeState: s6FishStates[0],
      stageMask: 6,
      highlightCubies: ['-1,1,1', '1,1,1', '0,1,0'],
      cameraFrom: { azimuth: 0.34, elevation: 0.76, radius: 8.1 },
      cameraTo: { azimuth: 0.56, elevation: 0.64, radius: 8.1 },
      callouts: [
        { text: '🪨 CLOCK · CLOCK · COUNTER', emoji: '🐟', xPct: 50, yPct: 7.5, color: 'blue', pulse: true },
        { text: 'CLOCK · CLOCK · FLIP! · COUNTER', emoji: '⚡', xPct: 50, yPct: 92.5, color: 'gold', pulse: true },
      ],
      sfxCues: [{ name: 'water_bloop', anchorWord: 'rock', volume: 0.65 }],
      burstCues: [{ kind: 'water_splash', anchorWord: 'rock', durationSec: 0.9 }],
      sidebar: {
        heading: '🪨 Bottom of the Ocean Chant!',
        chantSpotlight: 'ocean_rock',
        bullets: [
          { icon: '🔁', title: 'ONLY Alternate Right & Top!', desc: '**Right → Top → Right → Top → Right → Top → Right** (7 moves, starts & ends on Right!).', highlight: true },
          { icon: '⚡', title: 'What Does FLIP Mean?', desc: '**Clock** = Clockwise · **Counter** = Counter-Clockwise · **FLIP** = Spin Top **TWICE (`U2`)**!' },
        ],
      },
    },
    {
      id: 's6-fish-solve',
      chapterId: 'step6',
      chapterBadge: 'STEP 6 · LIVE SOLVE!',
      chapterTitle: 'Chant Along With the Ocean Rock — Solid Yellow!',
      theme: 'fish',
      holdCue: 'Alternate Right & Top · Watch the Ocean Rock glow!',
      ttsText:
        'Let’s do all seven moves on our Yellow Fish with Fish Food — watch each carved word on the ocean rock light up as we chant! Ready? Right Clock... Top Clock... Right Counter... Top Clock... Right Clock... Top FLIP twice... Right Counter! SPLASH!! Every single sticker on top is SOLID Yellow! Remember: if your cube lands on another Ocean Friend after one round, just spin Top to aim that friend and repeat our Ocean Rock chant — Clock, Clock, Counter, Clock, Clock, FLIP, Counter — until all nine Yellows shine!',
      subtitleText:
        'Chant live: **Clock (`R`), Clock (`U`), Counter (`R\'`) — Clock (`U`), Clock (`R`), FLIP (`U2`), Counter (`R\'`)** → **Solid Yellow!** 🐟',
      ttsRate: '-5%',
      prePauseSec: 0.25,
      postPauseSec: 1.0,
      cubeState: s6FishStates[0],
      stageMask: 6,
      cameraFrom: { azimuth: 0.48, elevation: 0.56, radius: 8.1 },
      cameraTo: { azimuth: 0.36, elevation: 0.78, radius: 8.1 },
      callouts: [
        { text: 'WATCH THE OCEAN ROCK GLOW LIVE! 🪨✨', emoji: '🐟', xPct: 50, yPct: 92.5, color: 'blue' },
      ],
      moves: [
        { move: 'R', anchorWord: 'Clock', anchorOcc: 1, durationSec: 0.85, sfx: 'water_bloop', moveTrackIndex: 0 },
        { move: 'U', anchorWord: 'Clock', anchorOcc: 2, durationSec: 0.85, sfx: 'water_bloop', moveTrackIndex: 1 },
        { move: "R'", anchorWord: 'Counter', anchorOcc: 1, durationSec: 0.85, sfx: 'water_bloop', moveTrackIndex: 2 },
        { move: 'U', anchorWord: 'Clock', anchorOcc: 3, durationSec: 0.85, sfx: 'water_bloop', moveTrackIndex: 3 },
        { move: 'R', anchorWord: 'Clock', anchorOcc: 4, durationSec: 0.85, sfx: 'water_bloop', moveTrackIndex: 4 },
        { move: 'U2', anchorWord: 'FLIP', anchorOcc: 1, durationSec: 1.05, sfx: 'double_flip', moveTrackIndex: 5 },
        { move: "R'", anchorWord: 'Counter', anchorOcc: 2, durationSec: 0.95, sfx: 'step_complete', burst: 'sparkle', moveTrackIndex: 6 },
      ],
      sidebar: {
        heading: '🐟 Chant & Solve Solid Yellow!',
        chantSpotlight: 'ocean_rock_compact',
        moveTrack: {
          title: 'Yellow Fish (Right & Top Alternating)',
          moves: ['R', 'U', "R'", 'U', 'R', 'U2', "R'"],
          labels: ['Clock', 'Clock', 'Counter', 'Clock', 'Clock', 'FLIP!', 'Counter'],
          activeIndex: -1,
          completedCount: 0,
        },
        tipBox: '🔁 Not solid Yellow yet? Spin Top to aim your next Ocean Friend & repeat the Ocean Rock chant!',
      },
    },

    // =========================================================================
    // STEP 7 — MARIO'S PIPE
    // =========================================================================
    {
      id: 's7-splash',
      chapterId: 'step7',
      isChapterCard: true,
      chapterBadge: 'STEP 7 OF 8',
      chapterEmoji: '🍄',
      chapterTitle: "Mario's Pipe",
      chapterSubtitle: 'Match all 4 top corner pairs with Mario, Luigi, Toad & a Bob-omb!',
      theme: 'mario',
      holdCue: 'HOLD: Yellow TOP · Matching Corner Pair in BACK · Left Thumb Top-Left!',
      ttsText: "Step Seven: Mario's Pipe! Get ready for Mario, Luigi, Toad, and an exploding Bah-bomb!",
      subtitleText: "**Step 7: Mario's Pipe** — Mario, Luigi, Toad & the Bob-omb Warp Pipe!",
      ttsRate: '+2%',
      prePauseSec: 0.3,
      postPauseSec: 0.5,
      cubeState: headlightsBase,
      sfxCues: [{ name: 'chapter_chime', delaySec: 0.05, volume: 0.85 }, { name: 'mario_pipe_down', anchorWord: 'Pipe', volume: 0.72 }],
      sidebar: { heading: "Step 7: Mario's Pipe" },
    },
    {
      id: 's7-concept-setup',
      chapterId: 'step7',
      chapterBadge: 'STEP 7 · SETUP',
      chapterTitle: 'Headlights in BACK + Left Thumb & 2 Warp Pipes!',
      theme: 'mario',
      holdCue: 'Matching Pair in BACK · Left Thumb on Top-Left!',
      ttsText:
        'Look around the four sides at ONLY the top-left and top-right corners — ignore the middle sticker between them! Spot a side where both top corners match like bright car headlights? Put that matching pair safely in the BACK! And if none of the sides match yet, just run this story once from anywhere to make a matching pair! Now rest your LEFT THUMB on the top-left Yellow corner — Left and Top NEVER move! Your right hand uses two Warp Pipes: the Right pipe goes straight down and up, and for the Front pipe, watch the RIGHT side of Front drop down on F and lift back up on F prime!',
      subtitleText:
        'Put **Matching Corners** in **BACK**, anchor **Left Thumb** top-left, and watch the **Right Pipe** & **Front Pipe**!',
      ttsRate: '-4%',
      prePauseSec: 0.2,
      postPauseSec: 0.85,
      cubeState: s7States[0],
      highlightCubies: ['1,1,-1', '-1,1,-1', '-1,1,1'],
      cameraFrom: CAM_BACK,
      cameraTo: CAM_DEFAULT,
      callouts: [
        { text: 'MATCHING PAIR IN BACK!', emoji: '🚗', xPct: 58, yPct: 12, color: 'blue' },
        { text: '👍 LEFT THUMB HERE (Never Moves!)', emoji: '🔒', xPct: 44, yPct: 86, color: 'gold', pulse: true },
      ],
      sidebar: {
        heading: 'Setup Before Jumping In!',
        bullets: [
          { icon: '🚗', title: '1. Matching Pair ("Headlights") in BACK', desc: 'Put the side with matching top-left & top-right corners in BACK! *(0 pairs? Run once from anywhere!)*', highlight: true },
          { icon: '👍', title: '2. Left Thumb on Top-Left', desc: 'Rest your Left Thumb on top-left of Yellow so **Left & Top NEVER move**!' },
          { icon: '🟩', title: '3. Watch the Two Warp Pipes', desc: '**Right Pipe (`R\'`/`R`)** and **Front Pipe (`F` drops right side DOWN, `F\'` lifts it UP!)**', highlight: true },
        ],
      },
    },
    {
      id: 's7-part1-down-boom',
      chapterId: 'step7',
      chapterBadge: 'MARIO’S PIPE · PART 1',
      chapterTitle: 'Into the Warp Pipe — Bob-omb KABOOM!!',
      theme: 'mario',
      holdCue: 'Mario ↓ (R\') · Luigi ↓ (F) · Toad ↓ (R\') · Bob-omb BOOM (B2)!',
      ttsText:
        'Part One — into the Warp Pipe! One: Mario jumps DOWN the Right pipe! Two: Luigi jumps DOWN the Front pipe — watch that right side drop! Three: Toad jumps DOWN the Right pipe right behind them! Four: OH NO — a Bah-bomb! Flip the Back TWICE — KABOOM!! The room flips upside down!',
      subtitleText:
        '1. **Mario ↓ (`R\'`)** · 2. **Luigi ↓ (`F`)** · 3. **Toad ↓ (`R\'`)** · 4. **Bob-omb KABOOM!! (`B2`)**',
      ttsRate: '+1%',
      prePauseSec: 0.2,
      postPauseSec: 0.9,
      cubeState: s7States[0],
      cameraFrom: CAM_DEFAULT,
      cameraTo: CAM_DEFAULT,
      moves: [
        { move: "R'", anchorWord: 'Mario', durationSec: 0.85, sfx: 'mario_pipe_down', burst: 'pipe_down', moveTrackIndex: 0 },
        { move: 'F', anchorWord: 'Luigi', durationSec: 0.85, sfx: 'mario_pipe_down', burst: 'pipe_down', moveTrackIndex: 1 },
        { move: "R'", anchorWord: 'Toad', durationSec: 0.85, sfx: 'mario_pipe_down', burst: 'pipe_down', moveTrackIndex: 2 },
        { move: 'B2', anchorWord: 'KABOOM', anchorOffsetSec: -0.15, durationSec: 1.05, sfx: 'bobomb_boom', burst: 'bobomb_boom', moveTrackIndex: 3 },
      ],
      sidebar: {
        heading: 'Part 1: Going Down the Pipe!',
        bullets: [
          { icon: '🔴', title: '1. Mario ↓ (R\')', desc: 'Right side DOWN into the Right Warp Pipe!', highlight: true },
          { icon: '🟢', title: '2. Luigi ↓ (F)', desc: 'Front CW (right side drops DOWN) into the Front Pipe!' },
          { icon: '🍄', title: '3. Toad ↓ (R\')', desc: 'Right side DOWN right behind Mario & Luigi!' },
          { icon: '💣', title: '4. Bob-omb KABOOM! (B2)', desc: 'Flip Back TWICE (180°) — the room flips upside down!', highlight: true },
        ],
        moveTrack: {
          title: "Mario's Pipe (9 Beats)",
          moves: s7One.moves,
          labels: marioMoveLabels,
          activeIndex: 0,
          completedCount: 0,
        },
      },
    },
    {
      id: 's7-part2-rescue',
      chapterId: 'step7',
      chapterBadge: 'MARIO’S PIPE · PART 2',
      chapterTitle: 'Blast Back Up, Save Toad & Fix the Pipe!',
      theme: 'mario',
      holdCue: 'Mario ↑ (R) · Luigi ↑ (F\') · Save Toad (R\') · Fix Boom (B2) · Flip Pipe (R2)!',
      ttsText:
        'Part Two — escape! Five: Mario blasts back UP the Right pipe! Six: Luigi blasts back UP the Front pipe! WAIT A SECOND — where is Toad?! Oh no, Toad got knocked dizzy by the Bah-bomb! Seven: Mario dives right back DOWN the Right pipe to rescue him! Eight: Together they flip the Back TWICE to fix the boom! Nine: Double-flip Right TWICE to escape and fix the pipe! ONE-UP!! Every single side now has matching corner pairs!',
      subtitleText:
        '5. **Mario ↑ (`R`)** · 6. **Luigi ↑ (`F\'`)** · 7. **Wait, Toad! (`R\'`)** · 8. **Fix Boom (`B2`)** · 9. **Flip Pipe (`R2`)**!',
      ttsRate: '+1%',
      prePauseSec: 0.2,
      postPauseSec: 1.0,
      cubeState: s7States[4],
      cameraFrom: CAM_DEFAULT,
      cameraTo: { azimuth: 0.85, elevation: 0.44, radius: 7.5 },
      sfxCues: [{ name: 'record_scratch', anchorWord: 'WAIT', anchorOffsetSec: -0.05, volume: 0.78 }],
      burstCues: [{ kind: 'dizzy_toad', anchorWord: 'WAIT', durationSec: 2.6 }],
      moves: [
        { move: 'R', anchorWord: 'Mario', anchorOcc: 1, durationSec: 0.85, sfx: 'mario_jump_up', burst: 'pipe_up', moveTrackIndex: 4 },
        { move: "F'", anchorWord: 'Luigi', anchorOcc: 1, durationSec: 0.85, sfx: 'mario_jump_up', burst: 'pipe_up', moveTrackIndex: 5 },
        { move: "R'", anchorWord: 'Seven', anchorOffsetSec: 0.3, durationSec: 0.85, sfx: 'mario_pipe_down', burst: 'pipe_down', moveTrackIndex: 6 },
        { move: 'B2', anchorWord: 'Eight', anchorOffsetSec: 0.3, durationSec: 1.0, sfx: 'match_sparkle', burst: 'sparkle', moveTrackIndex: 7 },
        { move: 'R2', anchorWord: 'Nine', anchorOffsetSec: 0.3, durationSec: 1.05, sfx: 'mario_1up', burst: 'one_up', moveTrackIndex: 8 },
      ],
      sidebar: {
        heading: 'Part 2: Rescue Toad & Fix the Pipe!',
        bullets: [
          { icon: '⬆️', title: '5 & 6. Mario ↑ (R) · Luigi ↑ (F\')', desc: 'Mario & Luigi blast back out of the pipes!' },
          { icon: '💫', title: '7. Wait — Toad! (R\')', desc: 'Mario jumps back DOWN Right to save dizzy Toad!', highlight: true },
          { icon: '✨', title: '8. Fix the Boom (B2) · 9. Flip Pipe (R2)', desc: 'Flip Back 180°, then Double-Flip Right 180° — **ALL 4 Corner Pairs Match!**', highlight: true },
        ],
        moveTrack: {
          title: "Mario's Pipe (9 Beats)",
          moves: s7One.moves,
          labels: marioMoveLabels,
          activeIndex: 4,
          completedCount: 4,
        },
        chantBox: '🍄 "Mario↓ Luigi↓ Toad↓ BOOM! Mario↑ Luigi↑ Save Toad! Fix Boom, Flip Pipe!"',
      },
    },

    // =========================================================================
    // STEP 8 — OLIVER'S FINAL BATTLE (100% SPOILER-FREE!)
    // =========================================================================
    {
      id: 's8-splash',
      chapterId: 'step8',
      isChapterCard: true,
      chapterBadge: 'STEP 8 OF 8 · GRAND FINALE',
      chapterEmoji: '🏆',
      chapterTitle: "Oliver's Final Battle",
      chapterSubtitle: "Open the Gateway, Grab 3 Golden Glims, Mitey's 5-Hit Counter & Fireball!",
      theme: 'oliver',
      holdCue: "HOLD: Yellow TOP (Drippy's Lantern) · Solved Side in BACK (Ding Dong Dell)!",
      ttsText: "Step Eight — The Grand Finale! Oliver's Final Battle! Only eleven moves left to solve the entire Rubik's Cube!",
      subtitleText: "**Step 8: Oliver's Final Battle** — 4 Epic Phases to Solve the Cube! 🏆",
      ttsRate: '+2%',
      prePauseSec: 0.3,
      postPauseSec: 0.55,
      cubeState: solved,
      sfxCues: [{ name: 'chapter_chime', delaySec: 0.05, volume: 0.85 }, { name: 'gateway_portal', anchorWord: 'Battle', volume: 0.72 }],
      sidebar: { heading: "Step 8: Oliver's Final Battle" },
    },
    {
      id: 's8-concept-setup',
      chapterId: 'step8',
      chapterBadge: 'STEP 8 · SETUP',
      chapterTitle: "Drippy's Lantern & Ding Dong Dell in BACK!",
      theme: 'oliver',
      holdCue: '1 Solved Side in BACK (0 solved? Cast once first!)',
      ttsText:
        "Hold Yellow on top like Drippie's glowing lantern! First, spin Top so all four corner pairs sit right above their matching side centers. Now check around the cube: do you see ONE completely solid solved side with all nine stickers matching? That is Ding Dong Dell! Turn your whole cube so Ding Dong Dell sits safely in the BACK behind you! If zero sides are solid yet, no problem — just cast Oliver’s spell once from anywhere to build Ding Dong Dell first! And remember the easy rhythm: just like the Yellow Fish, you ONLY alternate Right and Top!",
      subtitleText:
        "Yellow TOP (**Drippy's Lantern**) · Put **1 Completely Solved Side** (**Ding Dong Dell**) in **BACK**! Only alternate **Right & Top**!",
      ttsRate: '-4%',
      prePauseSec: 0.2,
      postPauseSec: 0.85,
      cubeState: s8States[0],
      highlightCubies: ['0,1,1', '1,1,0', '-1,1,0'],
      cameraFrom: CAM_BACK,
      cameraTo: CAM_DEFAULT,
      callouts: [
        { text: "🏮 DRIPPY'S LANTERN (Yellow TOP)", emoji: '✨', xPct: 48, yPct: 14, color: 'gold', pulse: true },
        { text: '🏰 DING DONG DELL (Solved in BACK!)', emoji: '🛡️', xPct: 70, yPct: 28, color: 'blue' },
      ],
      sidebar: {
        heading: 'Battle Setup (Before Casting!)',
        bullets: [
          { icon: '🏮', title: "1. Drippy's Lantern on TOP", desc: 'Keep your solid Yellow face on top the whole time!' },
          { icon: '🏰', title: '2. Ding Dong Dell in BACK', desc: 'Put the **1 completely solid solved side** in the BACK! *(0 solved? Cast once first!)*', highlight: true },
          { icon: '🎵', title: '3. Easy Alternating Rhythm', desc: 'ONLY alternate **Right · Top · Right · Top...** (Flip · 3 Clocks · 5 Counters · Clock, Counter!)', highlight: true },
        ],
      },
    },
    {
      id: 's8-phase1-2',
      chapterId: 'step8',
      chapterBadge: 'BATTLE · PHASES 1 & 2',
      chapterTitle: 'Phase 1: Gateway FLIP · Phase 2: 3 Golden Glims!',
      theme: 'oliver',
      holdCue: 'Gateway FLIP (R2) → 3 Clockwise Turns (U · R · U)!',
      ttsText:
        "Let’s cast Oliver’s Final Battle! Phase One — Open the Gateway! Oliver waves his wand and flips the Right side TWICE — one hundred eighty degrees — to open the portal! Phase Two — Drippie shouts, Grab three Golden Glims, Ollie! Turn CLOCKWISE three times in a row: First, Top Left... Second, Right Up... Third, Top Left — fully charged!",
      subtitleText:
        '**Phase 1:** Gateway FLIP (`R2`)! **Phase 2:** 3 Golden Glims Clockwise — **1 (`U`) · 2 (`R`) · 3 (`U`)**!',
      ttsRate: '+0%',
      prePauseSec: 0.2,
      postPauseSec: 0.8,
      cubeState: s8States[0],
      cameraFrom: CAM_DEFAULT,
      cameraTo: CAM_DEFAULT,
      moves: [
        { move: 'R2', anchorWord: 'flips', durationSec: 1.05, sfx: 'gateway_portal', burst: 'gateway_portal', moveTrackIndex: 0 },
        { move: 'U', anchorWord: 'First', anchorOffsetSec: 0.25, durationSec: 0.8, sfx: 'glim_1', burst: 'golden_glim', moveTrackIndex: 1 },
        { move: 'R', anchorWord: 'Second', anchorOffsetSec: 0.25, durationSec: 0.8, sfx: 'glim_2', burst: 'golden_glim', moveTrackIndex: 2 },
        { move: 'U', anchorWord: 'Third', anchorOffsetSec: 0.25, durationSec: 0.85, sfx: 'glim_3', burst: 'golden_glim', moveTrackIndex: 3 },
      ],
      sidebar: {
        heading: 'Phases 1 & 2: Portal & Golden Glims',
        bullets: [
          { icon: '🌀', title: 'Phase 1 — Gateway FLIP (R2)', desc: 'Flip Right side **TWICE (180°)** to open the magic portal!', highlight: true },
          { icon: '✨', title: 'Phase 2 — 3 Golden Glims (U · R · U)', desc: '3 **CLOCKWISE** turns: Top Left (`U`), Right Up (`R`), Top Left (`U`)!', highlight: true },
        ],
        moveTrack: {
          title: "Oliver's Final Battle (11 Moves)",
          moves: s8One.moves,
          labels: oliverMoveLabels,
          activeIndex: 0,
          completedCount: 0,
        },
      },
    },
    {
      id: 's8-phase3-4',
      chapterId: 'step8',
      chapterBadge: 'BATTLE · PHASES 3 & 4',
      chapterTitle: "Mitey's 5-Hit Counter & Fireball Victory!!",
      theme: 'oliver',
      holdCue: "5 Counters (R' U' R' U' R') → Fireball (U) → Close Gate (R')!",
      ttsText:
        "Phase Three — Shadar strikes! Mighty leaps in with FIVE counter-clockwise hits — notice it starts AND ends slashing Right DOWN! Count them: One, Right Down... Two, Top Right... Three, Right Down... Four, Top Right... Five, Right Down! Now Phase Four — THE FINISHER! Spin Top clockwise to blast a giant FIREBALL... and pull Right Down to slam the Gateway shut! BOOM!! EVERY SINGLE SIDE IS SOLVED!!",
      subtitleText:
        "**Phase 3:** Mitey's 5 Counters (`R' U' R' U' R'`)! **Phase 4:** **FIREBALL (`U`)** & **Close Gate (`R'`)** → **SOLVED!! 🏆**",
      ttsRate: '+2%',
      prePauseSec: 0.2,
      postPauseSec: 1.45,
      cubeState: s8States[4],
      cameraFrom: CAM_DEFAULT,
      cameraTo: { azimuth: 0.95, elevation: 0.48, radius: 7.4 },
      moves: [
        { move: "R'", anchorWord: 'One', durationSec: 0.72, sfx: 'mitey_slash_1', burst: 'mitey_slash', moveTrackIndex: 4 },
        { move: "U'", anchorWord: 'Two', durationSec: 0.72, sfx: 'mitey_slash_2', burst: 'mitey_slash', moveTrackIndex: 5 },
        { move: "R'", anchorWord: 'Three', anchorOcc: 2, durationSec: 0.72, sfx: 'mitey_slash_3', burst: 'mitey_slash', moveTrackIndex: 6 },
        { move: "U'", anchorWord: 'Four', anchorOcc: 1, durationSec: 0.72, sfx: 'mitey_slash_4', burst: 'mitey_slash', moveTrackIndex: 7 },
        { move: "R'", anchorWord: 'Five', durationSec: 0.78, sfx: 'mitey_slash_5', burst: 'mitey_slash', moveTrackIndex: 8 },
        { move: 'U', anchorWord: 'FIREBALL', anchorOffsetSec: -0.15, durationSec: 0.9, sfx: 'fireball_blast', burst: 'fireball', moveTrackIndex: 9 },
        { move: "R'", anchorWord: 'slam', anchorOffsetSec: -0.1, durationSec: 0.95, sfx: 'gate_lock', burst: 'confetti', moveTrackIndex: 10 },
      ],
      sfxCues: [{ name: 'victory_fanfare', anchorWord: 'BOOM', anchorOffsetSec: -0.05, volume: 0.92 }],
      burstCues: [{ kind: 'confetti', anchorWord: 'BOOM', durationSec: 5.0 }],
      sidebar: {
        heading: 'Phases 3 & 4: Counter-Attack & WIN!',
        bullets: [
          { icon: '⚔️', title: "Phase 3 — Mitey's 5-Hit Counter", desc: "**5 COUNTER-clockwise** hits (`R' U' R' U' R'`) — starts & ends slashing Right DOWN!", highlight: true },
          { icon: '🔥', title: 'Phase 4 — Fireball (U) & Close Gate (R\')', desc: 'Top Clockwise blasts **Fireball**, Right Down slams the portal shut → **VICTORY!!**', highlight: true },
        ],
        moveTrack: {
          title: "Oliver's Final Battle (11 Moves)",
          moves: s8One.moves,
          labels: oliverMoveLabels,
          activeIndex: 4,
          completedCount: 4,
        },
        chantBox: '🏆 "Gateway FLIP · 3 Glims · 5 Counters · Fireball · Close!"',
      },
    },
    {
      id: 'outro-champion',
      chapterId: 'outro',
      chapterBadge: 'CUBE CHAMPION! 🏆',
      chapterTitle: 'Boss Phase 2 Tip & You Did It!!',
      theme: 'adventure',
      holdCue: 'All 6 Sides 100% Solved — Way to Go!',
      ttsText:
        "One last pro tip: half the time, the three top edges need one extra lap — so if your cube is not solved after round one, that is just Boss Phase Two! Keep Ding Dong Dell in the back and cast Oliver’s Final Battle one more time to win! Amazing job — you now know all eight steps to solve any three by three Rubik’s Cube! Replay any chapter whenever you want, check your wall poster for quick hints, and have fun solving!",
      subtitleText:
        "**Boss Phase 2?** Keep **Ding Dong Dell** in BACK & cast once more! Congrats — you know all **8 Steps**! 🎉🏆",
      ttsRate: '-1%',
      prePauseSec: 0.3,
      postPauseSec: 1.5,
      cubeState: solved,
      cameraFrom: { azimuth: 0.56, elevation: 0.44, radius: 7.4 },
      cameraTo: { azimuth: 0.56, elevation: 0.44, radius: 7.4 },
      orbitSpinSpeed: 0.68,
      burstCues: [{ kind: 'confetti', delaySec: 0.1, durationSec: 30 }],
      sidebar: {
        heading: '🏆 All 8 Steps Mastered!',
        bullets: [
          { icon: '🌼', title: '1. The Daisy → 2. White Plus', desc: 'Park 4 White Cars, match petal tips & double-flip!' },
          { icon: '🐕', title: '3. Lost Dogs → 4. ABC’s Sandwich', desc: 'Walk 4 Dogs home, solve middle edges with A-B-C-D-E-F!' },
          { icon: '🐟', title: '5. Furry Yellow Plus → 6. Yellow Fish', desc: 'FUR-URF + 4 Ocean Friends = solid Yellow top!' },
          { icon: '🏆', title: "7. Mario's Pipe → 8. Oliver's Final Battle", desc: 'Match headlights, open the Gateway, and WIN!!', highlight: true },
        ],
        chantBox: '🎲 Scramble it up and try Step 1 right now — you’ve got this!',
      },
    },
  ]

  return beats
}
