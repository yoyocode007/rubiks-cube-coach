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
  onRecordTriggerRep: (hand: 'right' | 'left', completedMagicLoop: boolean) => void
}

type PatternId = 'dog' | 'fur' | 'fish' | 'thumbs' | 'finish'

interface PatternConfig {
  id: PatternId
  tabLabel: string
  name: string
  usedInStep: string
  magicOrder: number
  chantSummary: string
  moves: Move[]
  beats: { label: string; cue: string; move: Move }[]
  highlight: string[]
  fingerTip: string
  handTrack: 'right' | 'left'
}

const PATTERN_LIST: readonly PatternConfig[] = [
  {
    id: 'dog',
    tabLabel: 'Step 3: Lost Dog',
    name: 'Lost Dog Rescue',
    usedInStep: 'Step 3: Find the Lost Dogs',
    magicOrder: 6,
    chantSummary: 'Hide Right · Farmer Down · Dog Smells · Go Home!',
    moves: ['D', 'F', "D'", "F'"],
    beats: [
      { label: '1. Hide Right', cue: 'Bottom RIGHT', move: 'D' },
      { label: '2. Farmer Down', cue: 'Front CW', move: 'F' },
      { label: '3. Dog Smells', cue: 'Bottom LEFT', move: "D'" },
      { label: '4. Go Home!', cue: 'Front CCW', move: "F'" },
    ],
    highlight: ['1,-1,1', '1,1,1'],
    fingerTip: 'Hold White Plus on top! Match the dog\'s tail to its farmer, hide the dog away, bring the farmer down, and take the dog home!',
    handTrack: 'right',
  },
  {
    id: 'fur',
    tabLabel: 'Step 5: FUR-URF',
    name: 'FUR-URF (Yellow Plus)',
    usedInStep: 'Step 5: Furry Yellow Plus',
    magicOrder: 6,
    chantSummary: 'F - U - R clockwise · U - R - F counter-clockwise!',
    moves: ['F', 'U', 'R', "U'", "R'", "F'"],
    beats: [
      { label: '1. F Clock', cue: 'Front CW', move: 'F' },
      { label: '2. U Clock', cue: 'Top LEFT', move: 'U' },
      { label: '3. R Clock', cue: 'Right UP', move: 'R' },
      { label: '4. U\' Counter', cue: 'Top RIGHT', move: "U'" },
      { label: '5. R\' Counter', cue: 'Right DOWN', move: "R'" },
      { label: '6. F\' Counter', cue: 'Front CCW', move: "F'" },
    ],
    highlight: ['0,1,-1', '-1,1,0', '1,1,0', '0,1,1'],
    fingerTip: 'Super easy to remember: spell "FUR" all clockwise, then spell "URF" all counter-clockwise!',
    handTrack: 'left',
  },
  {
    id: 'fish',
    tabLabel: 'Step 6: Yellow Fish',
    name: 'Yellow Fish (Sune)',
    usedInStep: 'Step 6: The Yellow Fish',
    magicOrder: 6,
    chantSummary: 'Clock, Clock, Counter — Clock, Clock, FLIP, Counter!',
    moves: ['R', 'U', "R'", 'U', 'R', 'U2', "R'"],
    beats: [
      { label: '1. Clock', cue: 'Right UP', move: 'R' },
      { label: '2. Clock', cue: 'Top LEFT', move: 'U' },
      { label: '3. Counter', cue: 'Right DOWN', move: "R'" },
      { label: '4. Clock', cue: 'Top LEFT', move: 'U' },
      { label: '5. Clock', cue: 'Right UP', move: 'R' },
      { label: '6. FLIP!', cue: 'Top TWICE', move: 'U2' },
      { label: '7. Counter', cue: 'Right DOWN', move: "R'" },
    ],
    highlight: ['-1,1,1', '1,1,1', '1,1,-1', '-1,1,-1'],
    fingerTip: 'Just alternate RIGHT, TOP, RIGHT, TOP, RIGHT, TOP, RIGHT while saying the chant out loud!',
    handTrack: 'right',
  },
  {
    id: 'thumbs',
    tabLabel: "Step 7: Mario's Pipe",
    name: "Mario's Pipe (Bob\u2011omb Story)",
    usedInStep: "Step 7: Mario's Pipe",
    magicOrder: 3,
    chantSummary: 'Mario down · Luigi down · Toad down · Bob-omb BOOM! · Mario up · Luigi up · Save Toad! · Fix boom · Flip pipe!',
    moves: ["R'", 'F', "R'", 'B2', 'R', "F'", "R'", 'B2', 'R2'],
    beats: [
      { label: '1. Mario Down', cue: 'Right DOWN', move: "R'" },
      { label: '2. Luigi Down', cue: 'Front CW ↓', move: 'F' },
      { label: '3. Toad Down', cue: 'Right DOWN', move: "R'" },
      { label: '4. Bob\u2011omb!', cue: 'Back FLIP 180°', move: 'B2' },
      { label: '5. Mario Up', cue: 'Right UP', move: 'R' },
      { label: '6. Luigi Up', cue: 'Front CCW ↑', move: "F'" },
      { label: '7. Save Toad!', cue: 'Right DOWN', move: "R'" },
      { label: '8. Fix Boom', cue: 'Back FLIP 180°', move: 'B2' },
      { label: '9. Flip Pipe!', cue: 'Right FLIP 180°', move: 'R2' },
    ],
    highlight: ['1,1,1', '-1,1,1', '1,1,-1', '-1,1,-1'],
    fingerTip: 'Keep your Left Thumb on top-left of Yellow! Watch the right side: R\' & F drop DOWN into the pipes, R & F\' pop UP — then Mario goes back DOWN to save Toad!',
    handTrack: 'left',
  },
  {
    id: 'finish',
    tabLabel: "Step 8: Oliver's Battle",
    name: "Oliver's Final Battle",
    usedInStep: "Step 8: Oliver's Final Battle",
    magicOrder: 3,
    chantSummary: 'Gateway FLIP! · 3 Golden Glims (1-2-3) · Mitey\'s 5-Hit COUNTER-Attack (1-2-3-4-5) · Mornstar · Close Gate!',
    moves: ['R2', 'U', 'R', 'U', "R'", "U'", "R'", "U'", "R'", 'U', "R'"],
    beats: [
      { label: '1. Gateway FLIP', cue: 'Right TWICE', move: 'R2' },
      { label: '2. Glim #1', cue: 'Top LEFT', move: 'U' },
      { label: '3. Glim #2', cue: 'Right UP', move: 'R' },
      { label: '4. Glim #3', cue: 'Top LEFT', move: 'U' },
      { label: '5. Counter #1', cue: 'Right DOWN', move: "R'" },
      { label: '6. Counter #2', cue: 'Top RIGHT', move: "U'" },
      { label: '7. Counter #3', cue: 'Right DOWN', move: "R'" },
      { label: '8. Counter #4', cue: 'Top RIGHT', move: "U'" },
      { label: '9. Counter #5', cue: 'Right DOWN', move: "R'" },
      { label: '10. Mornstar!', cue: 'Top LEFT', move: 'U' },
      { label: '11. Close Gate!', cue: 'Right DOWN', move: "R'" },
    ],
    highlight: ['0,1,1', '1,1,0', '-1,1,0'],
    fingerTip: 'Alternate RIGHT, TOP, RIGHT, TOP... starting with Oliver\'s Gateway FLIP (180°)! 3 Golden Glims clockwise (1-2-3), Mitey\'s 5-hit COUNTER-attack counter-clockwise (1-2-3-4-5), then Mornstar (Clock) & Close Gate (Counter)!',
    handTrack: 'right',
  },
]

export const TriggerDrillView: React.FC<TriggerDrillViewProps> = ({
  progress,
  speed,
  showNotation,
  onSpeedChange,
  onRecordTriggerRep,
}) => {
  const [patternId, setPatternId] = useState<PatternId>('fish')
  const [cubeState, setCubeState] = useState<CubeState>(() => createSolvedCube())
  const [beatIndex, setBeatIndex] = useState(0)
  const [loopCount, setLoopCount] = useState(0)
  const [activeMove, setActiveMove] = useState<Move | null>(null)
  const [nonce, setNonce] = useState(0)
  const [autoPlaying, setAutoPlaying] = useState(false)
  const [justFinishedMagic, setJustFinishedMagic] = useState(false)
  const activePatternPillRef = React.useRef<HTMLButtonElement | null>(null)

  const cfg = PATTERN_LIST.find((p) => p.id === patternId) ?? PATTERN_LIST[0]

  useEffect(() => {
    activePatternPillRef.current?.scrollIntoView({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    })
  }, [patternId])

  const resetDrill = useCallback((nextId?: PatternId) => {
    if (nextId) setPatternId(nextId)
    setAutoPlaying(false)
    setActiveMove(null)
    setCubeState(createSolvedCube())
    setBeatIndex(0)
    setLoopCount(0)
    setJustFinishedMagic(false)
  }, [])

  const triggerNextBeat = useCallback(() => {
    if (activeMove !== null) return
    setJustFinishedMagic(false)
    const mv = cfg.moves[beatIndex]
    setActiveMove(mv)
    setNonce((n) => n + 1)
  }, [activeMove, beatIndex, cfg.moves])

  const handleAnimComplete = useCallback(() => {
    if (!activeMove) return
    const nextCube = applyMove(cubeState, activeMove)
    setCubeState(nextCube)
    setActiveMove(null)

    const nextBeat = (beatIndex + 1) % cfg.moves.length
    setBeatIndex(nextBeat)

    if (nextBeat === 0) {
      const nextLoops = loopCount + 1
      if (nextLoops >= cfg.magicOrder && isSolved(nextCube)) {
        setLoopCount(cfg.magicOrder)
        setAutoPlaying(false)
        setJustFinishedMagic(true)
        onRecordTriggerRep(cfg.handTrack, true)
      } else {
        setLoopCount(nextLoops >= cfg.magicOrder ? 1 : nextLoops)
        onRecordTriggerRep(cfg.handTrack, false)
      }
    }
  }, [activeMove, cubeState, beatIndex, loopCount, cfg, onRecordTriggerRep])

  useEffect(() => {
    if (!autoPlaying || activeMove !== null) return
    const delay = speed === 'slow' ? 460 : 210
    const t = window.setTimeout(() => {
      triggerNextBeat()
    }, delay)
    return () => window.clearTimeout(t)
  }, [autoPlaying, activeMove, speed, triggerNextBeat])

  const currentBeat = cfg.beats[beatIndex] ?? cfg.beats[0]
  const totalChantReps = progress.triggerRightReps + progress.triggerLeftReps

  return (
    <div className="tutorial-wrapper">
      {/* 5 EasiestSolve Pattern & Chant Selector Pills */}
      <nav className="pattern-picker-bar" aria-label="Choose EasiestSolve pattern chant">
        {PATTERN_LIST.map((p) => {
          const active = p.id === patternId
          return (
            <button
              key={p.id}
              ref={active ? activePatternPillRef : undefined}
              type="button"
              className={`pattern-pill ${active ? 'pattern-pill-active' : ''}`}
              onClick={() => resetDrill(p.id)}
              aria-pressed={active}
            >
              {p.tabLabel}
            </button>
          )
        })}
      </nav>

      <div className="split-pane">
        {/* Left/Top: 3D Cube + Live Beat Pad */}
        <section className="pane-cube card-surface">
          <div className="pane-cube-header">
            <span className="hold-cue-pill">
              <Zap size={16} />
              <span>
                Magic {cfg.magicOrder}× Loop: {loopCount} / {cfg.magicOrder} Rounds
              </span>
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
              ariaLabel={`3D Rubik's Cube for ${cfg.name} chant drill`}
            />
          </div>

          {/* Rhythmic Chant Beat Pads */}
          <div
            className={`chant-beats-grid ${cfg.beats.length <= 4 ? 'chant-beats-4' : ''}`}
            aria-label={`${cfg.name} chant beats`}
          >
            {cfg.beats.map((b, idx) => {
              const isCurrent = idx === beatIndex
              const isDoneInRep = idx < beatIndex
              return (
                <div
                  key={`${cfg.id}-${idx}`}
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
                if (loopCount === cfg.magicOrder) setLoopCount(0)
                setAutoPlaying((a) => !a)
              }}
            >
              {autoPlaying ? <Pause size={20} /> : <Play size={20} />}
              <span>{autoPlaying ? 'Pause Auto' : `Auto ${cfg.magicOrder}× Loop`}</span>
            </button>

            <button
              type="button"
              id="btn-tap-trigger-beat"
              className="btn btn-green btn-icon-label btn-primary-next"
              onClick={() => {
                if (loopCount === cfg.magicOrder) setLoopCount(0)
                setAutoPlaying(false)
                triggerNextBeat()
              }}
              disabled={activeMove !== null}
            >
              <Zap size={20} />
              <span>Do Beat: {currentBeat.label}</span>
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

        {/* Right/Bottom: Chant Guide, Magic Loop & Muscle-Memory Stats */}
        <section className="pane-coach card-surface">
          <div className="coach-top-bar">
            <div>
              <span className="step-counter-pill">{cfg.usedInStep}</span>
              <h1 className="lesson-heading" style={{ marginTop: 6 }}>{cfg.name}</h1>
              <p className="lesson-goal-title">{cfg.chantSummary}</p>
            </div>
          </div>

          <div className="coach-scroll-body">
            <div className="magic-six-card">
              <div className="magic-six-header">
                <Sparkles size={22} color="#CA8A04" />
                <h2>The Magic {cfg.magicOrder}× Cube Trick!</h2>
              </div>
              <p>
                Start with a <strong>solved cube</strong> and chant <strong>{cfg.name}</strong>{' '}
                <strong>{cfg.magicOrder} times in a row</strong>! Even though it looks scrambled along
                the way, on round <strong>#{cfg.magicOrder} it MAGICALLY snaps right back to solved!</strong>
              </p>
              <div className="six-dots-bar" aria-label={`${loopCount} of ${cfg.magicOrder} loops complete`}>
                {Array.from({ length: cfg.magicOrder }, (_, idx) => idx + 1).map((n) => (
                  <div key={n} className={`six-dot ${loopCount >= n ? 'six-dot-filled' : ''}`}>
                    {n}
                  </div>
                ))}
              </div>
            </div>

            {justFinishedMagic && (
              <div className="celebration-banner" role="status">
                <Trophy size={26} color="#CA8A04" />
                <div>
                  <strong>BOOM! Magic {cfg.magicOrder}× Loop Complete! 🎉</strong>
                  <p>The cube snapped right back to solved — you&apos;ve got this chant in muscle memory!</p>
                </div>
              </div>
            )}

            <div className="kid-tip-box">
              <Flame size={20} color="#EA580C" />
              <span>{cfg.fingerTip}</span>
            </div>

            <div className="drill-stats-grid">
              <div className="stat-card">
                <span className="stat-num">{totalChantReps}</span>
                <span className="stat-label">Chants Practiced</span>
              </div>
              <div className="stat-card">
                <span className="stat-num">{progress.sixLoopBadges}</span>
                <span className="stat-label">Magic Loop Badges</span>
              </div>
              <div className="stat-card">
                <span className="stat-num">{cfg.moves.length}</span>
                <span className="stat-label">Moves in Pattern</span>
              </div>
            </div>

            <div className="active-case-detail">
              <h3>Why practice the EasiestSolve chants?</h3>
              <p>
                Instead of memorizing hard robot letters like <code>R&apos; F R&apos; B2</code>,
                saying the rhythmic chants out loud while your hands turn makes Steps 3, 5, 6, 7, and 8
                feel like a catchy song you never forget!
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
