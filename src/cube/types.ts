export type Color = 'W' | 'Y' | 'G' | 'B' | 'R' | 'O'

export type Face = 'U' | 'R' | 'F' | 'D' | 'L' | 'B'

export type FaceMove =
  | 'U' | "U'" | 'U2'
  | 'D' | "D'" | 'D2'
  | 'R' | "R'" | 'R2'
  | 'L' | "L'" | 'L2'
  | 'F' | "F'" | 'F2'
  | 'B' | "B'" | 'B2'

export type SliceMove =
  | 'E' | "E'" | 'E2'
  | 'M' | "M'" | 'M2'

export type RotationMove =
  | 'x' | "x'" | 'x2'
  | 'y' | "y'" | 'y2'
  | 'z' | "z'" | 'z2'

export type Move = FaceMove | SliceMove | RotationMove

/**
 * 54-sticker cube state in canonical WCA facelet order:
 * U: 0..8, R: 9..17, F: 18..26, D: 27..35, L: 36..44, B: 45..53
 */
export type CubeState = readonly Color[]

export type BeginnerStageId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8

export interface ColorInfo {
  code: Color
  name: string
  hex: string
  darkHex: string
  textColor: string
}

export const COLOR_INFO: Record<Color, ColorInfo> = {
  W: { code: 'W', name: 'White', hex: '#F8FAFC', darkHex: '#CBD5E1', textColor: '#0F172A' },
  Y: { code: 'Y', name: 'Yellow', hex: '#FACC15', darkHex: '#CA8A04', textColor: '#422006' },
  G: { code: 'G', name: 'Green', hex: '#22C55E', darkHex: '#15803D', textColor: '#FFFFFF' },
  B: { code: 'B', name: 'Blue', hex: '#2563EB', darkHex: '#1D4ED8', textColor: '#FFFFFF' },
  R: { code: 'R', name: 'Red', hex: '#EF4444', darkHex: '#B91C1C', textColor: '#FFFFFF' },
  O: { code: 'O', name: 'Orange', hex: '#F97316', darkHex: '#C2410C', textColor: '#FFFFFF' },
}

export const ALL_COLORS: readonly Color[] = ['W', 'Y', 'G', 'B', 'R', 'O']
export const ALL_FACES: readonly Face[] = ['U', 'R', 'F', 'D', 'L', 'B']

export const FACE_OFFSET: Record<Face, number> = {
  U: 0,
  R: 9,
  F: 18,
  D: 27,
  L: 36,
  B: 45,
}

export const FACE_CENTER_INDEX: Record<Face, number> = {
  U: 4,
  R: 13,
  F: 22,
  D: 31,
  L: 40,
  B: 49,
}

/**
 * Standard Western (BOY) Rubik's Cube with Yellow on Top (U), White on Bottom (D),
 * Green in Front (F), Orange on Right (R), Blue in Back (B), Red on Left (L).
 */
export const DEFAULT_FACE_COLORS: Record<Face, Color> = {
  U: 'Y',
  R: 'O',
  F: 'G',
  D: 'W',
  L: 'R',
  B: 'B',
}

export const OPPOSITE_COLOR: Record<Color, Color> = {
  W: 'Y',
  Y: 'W',
  G: 'B',
  B: 'G',
  R: 'O',
  O: 'R',
}

export interface MoveInfo {
  move: Move
  kidCue: string
  shortCue: string
  voiceCue: string
  isWholeCube: boolean
  axis: 'x' | 'y' | 'z'
  /** Which slice along axis moves: 1, 0 (middle slice), -1, or null for whole cube */
  layer: 1 | 0 | -1 | null
  /** Rotation angle in radians around +axis (right-hand rule, matching Three.js) */
  angleRad: number
}

export interface CoachingStep {
  id: string
  stage: BeginnerStageId | 0
  stageName: string
  title: string
  explanation: string
  kidTip: string
  voiceIntro: string
  moves: Move[]
  beforeState: CubeState
  afterState: CubeState
  /** Optional 3D cubie coordinate keys ("x,y,z") to highlight during this step */
  highlightCubies?: string[]
  /** Optional named pattern tag like "Yellow Fish (Sune)" or "Thumbs Up" */
  algorithmName?: string
}

export interface SolvePlan {
  alreadySolved: boolean
  detectedStage: BeginnerStageId | 9
  detectedStageName: string
  detectedMessage: string
  steps: CoachingStep[]
  totalMoves: number
  finalState: CubeState
}

export interface ValidationIssue {
  code:
    | 'INVALID_LENGTH'
    | 'DUPLICATE_CENTERS'
    | 'INVALID_OPPOSITE_CENTERS'
    | 'INVALID_CENTER_CHIRALITY'
    | 'WRONG_COLOR_COUNT'
    | 'INVALID_EDGE'
    | 'INVALID_CORNER'
    | 'DUPLICATE_PIECE'
    | 'EDGE_FLIP_PARITY'
    | 'CORNER_TWIST_PARITY'
    | 'PERMUTATION_PARITY'
  title: string
  kidMessage: string
  hint: string
  highlightIndices?: number[]
}

export interface ValidationResult {
  valid: boolean
  issues: ValidationIssue[]
  colorCounts: Record<Color, number>
}
