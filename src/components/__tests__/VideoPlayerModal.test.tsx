// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clampSeekTime, formatVideoTime } from '../../utils/videoPlayer'
import { VideoPlayerModal } from '../VideoPlayerModal'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement | null = null
let root: Root | null = null

afterEach(() => {
  if (root) {
    act(() => {
      root?.unmount()
    })
    root = null
  }
  if (container) {
    container.remove()
    container = null
  }
  document.body.style.overflow = ''
})

describe('VideoPlayerModal helpers & interactive full-screen controls', () => {
  it('formats video timestamps and clamps +/-10s seek bounds accurately', () => {
    expect(formatVideoTime(0)).toBe('0:00')
    expect(formatVideoTime(9.8)).toBe('0:09')
    expect(formatVideoTime(65)).toBe('1:05')
    expect(formatVideoTime(309.5)).toBe('5:09')
    expect(formatVideoTime(-5)).toBe('0:00')
    expect(formatVideoTime(Number.NaN)).toBe('0:00')

    expect(clampSeekTime(4, -10, 120)).toBe(0)
    expect(clampSeekTime(25, -10, 120)).toBe(15)
    expect(clampSeekTime(25, 10, 120)).toBe(35)
    expect(clampSeekTime(115, 10, 120)).toBe(120)
  })

  it('renders full-screen embedded video with pause, -10s rewind, +10s forward, and close cross controls', () => {
    const onClose = vi.fn()
    const playSpy = vi.fn().mockResolvedValue(undefined)
    const pauseSpy = vi.fn()

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    act(() => {
      root?.render(
        <VideoPlayerModal
          isOpen
          src="./videos/step-5.mp4"
          title="Step 5: Furry Yellow Plus"
          subtitle="Build the Yellow Plus!"
          onClose={onClose}
        />,
      )
    })

    const modal = document.getElementById('video-player-modal')
    expect(modal).not.toBeNull()
    expect(document.body.style.overflow).toBe('hidden')

    const video = modal?.querySelector('video') as HTMLVideoElement
    expect(video).not.toBeNull()
    expect(video.getAttribute('src')).toBe('./videos/step-5.mp4')
    expect(video.playsInline).toBe(true)

    Object.defineProperty(video, 'duration', { value: 180, configurable: true })
    Object.defineProperty(video, 'play', { value: playSpy, configurable: true })
    Object.defineProperty(video, 'pause', { value: pauseSpy, configurable: true })
    let pausedFlag = false
    Object.defineProperty(video, 'paused', {
      get: () => pausedFlag,
      configurable: true,
    })

    // Simulate playing state & advance currentTime to 35s
    video.currentTime = 35
    act(() => {
      video.dispatchEvent(new Event('loadedmetadata'))
      video.dispatchEvent(new Event('playing'))
    })

    // Tap Forward +10s
    const fwdBtn = document.getElementById('btn-video-forward') as HTMLButtonElement
    expect(fwdBtn).not.toBeNull()
    act(() => {
      fwdBtn.click()
    })
    expect(video.currentTime).toBe(45)

    // Tap Rewind -10s
    const rewBtn = document.getElementById('btn-video-rewind') as HTMLButtonElement
    expect(rewBtn).not.toBeNull()
    act(() => {
      rewBtn.click()
    })
    expect(video.currentTime).toBe(35)

    // Tap Pause button
    const playPauseBtn = document.getElementById('btn-video-play-pause') as HTMLButtonElement
    expect(playPauseBtn).not.toBeNull()
    act(() => {
      playPauseBtn.click()
    })
    expect(pauseSpy).toHaveBeenCalledTimes(1)

    // Simulate paused -> tap Play button
    pausedFlag = true
    act(() => {
      video.dispatchEvent(new Event('pause'))
    })
    act(() => {
      playPauseBtn.click()
    })
    expect(playSpy).toHaveBeenCalledTimes(1)

    // Tap Close Cross (X) button
    const closeBtn = document.getElementById('btn-close-video') as HTMLButtonElement
    expect(closeBtn).not.toBeNull()
    act(() => {
      closeBtn.click()
    })
    expect(onClose).toHaveBeenCalledTimes(1)

    // Escape key also triggers close
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
