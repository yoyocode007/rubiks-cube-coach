import { describe, expect, it } from 'vitest'
import { countTotalStars, DEFAULT_PROGRESS } from '../storage'
import { parseVoiceCommand } from '../voiceCoach'

describe('voiceCoach command parsing & progress stars', () => {
  it('parses kid-friendly hands-free voice commands accurately', () => {
    expect(parseVoiceCommand('next')).toBe('next')
    expect(parseVoiceCommand('Next move please')).toBe('next')
    expect(parseVoiceCommand('Done!')).toBe('next')
    expect(parseVoiceCommand('repeat')).toBe('repeat')
    expect(parseVoiceCommand('say again')).toBe('repeat')
    expect(parseVoiceCommand('replay')).toBe('repeat')
    expect(parseVoiceCommand('go back')).toBe('back')
    expect(parseVoiceCommand('undo')).toBe('back')
    expect(parseVoiceCommand('hello cube')).toBeNull()
    expect(parseVoiceCommand('')).toBeNull()
  })

  it('computes total earned stars accurately from stages, practice, trigger loop, and rescues', () => {
    expect(countTotalStars(DEFAULT_PROGRESS)).toBe(0)
    expect(
      countTotalStars({
        ...DEFAULT_PROGRESS,
        completedStages: [1, 2, 3],
        practicedStages: [1, 2],
        sixLoopBadges: 1,
        rescuesCompleted: 2,
      }),
    ).toBe(3 + 2 + 1 + 1)
  })
})
