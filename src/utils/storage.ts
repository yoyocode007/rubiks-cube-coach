import type { BeginnerStageId } from '../cube/types'

export type PlaybackSpeed = 'slow' | 'normal'

export interface UserProgress {
  completedStages: BeginnerStageId[]
  practicedStages: BeginnerStageId[]
  triggerRightReps: number
  triggerLeftReps: number
  sixLoopBadges: number
  rescuesCompleted: number
  showNotation: boolean
  speed: PlaybackSpeed
  voiceEnabled: boolean
}

const STORAGE_KEY = 'cube_buddy_progress_v1'

export const DEFAULT_PROGRESS: UserProgress = {
  completedStages: [],
  practicedStages: [],
  triggerRightReps: 0,
  triggerLeftReps: 0,
  sixLoopBadges: 0,
  rescuesCompleted: 0,
  showNotation: false,
  speed: 'normal',
  voiceEnabled: true,
}

export function loadProgress(): UserProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_PROGRESS }
    const parsed = JSON.parse(raw) as Partial<UserProgress>
    return {
      completedStages: Array.isArray(parsed.completedStages)
        ? parsed.completedStages.filter((n): n is BeginnerStageId => typeof n === 'number' && n >= 1 && n <= 7)
        : [],
      practicedStages: Array.isArray(parsed.practicedStages)
        ? parsed.practicedStages.filter((n): n is BeginnerStageId => typeof n === 'number' && n >= 1 && n <= 7)
        : [],
      triggerRightReps: typeof parsed.triggerRightReps === 'number' ? parsed.triggerRightReps : 0,
      triggerLeftReps: typeof parsed.triggerLeftReps === 'number' ? parsed.triggerLeftReps : 0,
      sixLoopBadges: typeof parsed.sixLoopBadges === 'number' ? parsed.sixLoopBadges : 0,
      rescuesCompleted: typeof parsed.rescuesCompleted === 'number' ? parsed.rescuesCompleted : 0,
      showNotation: typeof parsed.showNotation === 'boolean' ? parsed.showNotation : false,
      speed: parsed.speed === 'slow' ? 'slow' : 'normal',
      voiceEnabled: typeof parsed.voiceEnabled === 'boolean' ? parsed.voiceEnabled : true,
    }
  } catch {
    return { ...DEFAULT_PROGRESS }
  }
}

export function saveProgress(progress: UserProgress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress))
  } catch {
    // Ignore storage quota or Safari private browsing errors cleanly
  }
}

export function countTotalStars(progress: UserProgress): number {
  const uniqueStages = new Set([...progress.completedStages, ...progress.practicedStages])
  const bonusPractice = progress.practicedStages.length
  const triggerStar = progress.sixLoopBadges > 0 ? 1 : 0
  const rescueStar = progress.rescuesCompleted > 0 ? 1 : 0
  return uniqueStages.size + bonusPractice + triggerStar + rescueStar
}
