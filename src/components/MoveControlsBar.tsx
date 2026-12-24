import React from 'react'
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, Gauge } from 'lucide-react'
import { MOVE_INFO } from '../cube/cubeModel'
import type { Move } from '../cube/types'
import type { PlaybackSpeed } from '../utils/storage'

interface MoveControlsBarProps {
  moves: Move[]
  /** Index of the NEXT move to execute (0..moves.length) */
  moveIndex: number
  isAnimating: boolean
  isAutoPlaying: boolean
  speed: PlaybackSpeed
  showNotation: boolean
  /** Optional plain-English explanation of WHY to do the current move */
  currentMoveNote?: string
  onNext: () => void
  onBack: () => void
  onReplayMove: () => void
  onReplayAll: () => void
  onToggleAutoPlay: () => void
  onSpeedChange: (speed: PlaybackSpeed) => void
  canGoBackOverride?: boolean
  canGoNextOverride?: boolean
  nextLabel?: string
}

export const MoveControlsBar: React.FC<MoveControlsBarProps> = ({
  moves,
  moveIndex,
  isAnimating,
  isAutoPlaying,
  speed,
  showNotation,
  currentMoveNote,
  onNext,
  onBack,
  onReplayMove,
  onReplayAll,
  onToggleAutoPlay,
  onSpeedChange,
  canGoBackOverride,
  canGoNextOverride,
  nextLabel,
}) => {
  const isDone = moveIndex >= moves.length
  const currentMove = !isDone ? moves[moveIndex] : moves[moves.length - 1]
  const currentInfo = currentMove ? MOVE_INFO[currentMove] : null

  const canBack = canGoBackOverride ?? (moveIndex > 0 && !isAnimating)
  const canNext = canGoNextOverride ?? (!isDone && !isAnimating)

  return (
    <div className="move-controls-panel">
      {/* Big Kid-Friendly Move Cue */}
      <div className={`move-cue-banner ${isDone ? 'move-cue-done' : ''}`} aria-live="polite">
        {isDone ? (
          <div className="move-cue-main">
            <span className="move-cue-eyebrow">Nice job!</span>
            <strong className="move-cue-title">Sequence Complete!</strong>
          </div>
        ) : currentInfo ? (
          <>
            <div className="move-cue-main">
              <span className="move-cue-eyebrow">
                Move {moveIndex + 1} of {moves.length}
                {currentInfo.isWholeCube ? ' · Rotate Whole Cube' : ''}
              </span>
              <strong className="move-cue-title">{currentInfo.kidCue}</strong>
              {currentMoveNote && <span className="move-cue-note">{currentMoveNote}</span>}
            </div>
            {showNotation && (
              <span className="notation-chip" title="Standard cube notation">
                {currentMove}
              </span>
            )}
          </>
        ) : null}
      </div>

      {/* Scrollable Move Sequence Chips */}
      {moves.length > 0 && (
        <div className="move-chips-row" role="list" aria-label="Move sequence">
          {moves.map((m, idx) => {
            const info = MOVE_INFO[m]
            const status = idx < moveIndex ? 'done' : idx === moveIndex ? 'active' : 'upcoming'
            return (
              <span
                key={`${m}-${idx}`}
                role="listitem"
                className={`move-chip move-chip-${status}`}
              >
                <span className="move-chip-num">{idx + 1}</span>
                <span>{showNotation ? `${info.shortCue} (${m})` : info.shortCue}</span>
              </span>
            )
          })}
        </div>
      )}

      {/* Primary Big Touch Controls (>= 48px) */}
      <div className="playback-controls-row">
        <button
          type="button"
          className="btn btn-secondary btn-icon-label"
          onClick={onBack}
          disabled={!canBack}
          aria-label="Previous move"
        >
          <ChevronLeft size={22} />
          <span>Back</span>
        </button>

        <button
          type="button"
          className="btn btn-secondary btn-icon-label"
          onClick={isDone ? onReplayAll : onReplayMove}
          disabled={isAnimating || (!isDone && moveIndex === 0)}
          aria-label={isDone ? 'Replay all moves' : 'Replay previous move'}
        >
          <RotateCcw size={20} />
          <span>{isDone ? 'Replay All' : 'Replay'}</span>
        </button>

        <button
          type="button"
          className={`btn ${isAutoPlaying ? 'btn-amber' : 'btn-sky'} btn-icon-label`}
          onClick={onToggleAutoPlay}
          disabled={moves.length === 0}
          aria-label={isAutoPlaying ? 'Pause playback' : 'Auto-play moves'}
        >
          {isAutoPlaying ? <Pause size={20} /> : <Play size={20} />}
          <span>{isAutoPlaying ? 'Pause' : isDone ? 'Watch Again' : 'Auto Play'}</span>
        </button>

        <button
          type="button"
          className="btn btn-green btn-icon-label btn-primary-next"
          onClick={onNext}
          disabled={!canNext}
          aria-label="Next move"
        >
          <span>{nextLabel ?? 'Next Move'}</span>
          <ChevronRight size={22} />
        </button>
      </div>

      {/* Speed Switcher (0.5x Slow vs 1x Normal) */}
      <div className="speed-row">
        <span className="speed-label">
          <Gauge size={17} />
          <span>Turn Speed:</span>
        </span>
        <div className="segmented-control" role="group" aria-label="Animation speed">
          <button
            type="button"
            className={`seg-btn ${speed === 'slow' ? 'seg-btn-active' : ''}`}
            onClick={() => onSpeedChange('slow')}
            aria-pressed={speed === 'slow'}
          >
            🐢 Slow (0.5×)
          </button>
          <button
            type="button"
            className={`seg-btn ${speed === 'normal' ? 'seg-btn-active' : ''}`}
            onClick={() => onSpeedChange('normal')}
            aria-pressed={speed === 'normal'}
          >
            ⚡ Normal (1×)
          </button>
        </div>
      </div>
    </div>
  )
}
