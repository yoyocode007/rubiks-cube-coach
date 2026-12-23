import { applyMoves, createSolvedCube, invertMoves, parseMoveSequence } from '../cube/cubeModel'
import type { BeginnerStageId, CubeState, Move } from '../cube/types'

export type MiniDiagramKind =
  | 'daisy-middle'
  | 'daisy-bottom'
  | 'daisy-flipped'
  | 'cross-match'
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
  cases: TutorialCaseCard[]
}

function fromSolvedUndo(movesStr: string): { setupState: CubeState; demoMoves: Move[] } {
  const demoMoves = parseMoveSequence(movesStr)
  const setupState = applyMoves(createSolvedCube(), invertMoves(demoMoves))
  return { setupState, demoMoves }
}

/**
 * Helper to construct a clean Daisy state (4 white petals on U) and undo a small demo sequence.
 */
function createCleanDaisyBase(): CubeState {
  // Start from solved cube (White cross on D) and flip all 4 white cross edges up to U via F2 R2 B2 L2
  return applyMoves(createSolvedCube(), parseMoveSequence('F2 R2 B2 L2'))
}

function fromDaisyUndo(movesStr: string): { setupState: CubeState; demoMoves: Move[] } {
  const demoMoves = parseMoveSequence(movesStr)
  const setupState = applyMoves(createCleanDaisyBase(), invertMoves(demoMoves))
  return { setupState, demoMoves }
}

export const CURRICULUM_STAGES: readonly StageLesson[] = [
  {
    id: 1,
    title: 'Step 1: The Daisy',
    shortTitle: 'The Daisy',
    accentHex: '#EAB308',
    goalTitle: 'Put 4 White petals around the Yellow center!',
    goalSummary:
      'Hold the Yellow center on TOP. Find the 4 edge pieces with White stickers and move them up around the Yellow center so the top looks like a bright Daisy flower. Corners do NOT matter yet!',
    holdCue: 'Yellow center on TOP, White center on BOTTOM',
    magicPhrase: 'Make room on top first so you don\'t bump off a petal you already placed!',
    cases: [
      (() => {
        const { setupState, demoMoves } = fromDaisyUndo('R')
        return {
          id: 'daisy-mid',
          title: 'White edge in the Middle layer',
          subtitle: '1 quick lift straight to the top!',
          diagram: 'daisy-middle' as const,
          explanation:
            'Spot a White edge sticker sitting on the right side of the Front face. Check that the top-right spot is empty, then lift the Right side UP!',
          kidPhrase: 'Elevator up! Right Side UP puts the petal right onto the Daisy.',
          setupState,
          demoMoves,
          highlightCubies: ['1,0,1', '1,1,0'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = fromDaisyUndo('F2')
        return {
          id: 'daisy-bot',
          title: 'White edge hiding on the Bottom',
          subtitle: 'Double-spin it straight to the top!',
          diagram: 'daisy-bottom' as const,
          explanation:
            'Found a White edge pointing down on the bottom? Line up an empty spot on the front of the Yellow top, then turn the Front face TWICE (180°)!',
          kidPhrase: 'Double spin (180°) launches a bottom petal right to the top!',
          setupState,
          demoMoves,
          highlightCubies: ['0,-1,1', '0,1,1'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = fromDaisyUndo("F U R")
        return {
          id: 'daisy-flip',
          title: 'White edge on Top, but flipped sideways',
          subtitle: 'Move it to the middle, make room, lift UP!',
          diagram: 'daisy-flipped' as const,
          explanation:
            'If a White edge is already on the top layer with White facing YOU instead of UP: turn the Front face once to put it in the middle, turn Top to make room, then lift the Right side UP!',
          kidPhrase: 'Front once → make room → Right UP!',
          setupState,
          demoMoves,
          highlightCubies: ['0,1,1', '1,0,1', '1,1,0'],
        }
      })(),
    ],
  },
  {
    id: 2,
    title: 'Step 2: White Cross',
    shortTitle: 'White Cross',
    accentHex: '#0EA5E9',
    goalTitle: 'Match each petal\'s side color and flip it down!',
    goalSummary:
      'Keep Yellow on TOP! Look at the side color attached to one White petal on your Daisy. Spin the Top layer until that side color matches its matching center, then spin that Front face TWICE (180°)!',
    holdCue: 'Keep Yellow on TOP — White Cross builds automatically on the BOTTOM!',
    magicPhrase: 'Match the side color FIRST, then flip Front TWICE (180°)!',
    cases: [
      (() => {
        // 3 petals already flipped down, Green petal on U at UL -> U' aligns Green with Green center, then F2 drops it!
        const demoMoves = parseMoveSequence("U' F2")
        const setupState = applyMoves(createSolvedCube(), invertMoves(demoMoves))
        return {
          id: 'cross-match-flip',
          title: 'Match the side color & flip down!',
          subtitle: 'Line up Green-on-Green, then turn Front twice',
          diagram: 'cross-match' as const,
          explanation:
            'Turn the Top layer until the Green sticker under the White petal sits right above the Green center sticker. Now turn the Front face TWICE so White drops down to the bottom!',
          kidPhrase: 'Color matches center? Flip Front 180° — boom, petal locked!',
          setupState,
          demoMoves,
          highlightCubies: ['-1,1,0', '0,1,1', '0,-1,1'],
        }
      })(),
      (() => {
        // Show 2 petals left: Green needs U + F2, then turn cube to Orange (y) + U' + F2
        const demoMoves = parseMoveSequence('U F2 y U F2')
        const setupState = applyMoves(createSolvedCube(), invertMoves(demoMoves))
        return {
          id: 'cross-two-petals',
          title: 'Finish multiple petals around the cube',
          subtitle: 'Match, flip twice, turn cube, repeat!',
          diagram: 'cross-match' as const,
          explanation:
            'After flipping one petal down to the White Cross, turn the whole cube to the next side color, line up its White petal, and flip it twice too. Do all 4 petals!',
          kidPhrase: 'Do all 4 colors (Green, Orange, Blue, Red) to complete the White Cross!',
          setupState,
          demoMoves,
          highlightCubies: ['0,1,1', '0,-1,1', '1,1,0'],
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
      'Find a corner in the Top layer that has a White sticker. Spin the Top layer until it sits directly above the two matching side centers, then use the Right Trigger (or Left Trigger) until it clicks neatly into the bottom!',
    holdCue: 'Yellow on TOP, White Cross on BOTTOM',
    magicPhrase: 'Right Trigger: Right UP, Top LEFT, Right DOWN, Top RIGHT!',
    cases: [
      (() => {
        const { setupState, demoMoves } = fromSolvedUndo("R U R' U'")
        return {
          id: 'corner-right',
          title: 'White sticker faces RIGHT',
          subtitle: 'Just 1× Right Trigger drops it right in!',
          diagram: 'corner-right' as const,
          explanation:
            'The White-Green-Orange corner is directly above the Green & Orange centers, and its White sticker faces RIGHT. Do ONE Right Trigger and watch it snap cleanly into place!',
          kidPhrase: 'White on Right? 1 Right Trigger: Up, Left, Down, Right!',
          algorithmLabel: 'Right Trigger',
          setupState,
          demoMoves,
          highlightCubies: ['1,1,1', '1,-1,1'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = fromSolvedUndo("L' U' L U")
        return {
          id: 'corner-left',
          title: 'White sticker faces LEFT',
          subtitle: 'Just 1× Left Trigger drops it right in!',
          diagram: 'corner-left' as const,
          explanation:
            'The White-Green-Red corner sits on the front-left above the Green & Red centers, and its White sticker faces LEFT. Do ONE Left Trigger!',
          kidPhrase: 'White on Left? 1 Left Trigger: Left Up, Top Right, Left Down, Top Left!',
          algorithmLabel: 'Left Trigger',
          setupState,
          demoMoves,
          highlightCubies: ['-1,1,1', '-1,-1,1'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = fromSolvedUndo("R U R' U' R U R' U' R U R' U'")
        return {
          id: 'corner-top',
          title: 'White sticker points UP on top',
          subtitle: 'Do the Right Trigger 3 times!',
          diagram: 'corner-top' as const,
          explanation:
            'White is pointing straight up at the ceiling! No worries — just do the Right Trigger 3 times in a row while keeping it on the front-right.',
          kidPhrase: 'White pointing UP? Count 1... 2... 3 Right Triggers!',
          algorithmLabel: 'Right Trigger × 3',
          setupState,
          demoMoves,
          highlightCubies: ['1,1,1', '1,-1,1'],
        }
      })(),
      (() => {
        // Corner twisted in DFR: pop with Right Trigger, then drop back with 3x or 1x Right Trigger
        // Applying 2x Right Trigger from solved twists DFR in place; undoing takes 4x Right Trigger (1 pop + 3 insert? No, 1 pop puts White on R, then 1 more inserts -> total 2!)
        const { setupState, demoMoves } = fromSolvedUndo("R U R' U' R U R' U'")
        return {
          id: 'corner-stuck',
          title: 'White corner stuck or twisted in the Bottom',
          subtitle: 'Pop it up with Right Trigger, then drop it back in!',
          diagram: 'corner-stuck' as const,
          explanation:
            'Sometimes a White corner is already on the bottom but twisted the wrong way. Hold it at the front-right and do 1 Right Trigger to pop it up, then 1 more Right Trigger to click it home!',
          kidPhrase: 'Stuck in the bottom? Right Trigger pops it right out!',
          algorithmLabel: 'Right Trigger × 2',
          setupState,
          demoMoves,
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
      'Find a Top-layer edge with NO Yellow on it. Match its front color to its center to make a big upside-down T. Look at its top color to see if it needs to slide RIGHT or LEFT!',
    holdCue: 'Yellow on TOP, solved White face on BOTTOM',
    magicPhrase: 'Push Top AWAY → Trigger on that side → Turn cube → Opposite Trigger!',
    cases: [
      (() => {
        const { setupState, demoMoves } = fromSolvedUndo("U R U R' U' y L' U' L U")
        return {
          id: 'mid-right',
          title: 'Edge needs to go RIGHT',
          subtitle: 'Top LEFT → Right Trigger → Turn cube → Left Trigger',
          diagram: 'middle-right' as const,
          explanation:
            'The Green-Orange edge matches Green in front, and Orange is on the RIGHT! Push Top AWAY (Left), do Right Trigger, turn the cube left so Orange faces you, then do Left Trigger!',
          kidPhrase: 'Going RIGHT? Away Left, Right Trigger, turn cube, Left Trigger!',
          algorithmLabel: 'Middle Edge Right',
          setupState,
          demoMoves,
          highlightCubies: ['0,1,1', '1,0,1'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = fromSolvedUndo("U' L' U' L U y' R U R' U'")
        return {
          id: 'mid-left',
          title: 'Edge needs to go LEFT',
          subtitle: 'Top RIGHT → Left Trigger → Turn cube → Right Trigger',
          diagram: 'middle-left' as const,
          explanation:
            'The Green-Red edge matches Green in front, and Red is on the LEFT! Push Top AWAY (Right), do Left Trigger, turn the cube right so Red faces you, then do Right Trigger!',
          kidPhrase: 'Going LEFT? Away Right, Left Trigger, turn cube, Right Trigger!',
          algorithmLabel: 'Middle Edge Left',
          setupState,
          demoMoves,
          highlightCubies: ['0,1,1', '-1,0,1'],
        }
      })(),
      (() => {
        // Flip FR edge in place (insert a top edge into FR, then re-insert FR cleanly)
        // Construct clean state with FR flipped: apply Middle-Edge-Right twice? Easier: apply exact demoMoves inverted!
        const demoMoves = parseMoveSequence("U R U R' U' y L' U' L U U y' U R U R' U' y L' U' L U")
        const setupState = applyMoves(createSolvedCube(), invertMoves(demoMoves))
        return {
          id: 'mid-stuck',
          title: 'Edge is stuck or flipped in the Middle',
          subtitle: 'Pop it up to the Top, then slide it back in!',
          diagram: 'middle-stuck' as const,
          explanation:
            'If a middle edge is in the wrong slot or flipped backward, put it on the front-right and run the Right Edge move once to pop it out onto the top layer — then slide it right back home!',
          kidPhrase: 'Stuck in the middle? Pop it out with the exact same move!',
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
      'Look ONLY at the 4 edge stickers around the Yellow center (ignore the Yellow corners!). You will always see one of 3 shapes: a Dot, an L-Shape, or a Bar. Use ONE magic move: Front Clockwise + Right Trigger + Front Counter-Clockwise!',
    holdCue: 'Yellow on TOP — ignore Yellow corners for now!',
    magicPhrase: 'Dot → L-Shape (9 o\'clock) → Horizontal Bar (—) → Yellow Cross (+)!',
    cases: [
      (() => {
        const { setupState, demoMoves } = fromSolvedUndo("F R U R' U' F'")
        return {
          id: 'yc-bar',
          title: 'Yellow Bar (Horizontal Line —)',
          subtitle: 'Hold it flat left-to-right → 1 magic move = Cross!',
          diagram: 'yellow-bar' as const,
          explanation:
            'Hold the Yellow Bar horizontally across the middle (like a minus sign —, NOT up and down!). Do Front Clockwise, Right Trigger, Front Counter-Clockwise!',
          kidPhrase: 'Flat bar across? Front CW + Right Trigger + Front CCW = Yellow Cross!',
          algorithmLabel: "F + Right Trigger + F'",
          setupState,
          demoMoves,
          highlightCubies: ['0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
        }
      })(),
      (() => {
        const { setupState, demoMoves } = fromSolvedUndo("F R U R' U' F' F R U R' U' F'")
        return {
          id: 'yc-lshape',
          title: 'Yellow L-Shape (9 o\'clock)',
          subtitle: 'Point the L to Back & Left → 2 magic moves = Cross!',
          diagram: 'yellow-l' as const,
          explanation:
            'Turn the Top layer so the two Yellow edges sit in the BACK and LEFT (like 9 o\'clock on a clock!). Do the magic move once to make a Horizontal Bar, then once more to finish the Yellow Cross!',
          kidPhrase: '9 o\'clock L-Shape → Magic Move → Bar → Magic Move → Cross!',
          algorithmLabel: "(F + Right Trigger + F') × 2",
          setupState,
          demoMoves,
          highlightCubies: ['0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
        }
      })(),
      (() => {
        // From solved cube, invert (F R U R' U' F' + U2 + F R U R' U' F' + F R U R' U' F') -> produces exact Yellow Dot!
        const demoMoves = parseMoveSequence("F R U R' U' F' U2 F R U R' U' F' F R U R' U' F'")
        const setupState = applyMoves(createSolvedCube(), invertMoves(demoMoves))
        return {
          id: 'yc-dot',
          title: 'Yellow Dot (center only)',
          subtitle: 'Do the magic move once to grow an L-Shape!',
          diagram: 'yellow-dot' as const,
          explanation:
            'Only the Yellow center dot is facing up? Do the magic move from any side — it immediately creates an L-Shape! Line the L-Shape up at 9 o\'clock and finish the Cross.',
          kidPhrase: 'Dot → Magic Move → L-Shape → Bar → Cross! One move does it all!',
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
    goalTitle: 'Line up all 4 Yellow Cross side colors!',
    goalSummary:
      'Spin the Top layer until at least TWO Yellow Cross edges match their side centers. Either two neighbors match (put them in BACK and RIGHT!), or two opposite sides match.',
    holdCue: 'Put the 2 matching sides in the BACK and on the RIGHT!',
    magicPhrase: 'Sune Rhythm: Up, Left, Down, Left, Up, Left-Left, Down — then Top Left!',
    cases: [
      (() => {
        const { setupState, demoMoves } = fromSolvedUndo("R U R' U R U2 R' U")
        return {
          id: 'ye-adj',
          title: '2 Neighboring edges match',
          subtitle: 'Put matching sides in BACK & RIGHT → Sune + Top Left!',
          diagram: 'edges-adjacent' as const,
          explanation:
            'Blue (Back) and Orange (Right) match their centers, while Green (Front) and Red (Left) are swapped! Do Sune (Up, Left, Down, Left, Up, Left-Left, Down) plus one last Top Left turn!',
          kidPhrase: 'Good neighbors in BACK & RIGHT! Sune + Top Left fixes all 4!',
          algorithmLabel: 'Sune + U',
          setupState,
          demoMoves,
          highlightCubies: ['0,1,1', '-1,1,0', '0,1,-1', '1,1,0'],
        }
      })(),
      (() => {
        // Opposite match setup: Sune turns Opposite (F,B match) into Adjacent (F,R match), y' puts them at R,B, then Sune + U solves!
        const demoMoves = parseMoveSequence("R U R' U R U2 R' y' R U R' U R U2 R' U")
        const setupState = applyMoves(createSolvedCube(), invertMoves(demoMoves))
        return {
          id: 'ye-opp',
          title: '2 Opposite edges match (across from each other)',
          subtitle: 'Do Sune once to get 2 neighbors, then finish!',
          diagram: 'edges-opposite' as const,
          explanation:
            'When the two matching edges are across from each other, do Sune ONCE from anywhere — then spin Top to find two matching neighbors, hold them in Back & Right, and do Sune + Top Left!',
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
    goalTitle: 'Put the last 4 corners in place and twist them home!',
    goalSummary:
      'First, check which top corners have the right 3 colors for their corner spot (even if twisted!). Hold a good corner at Front-Right and do the Corner Switcher until all 4 match. Then flip the cube upside-down and twist each corner home with the Right Trigger!',
    holdCue: 'Part 1: Yellow on TOP → Part 2: Flip UPSIDE-DOWN (White on TOP)!',
    magicPhrase: 'Flip upside-down, do Right Trigger till Yellow faces down, turn ONLY the Bottom layer!',
    cases: [
      (() => {
        const { setupState, demoMoves } = fromSolvedUndo("U R U' L' U R' U' L")
        return {
          id: 'yc-one-good',
          title: 'Part A: 1 Corner is in the right spot',
          subtitle: 'Hold good corner Front-Right → Corner Switcher!',
          diagram: 'corners-one' as const,
          explanation:
            'Hold the 1 matching corner at the FRONT-RIGHT so it stays safe! Do the Corner Switcher (Top Left, Right Up, Top Right, Left Up, Top Left, Right Down, Top Right, Left Down) to cycle the other 3 corners into place.',
          kidPhrase: 'Front-Right stays safe while the other 3 corners play musical chairs!',
          algorithmLabel: 'Corner Switcher (Niklas)',
          setupState,
          demoMoves,
          highlightCubies: ['1,1,1', '-1,1,1', '-1,1,-1', '1,1,-1'],
        }
      })(),
      (() => {
        // Flip cube upside-down (z2), twist 2 yellow corners (2x RT on first, D, 4x RT on second, D') -> SOLVED!
        const demoMoves = parseMoveSequence(
          "z2 R U R' U' R U R' U' D R U R' U' R U R' U' R U R' U' R U R' U' D'",
        )
        const setupState = applyMoves(createSolvedCube(), invertMoves(demoMoves))
        return {
          id: 'yc-twist-finale',
          title: 'Part B: Grand Finale — Twist Yellow Corners Home!',
          subtitle: 'Flip upside-down + Right Trigger + turn ONLY Bottom!',
          diagram: 'corners-twist' as const,
          explanation:
            'All 4 corners are in their right spots, just twisted! Flip the cube UPSIDE-DOWN (White on top). Do Right Trigger until Yellow faces DOWN, then turn ONLY the Bottom layer to slide the next corner in. Watch the whole cube magically solve!',
          kidPhrase: 'DON\'T panic if the top looks messy — it snaps right back on the last corner!',
          algorithmLabel: 'Flip + Right Trigger Finale',
          setupState,
          demoMoves,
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
