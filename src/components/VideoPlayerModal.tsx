import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertCircle,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { clampSeekTime, formatVideoTime } from '../utils/videoPlayer'

export interface VideoPlayerModalProps {
  isOpen: boolean
  src: string
  title: string
  subtitle?: string
  onClose: () => void
}

const SEEK_STEP_SEC = 10
const CONTROLS_HIDE_DELAY_MS = 3500

interface VideoPlayerSurfaceProps {
  src: string
  title: string
  subtitle?: string
  onClose: () => void
}

const VideoPlayerSurface: React.FC<VideoPlayerSurfaceProps> = ({
  src,
  title,
  subtitle,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const hideTimerRef = useRef<number | null>(null)
  const feedbackTimerRef = useRef<number | null>(null)

  const [isPlaying, setIsPlaying] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isEnded, setIsEnded] = useState(false)
  const [isMuted, setIsMuted] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [controlsVisible, setControlsVisible] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [seekBadge, setSeekBadge] = useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = useState(0)

  const clearTimers = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current)
      feedbackTimerRef.current = null
    }
  }, [])

  const scheduleAutoHide = useCallback((playingNow: boolean) => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
    if (!playingNow) {
      setControlsVisible(true)
      return
    }
    hideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false)
    }, CONTROLS_HIDE_DELAY_MS)
  }, [])

  const showSeekFeedback = useCallback((label: string) => {
    setSeekBadge(label)
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current)
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setSeekBadge(null)
    }, 850)
  }, [])

  const revealControls = useCallback(
    (playingOverride?: boolean) => {
      setControlsVisible(true)
      const video = videoRef.current
      const currentlyPlaying =
        playingOverride !== undefined ? playingOverride : Boolean(video && !video.paused && !video.ended)
      scheduleAutoHide(currentlyPlaying)
    },
    [scheduleAutoHide],
  )

  const handleTogglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    if (video.ended || isEnded) {
      video.currentTime = 0
      setCurrentTime(0)
      setIsEnded(false)
    }
    if (video.paused) {
      const p = video.play()
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          setIsPlaying(false)
          setControlsVisible(true)
        })
      }
      revealControls(true)
    } else {
      video.pause()
      revealControls(false)
    }
  }, [isEnded, revealControls])

  const handleSeekBy = useCallback(
    (deltaSec: number) => {
      const video = videoRef.current
      if (!video) return
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : duration
      const next = clampSeekTime(video.currentTime, deltaSec, dur)
      video.currentTime = next
      setCurrentTime(next)
      if (next < dur) setIsEnded(false)
      showSeekFeedback(deltaSec < 0 ? `« ${Math.abs(deltaSec)}s` : `${deltaSec}s »`)
      revealControls()
    },
    [duration, revealControls, showSeekFeedback],
  )

  const handleScrub = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const video = videoRef.current
      const next = Number(e.target.value)
      if (!Number.isFinite(next)) return
      if (video) video.currentTime = next
      setCurrentTime(next)
      if (duration > 0 && next < duration) setIsEnded(false)
      revealControls()
    },
    [duration, revealControls],
  )

  const handleToggleMute = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    video.muted = !video.muted
    setIsMuted(video.muted)
    revealControls()
  }, [revealControls])

  const handleRetry = useCallback(() => {
    setErrorMsg(null)
    setIsLoading(true)
    setReloadNonce((n) => n + 1)
  }, [])

  // Lock body scroll & cancel SpeechSynthesis while modal is mounted
  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel()
      } catch {
        // Ignore speech synthesis errors on restricted browsers
      }
    }
    return () => {
      document.body.style.overflow = prevOverflow
      clearTimers()
    }
  }, [clearTimers])

  // Start playback on mount or retry
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.currentTime = 0
    const playPromise = video.play()
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        setIsPlaying(false)
        setIsLoading(false)
        setControlsVisible(true)
      })
    }
  }, [src, reloadNonce])

  // Keyboard shortcuts (Escape, Space/K, ArrowLeft/J, ArrowRight/L)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === ' ' || e.key === 'k' || e.key === 'K') {
        e.preventDefault()
        handleTogglePlay()
      } else if (e.key === 'ArrowLeft' || e.key === 'j' || e.key === 'J') {
        e.preventDefault()
        handleSeekBy(-SEEK_STEP_SEC)
      } else if (e.key === 'ArrowRight' || e.key === 'l' || e.key === 'L') {
        e.preventDefault()
        handleSeekBy(SEEK_STEP_SEC)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, handleTogglePlay, handleSeekBy])

  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0
  const showOverlay = controlsVisible || !isPlaying || isEnded || Boolean(errorMsg)

  return (
    <div
      className="video-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Watch ${title}`}
      id="video-player-modal"
      onMouseMove={() => revealControls()}
    >
      {/* Top Bar: Step Title + Always-Reachable Close Cross */}
      <div className={`video-modal-topbar ${showOverlay ? 'video-chrome-visible' : 'video-chrome-quiet'}`}>
        <div className="video-modal-title-group">
          <strong className="video-modal-title">{title}</strong>
          {subtitle && <span className="video-modal-subtitle">{subtitle}</span>}
        </div>
        <button
          type="button"
          id="btn-close-video"
          className="video-close-btn"
          onClick={onClose}
          aria-label="Close video"
        >
          <X size={28} strokeWidth={2.75} />
        </button>
      </div>

      {/* Main Embedded Full-Screen Video Stage */}
      <div
        className="video-modal-stage"
        onClick={() => {
          if (errorMsg) return
          if (!controlsVisible) {
            revealControls()
          } else {
            handleTogglePlay()
          }
        }}
      >
        <video
          key={`${src}-${reloadNonce}`}
          ref={videoRef}
          src={src}
          className="video-modal-element"
          playsInline
          preload="auto"
          controls={false}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget
            if (Number.isFinite(v.duration)) setDuration(v.duration)
            setIsLoading(false)
          }}
          onCanPlay={() => setIsLoading(false)}
          onWaiting={() => setIsLoading(true)}
          onPlaying={() => {
            setIsPlaying(true)
            setIsLoading(false)
            setIsEnded(false)
            scheduleAutoHide(true)
          }}
          onPause={() => {
            setIsPlaying(false)
            setControlsVisible(true)
            scheduleAutoHide(false)
          }}
          onTimeUpdate={(e) => {
            const v = e.currentTarget
            setCurrentTime(v.currentTime)
            if (Number.isFinite(v.duration) && v.duration > 0) setDuration(v.duration)
          }}
          onEnded={() => {
            setIsPlaying(false)
            setIsEnded(true)
            setControlsVisible(true)
            scheduleAutoHide(false)
          }}
          onError={() => {
            setIsPlaying(false)
            setIsLoading(false)
            setErrorMsg(
              typeof navigator !== 'undefined' && !navigator.onLine
                ? 'Connect to Wi-Fi to load this step video.'
                : 'Could not load this step video right now.',
            )
            setControlsVisible(true)
          }}
        />

        {/* Center Buffering Spinner */}
        {isLoading && !errorMsg && (
          <div className="video-center-status" aria-live="polite">
            <Loader2 size={44} className="video-spinner" />
            <span>Loading video...</span>
          </div>
        )}

        {/* Brief Rewind / Forward Pill Feedback */}
        {seekBadge && !errorMsg && (
          <div className="video-seek-badge" aria-live="polite">
            {seekBadge}
          </div>
        )}

        {/* Friendly Error Card */}
        {errorMsg && (
          <div
            className="video-error-card"
            role="alert"
            onClick={(e) => e.stopPropagation()}
          >
            <AlertCircle size={38} />
            <strong>Video unavailable</strong>
            <p>{errorMsg}</p>
            <div className="video-error-actions">
              <button type="button" className="btn btn-sky" onClick={handleRetry}>
                Try Again
              </button>
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Close
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls Dock: Progress Scrubber + Rewind 10s / Play-Pause / Forward 10s */}
      {!errorMsg && (
        <div
          className={`video-modal-controls ${showOverlay ? 'video-chrome-visible' : 'video-chrome-hidden'}`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="video-scrubber-row">
            <span className="video-time-label" aria-label="Current time">
              {formatVideoTime(currentTime)}
            </span>
            <input
              type="range"
              id="video-progress-scrubber"
              className="video-scrubber"
              min={0}
              max={duration > 0 ? duration : 100}
              step={0.1}
              value={Math.min(currentTime, duration > 0 ? duration : 100)}
              onChange={handleScrub}
              aria-label="Video progress"
              style={{
                background: `linear-gradient(to right, #facc15 0%, #facc15 ${progressPct}%, rgba(255,255,255,0.26) ${progressPct}%, rgba(255,255,255,0.26) 100%)`,
              }}
            />
            <span className="video-time-label" aria-label="Total duration">
              {formatVideoTime(duration)}
            </span>
          </div>

          <div className="video-buttons-row">
            <div className="video-buttons-spacer" aria-hidden="true" />

            <div className="video-transport-group">
              <button
                type="button"
                id="btn-video-rewind"
                className="video-seek-btn"
                onClick={() => handleSeekBy(-SEEK_STEP_SEC)}
                aria-label="Rewind 10 seconds"
              >
                <RotateCcw size={26} strokeWidth={2.4} />
                <span>-10s</span>
              </button>

              <button
                type="button"
                id="btn-video-play-pause"
                className="video-play-btn"
                onClick={handleTogglePlay}
                aria-label={isEnded ? 'Watch video again' : isPlaying ? 'Pause video' : 'Play video'}
              >
                {isEnded ? (
                  <RotateCcw size={32} strokeWidth={2.5} />
                ) : isPlaying ? (
                  <Pause size={32} fill="currentColor" strokeWidth={2} />
                ) : (
                  <Play size={32} fill="currentColor" strokeWidth={2} style={{ marginLeft: 3 }} />
                )}
              </button>

              <button
                type="button"
                id="btn-video-forward"
                className="video-seek-btn"
                onClick={() => handleSeekBy(SEEK_STEP_SEC)}
                aria-label="Forward 10 seconds"
              >
                <RotateCw size={26} strokeWidth={2.4} />
                <span>+10s</span>
              </button>
            </div>

            <div className="video-buttons-right">
              <button
                type="button"
                id="btn-video-mute"
                className="video-mute-btn"
                onClick={handleToggleMute}
                aria-label={isMuted ? 'Unmute video' : 'Mute video'}
              >
                {isMuted ? <VolumeX size={22} /> : <Volume2 size={22} />}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  isOpen,
  src,
  title,
  subtitle,
  onClose,
}) => {
  if (!isOpen) return null
  return createPortal(
    <VideoPlayerSurface key={src} src={src} title={title} subtitle={subtitle} onClose={onClose} />,
    document.body,
  )
}
