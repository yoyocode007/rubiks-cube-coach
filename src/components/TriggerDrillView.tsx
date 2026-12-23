import React, { useCallback, useEffect, useState } from 'react'
import { Flame, Pause, Play, RotateCcw, Sparkles, Trophy, Zap } from 'lucide-react'
import { applyMove, createSolvedCube, isSolved, MOVE_INFO } from '../cube/cubeModel'
import type { CubeState, Move } from '../cube/types'
import type { PlaybackSpeed, UserProgress } from '../utils/storage'
import { RubiksCube3D } from './RubiksCube3D'

interface TriggerDrillViewProps {
  progress: UserProgress
  speed: PlaybackSpeed
  showNotation: boolean
  onSpeedChange: (speed: PlaybackSpeed) => void
  onRecordTriggerRep: (hand: 'right' | 'left', completedSixLoop: boolean) => void
}

type TriggerHand = 'right' | 'left'

const TRIGGER_CONFIG: Record<
  TriggerHand,
  {
    name: string
    moves: Move[]
    beats: { label: string; cue: string; move: Move }[]
    highlight: string[]
    fingerTip: string
  }
> = {
  right: {
    name: 'Right Trigger',
    moves: ['R', 'U', "R'", "U'"],
    beats: [
      { label: '1. UP', cue: 'Right Side UP', move: 'R' },
      { label: '2. LEFT', cue: 'Top to the LEFT', move: 'U' },
      { label: '3. DOWN', cue: 'Right Side DOWN', move: "R'" },
      { label: '4. RIGHT', cue: 'Top to the RIGHT', move: "U'" },
    ],
    highlight: ['1,1,1', '1,-1,1', '1,1,0'],
    fingerTip: 'Use your right hand to turn the Right side, and your right pointer finger to flick the Top layer LEFT!',
  },
  left: {
    name: 'Left Trigger',
    moves: ["L'", "U'", 'L', 'U'],
    beats: [
      { label: '1. UP', cue: 'Left Side UP', move: "L'" },
      { label: '2. RIGHT', cue: 'Top to the RIGHT', move: "U'" },
      { label: '3. DOWN', cue: 'Left Side DOWN', move: 'L' },
      { label: '4. LEFT', cue: 'Top to the LEFT', move: 'U' },
    ],
    highlight: ['-1,1,1', '-1,-1,1', '-1,1,0'],
    fingerTip: 'Mirror of the Right Trigger! Use your left hand for the Left side and your left pointer finger to push Top RIGHT!',
  },
}

export const TriggerDrillView: React.FC<TriggerDrillViewProps> = ({
  progress,
  speed,
  showNotation,
  onSpeedChange,
  onRecordTriggerRep,
}) => {
  const [hand, setHand] = useState<TriggerHand>('right')
  const [cubeState, setCubeState] = useState<CubeState>(() => createSolvedCube())
  const [beatIndex, setBeatIndex] = useState(0) // 0..3 within current 4-move trigger
  const [loopCount, setLoopCount] = useState(0) // 0..6 full triggers in the magic 6x cycle
  const [activeMove, setActiveMove] = useState<Move | null>(null)
  const [nonce, setNonce] = useState(0)
  const [autoPlaying, setAutoPlaying] = useState(false)
  const [justFinishedSix, setJustFinishedSix] = useState(false)

  const cfg = TRIGGER_CONFIG[hand]

  const resetDrill = useCallback((nextHand?: TriggerHand) => {
    if (nextHand) setHand(nextHand)
    setAutoPlaying(false)
    setActiveMove(null)
    setCubeState(createSolvedCube())
    setBeatIndex(0)
    setLoopCount(0)
    setJustFinishedSix(false)
  }, [])

  const triggerNextBeat = useCallback(() => {
    if (activeMove !== null) return
    setJustFinishedSix(false)
    const mv = cfg.moves[beatIndex]
    setActiveMove(mv)
    setNonce((n) => n + 1)
  }, [activeMove, beatIndex, cfg.moves])

  const handleAnimComplete = useCallback(() => {
    if (!activeMove) return
    const nextCube = applyMove(cubeState, activeMove)
    setCubeState(nextCube)
    setActiveMove(null)

    const nextBeat = (beatIndex + 1) % 4
    setBeatIndex(nextBeat)

    if (nextBeat === 0) {
      const nextLoops = loopCount + 1
      if (nextLoops >= 6 && isSolved(nextCube)) {
        setLoopCount(6)
        setAutoPlaying(false)
        setJustFinishedSix(true)
        onRecordTriggerRep(hand, true)
      } else {
        setLoopCount(nextLoops >= 6 ? 1 : nextLoops)
        onRecordTriggerRep(hand, false)
      }
    }
  }, [activeMove, cubeState, beatIndex, loopCount, hand, onRecordTriggerRep])

  useEffect(() => {
    if (!autoPlaying || activeMove !== null) return
    const delay = speed === 'slow' ? 460 : 210
    const t = window.setTimeout(() => {
      triggerNextBeat()
    }, delay)
    return () => window.clearTimeout(t)
  }, [autoPlaying, activeMove, speed, triggerNextBeat])

  const currentBeat = cfg.beats[beatIndex]

  return (
    <div className="split-pane">
      {/* Left/Top: 3D Cube + Live Beat Banner */}
      <section className="pane-cube card-surface">
        <div className="pane-cube-header">
          <span className="hold-cue-pill">
            <Zap size={16} />
            <span>Magic 6× Loop: {loopCount} / 6 Triggers</span>
          </span>
          <span className="alg-tag">
            {showNotation ? cfg.moves.join(' ') : cfg.name}
          </span>
        </div>

        <div className="cube-viewport">
          <RubiksCube3D
            state={cubeState}
            activeMove={activeMove}
            animationNonce={nonce}
            previewMove={!activeMove ? currentBeat.move : null}
            speed={speed}
            highlightCubies={cfg.highlight}
            onAnimationComplete={handleAnimComplete}
            ariaLabel={`3D Rubik's Cube for ${cfg.name} drill`}
          />
        </div>

        {/* 4-Beat Tactile Rhythm Pad */}
        <div className="trigger-beats-grid" aria-label="4-move trigger rhythm">
          {cfg.beats.map((b, idx) => {
            const isCurrent = idx === beatIndex
            const isDoneInRep = idx < beatIndex
            return (
              <div
                key={b.label}
                className={`beat-pad ${isCurrent ? 'beat-pad-active' : ''} ${isDoneInRep ? 'beat-pad-done' : ''}`}
              >
                <span className="beat-pad-label">{b.label}</span>
                <span className="beat-pad-sub">
                  {showNotation ? `${b.move} · ${MOVE_INFO[b.move].shortCue}` : b.cue}
                </span>
              </div>
            )
          })}
        </div>

        <div className="playback-controls-row">
          <button
            type="button"
            className="btn btn-secondary btn-icon-label"
            onClick={() => resetDrill()}
          >
            <RotateCcw size={20} />
            <span>Reset</span>
          </button>

          <button
            type="button"
            className={`btn ${autoPlaying ? 'btn-amber' : 'btn-sky'} btn-icon-label`}
            onClick={() => {
              if (loopCount === 6) setLoopCount(0)
              setAutoPlaying((a) => !a)
            }}
          >
            {autoPlaying ? <Pause size={20} /> : <Play size={20} />}
            <span>{autoPlaying ? 'Pause Auto' : 'Auto 6× Loop'}</span>
          </button>

          <button
            type="button"
            id="btn-tap-trigger-beat"
            className="btn btn-green btn-icon-label btn-primary-next"
            onClick={() => {
              if (loopCount === 6) setLoopCount(0)
              setAutoPlaying(false)
              triggerNextBeat()
            }}
            disabled={activeMove !== null}
          >
            <Zap size={20} />
            <span>Do Move: {currentBeat.label}</span>
          </button>
        </div>

        <div className="speed-row">
          <div className="segmented-control" role="group" aria-label="Drill speed">
            <button
              type="button"
              className={`seg-btn ${speed === 'slow' ? 'seg-btn-active' : ''}`}
              onClick={() => onSpeedChange('slow')}
            >
              🐢 Slow (0.5×)
            </button>
            <button
              type="button"
              className={`seg-btn ${speed === 'normal' ? 'seg-btn-active' : ''}`}
              onClick={() => onSpeedChange('normal')}
            >
              ⚡ Normal (1×)
            </button>
          </div>
        </div>
      </section>

      {/* Right/Bottom: Hand Switcher, 6-Loop Challenge & Muscle-Memory Stats */}
      <section className="pane-coach card-surface">
        <div className="coach-top-bar">
          <div>
            <h1 className="lesson-heading">4-Move Trigger Drill</h1>
            <p className="lesson-goal-title">Build super-fast cube muscle memory!</p>
          </div>
          <div className="segmented-control" role="tablist" aria-label="Choose hand trigger">
            <button
              type="button"
              role="tab"
              aria-selected={hand === 'right'}
              className={`seg-btn ${hand === 'right' ? 'seg-btn-active' : ''}`}
              onClick={() => resetDrill('right')}
            >
              Right Trigger
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={hand === 'left'}
              className={`seg-btn ${hand === 'left' ? 'seg-btn-active' : ''}`}
              onClick={() => resetDrill('left')}
            >
              Left Trigger
            </button>
          </div>
        </div>

        <div className="coach-scroll-body">
          <div className="magic-six-card">
            <div className="magic-six-header">
              <Sparkles size={22} color="#CA8A04" />
              <h2>The Magic 6× Cube Trick!</h2>
            </div>
            <p>
              Start with a <strong>solved cube</strong> and do the <strong>{cfg.name}</strong>{' '}
              <strong>6 times in a row</strong> without stopping. Even though it looks totally scrambled
              after #1, #2, #3, #4, and #5 — on <strong>#6 it MAGICALLY snaps back to solved!</strong>
            </p>
            <div className="six-dots-bar" aria-label={`${loopCount} of 6 loops complete`}>
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className={`six-dot ${loopCount >= n ? 'six-dot-filled' : ''}`}>
                  {n}
                </div>
              ))}
            </div>
          </div>

          {justFinishedSix && (
            <div className="celebration-banner" role="status">
              <Trophy size={26} color="#CA8A04" />
              <div>
                <strong>BOOM! 6× Magic Loop Complete! 🎉</strong>
                <p>The cube snapped right back to solved — your fingers are getting super fast!</p>
              </div>
            </div>
          )}

          <div className="kid-tip-box">
            <Flame size={20} color="#EA580C" />
            <span>{cfg.fingerTip}</span>
          </div>

          <div className="drill-stats-grid">
            <div className="stat-card">
              <span className="stat-num">{progress.triggerRightReps}</span>
              <span className="stat-label">Right Triggers Done</span>
            </div>
            <div className="stat-card">
              <span className="stat-num">{progress.triggerLeftReps}</span>
              <span className="stat-label">Left Triggers Done</span>
            </div>
            <div className="stat-card">
              <span className="stat-num">{progress.sixLoopBadges}</span>
              <span className="stat-label">Magic 6× Badges</span>
            </div>
          </div>

          <div className="active-case-detail">
            <h3>Why is this 4-move pattern so awesome?</h3>
            <p>
              Once your hands know the <strong>Right Trigger</strong> and <strong>Left Trigger</strong> by
              heart, you already know the moves for <strong>Step 3 (White Corners)</strong>,{' '}
              <strong>Step 4 (Middle Edges)</strong>, <strong>Step 5 (Yellow Cross)</strong>, and the{' '}
              <strong>Step 7 Grand Finale</strong>!
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}
