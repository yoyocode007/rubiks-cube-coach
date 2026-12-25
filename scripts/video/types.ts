import type { BeginnerStageId, Color, CubeState, Move } from '../../src/cube/types'

export type ChapterId =
  | 'intro'
  | 'step1'
  | 'step2'
  | 'step3'
  | 'step4'
  | 'step5'
  | 'step6'
  | 'step7'
  | 'step8'
  | 'outro'

export type ThemeName =
  | 'adventure'
  | 'daisy'
  | 'plus'
  | 'dogs'
  | 'abc'
  | 'yplus'
  | 'fish'
  | 'mario'
  | 'oliver'

export type SfxName =
  | 'cube_turn'
  | 'chapter_chime'
  | 'step_complete'
  | 'car_vroom'
  | 'car_honk'
  | 'teleport_zap'
  | 'park_ding'
  | 'match_sparkle'
  | 'double_flip'
  | 'cube_whoosh'
  | 'dog_bark'
  | 'dog_sniff'
  | 'home_chime'
  | 'abc_chime'
  | 'sandwich_crunch'
  | 'whites_reunite'
  | 'clock_tick'
  | 'boomerang_whoosh'
  | 'water_bloop'
  | 'fish_chomp'
  | 'crab_snip'
  | 'starfish_twinkle'
  | 'mario_pipe_down'
  | 'mario_jump_up'
  | 'bobomb_boom'
  | 'record_scratch'
  | 'mario_1up'
  | 'gateway_portal'
  | 'glim_1'
  | 'glim_2'
  | 'glim_3'
  | 'mitey_slash_1'
  | 'mitey_slash_2'
  | 'mitey_slash_3'
  | 'mitey_slash_4'
  | 'mitey_slash_5'
  | 'fireball_blast'
  | 'gate_lock'
  | 'victory_fanfare'

export type VisualBurstKind =
  | 'none'
  | 'sparkle'
  | 'honk'
  | 'teleport'
  | 'sandwich'
  | 'water_splash'
  | 'pipe_down'
  | 'bobomb_boom'
  | 'pipe_up'
  | 'dizzy_toad'
  | 'one_up'
  | 'gateway_portal'
  | 'golden_glim'
  | 'mitey_slash'
  | 'fireball'
  | 'confetti'

export interface CameraPose {
  azimuth: number
  elevation: number
  radius?: number
}

export interface StageCallout {
  text: string
  emoji?: string
  xPct: number
  yPct: number
  color?: 'gold' | 'blue' | 'green' | 'red' | 'purple' | 'orange' | 'dark'
  pulse?: boolean
}

export interface TopPatternSpec {
  title: string
  caption: string
  /** 9 top-face cells (row-major 0..8); null = gray/ignored */
  cells: (Color | null)[]
  /** Optional side bars around the 3x3 top grid */
  topBars?: (Color | null)[]
  bottomBars?: (Color | null)[]
  leftBars?: (Color | null)[]
  rightBars?: (Color | null)[]
  badge?: string
  accentHex?: string
}

export interface SidebarBullet {
  icon: string
  title: string
  desc: string
  highlight?: boolean
}

export interface MoveTrackSpec {
  title?: string
  moves: Move[]
  labels?: string[]
  /** 0-based index of currently active move (-1 = none yet) */
  activeIndex: number
  /** How many moves before activeIndex are completed */
  completedCount: number
}

export interface SidebarCard {
  heading: string
  bullets?: SidebarBullet[]
  topPatterns?: TopPatternSpec[]
  moveTrack?: MoveTrackSpec
  chantSpotlight?: 'fur_urf' | 'ocean_rock' | 'ocean_rock_compact'
  chantBox?: string
  tipBox?: string
}

export interface ScheduledMove {
  move: Move
  /** Offset from beat start in seconds (fallback if anchorWord is absent or unmatched) */
  delaySec?: number
  /** Word inside ttsText to sync this move's start time to via edge-tts WordBoundary! */
  anchorWord?: string
  /** 1-based occurrence of anchorWord in ttsText (defaults to 1) */
  anchorOcc?: number
  /** Fine offset added to anchorWord timestamp in seconds */
  anchorOffsetSec?: number
  /** If true, start this move right after narration finishes */
  syncMode?: 'during_voice' | 'after_voice' | 'at_offset'
  durationSec: number
  sfx?: SfxName
  burst?: VisualBurstKind
  highlightBefore?: string[]
  highlightAfter?: string[]
  /** Optional activeIndex update for moveTrack while this move plays */
  moveTrackIndex?: number
}

export interface BeatSfxCue {
  name: SfxName
  delaySec?: number
  anchorWord?: string
  anchorOcc?: number
  anchorOffsetSec?: number
  volume?: number
}

export interface BeatBurstCue {
  kind: VisualBurstKind
  delaySec?: number
  anchorWord?: string
  anchorOcc?: number
  anchorOffsetSec?: number
  durationSec: number
}

export interface StoryBeat {
  id: string
  chapterId: ChapterId
  isChapterCard?: boolean
  chapterBadge: string
  chapterTitle: string
  chapterSubtitle?: string
  chapterEmoji?: string
  theme: ThemeName
  holdCue: string
  /** Phonetically friendly text fed to neural TTS */
  ttsText: string
  /** Clean readable caption shown on screen */
  subtitleText: string
  /** Relative TTS rate e.g. '-6%' for slow concept teaching, '+2%' for excited action */
  ttsRate?: string
  prePauseSec?: number
  postPauseSec?: number
  cubeState: CubeState
  previewMove?: Move | null
  stageMask?: BeginnerStageId | null
  highlightCubies?: string[]
  cameraFrom?: CameraPose
  cameraTo?: CameraPose
  orbitSpinSpeed?: number
  callouts?: StageCallout[]
  moves?: ScheduledMove[]
  sfxCues?: BeatSfxCue[]
  burstCues?: BeatBurstCue[]
  sidebar: SidebarCard
}

/** Resolved timeline beat with exact millisecond timestamps computed after TTS generation */
export interface ResolvedMove {
  move: Move
  startSec: number
  endSec: number
  stateBefore: CubeState
  stateAfter: CubeState
  sfx?: SfxName
  burst?: VisualBurstKind
  highlightBefore?: string[]
  highlightAfter?: string[]
  moveTrackIndex?: number
}

export interface ResolvedBeat extends Omit<StoryBeat, 'moves'> {
  startSec: number
  endSec: number
  durationSec: number
  voiceStartSec: number
  voiceDurationSec: number
  audioFile: string
  moves: ResolvedMove[]
}

export interface ChapterSpan {
  chapterId: ChapterId
  title: string
  theme: ThemeName
  startSec: number
  endSec: number
  beatCount: number
}

export interface ResolvedTimeline {
  fps: number
  width: number
  height: number
  totalDurationSec: number
  chapters: ChapterSpan[]
  beats: ResolvedBeat[]
}
