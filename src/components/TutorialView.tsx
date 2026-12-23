import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Award,
  CheckCircle2,
  Eye,
  Lightbulb,
  RefreshCw,
  Sparkles,
  Star,
  Target,
} from 'lucide-react'
import { generatePracticeCubeForStage, solveBeginnerMethod } from '../cube/beginnerSolver'
import { applyMove, applyMoves } from '../cube/cubeModel'
import type { BeginnerStageId, CoachingStep, CubeState, Move } from '../cube/types'
import { CURRICULUM_STAGES, getStageLesson } from '../data/curriculum'
import type { PlaybackSpeed, UserProgress } from '../utils/storage'
import { MiniCaseDiagram } from './MiniCaseDiagram'
import { MoveControlsBar } from './MoveControlsBar'
import { RubiksCube3D } from './RubiksCube3D'

interface TutorialViewProps {
  stageId: BeginnerStageId
  progress: UserProgress
  speed: PlaybackSpeed
  showNotation: boolean
  onSelectStage: (id: BeginnerStageId) => void
  onSpeedChange: (speed: PlaybackSpeed) => void
  onMarkStageLearned: (id: BeginnerStageId) => void
  onMarkStagePracticed: (id: BeginnerStageId) => void
}

type LessonTab = 'learn' | 'practice'

export const TutorialView: React.FC<TutorialViewProps> = ({
  stageId,
  progress,
  speed,
  showNotation,
  onSelectStage,
  onSpeedChange,
  onMarkStageLearned,
  onMarkStagePracticed,
}) => {
  const lesson = useMemo(() => getStageLesson(stageId), [stageId])
  const [tab, setTab] = useState<LessonTab>('learn')
  const [selectedCaseIdx, setSelectedCaseIdx] = useState(0)

  // Practice mode state
  const [practiceSeed, setPracticeSeed] = useState<number>(() => Date.now() % 100000)
  const [practiceStepIdx, setPracticeStepIdx] = useState(0)
  const [practiceHintShown, setPracticeHintShown] = useState(false)
  const [justCelebrated, setJustCelebrated] = useState(false)

  // Playback state for active 3D cube sequence
  const [moveIndex, setMoveIndex] = useState(0)
  const [activeMove, setActiveMove] = useState<Move | null>(null)
  const [animationNonce, setAnimationNonce] = useState(0)
  const [isAutoPlaying, setIsAutoPlaying] = useState(false)
  const [isReversing, setIsReversing] = useState(false)

  const practiceData = useMemo(() => {
    const startCube = generatePracticeCubeForStage(stageId, practiceSeed)
    const plan = solveBeginnerMethod(startCube)
    const stageSteps: CoachingStep[] = plan.steps.filter((s) => s.stage === stageId)
    return { startCube, stageSteps }
  }, [stageId, practiceSeed])

  const activeCase = lesson.cases[selectedCaseIdx] ?? lesson.cases[0]
  const activePracticeStep = practiceData.stageSteps[practiceStepIdx]

  const baseState: CubeState = useMemo(() => {
    if (tab === 'learn') return activeCase.setupState
    return activePracticeStep ? activePracticeStep.beforeState : practiceData.startCube
  }, [tab, activeCase, activePracticeStep, practiceData.startCube])

  const activeMoves: Move[] = useMemo(() => {
    if (tab === 'learn') return activeCase.demoMoves
    return activePracticeStep ? activePracticeStep.moves : []
  }, [tab, activeCase, activePracticeStep])

  const highlightCubies: string[] | undefined = useMemo(() => {
    if (tab === 'learn') return activeCase.highlightCubies
    return activePracticeStep?.highlightCubies
  }, [tab, activeCase, activePracticeStep])

  const displayedState: CubeState = useMemo(() => {
    return applyMoves(baseState, activeMoves.slice(0, moveIndex))
  }, [baseState, activeMoves, moveIndex])

  // Select case card cleanly
  const handleSelectCase = (idx: number) => {
    setSelectedCaseIdx(idx)
    setMoveIndex(0)
    setActiveMove(null)
    setIsAutoPlaying(false)
  }

  const handleSwitchTab = (nextTab: LessonTab) => {
    setTab(nextTab)
    setMoveIndex(0)
    setActiveMove(null)
    setIsAutoPlaying(false)
    setJustCelebrated(false)
    if (nextTab === 'practice') {
      setPracticeStepIdx(0)
      setPracticeHintShown(false)
    }
  }

  const handleNewPractice = () => {
    setPracticeSeed((s) => s + 137)
    setPracticeStepIdx(0)
    setPracticeHintShown(false)
    setMoveIndex(0)
    setActiveMove(null)
    setIsAutoPlaying(false)
    setJustCelebrated(false)
  }

  const playNextMove = useCallback(() => {
    if (activeMove !== null) return
    if (moveIndex >= activeMoves.length) {
      setIsAutoPlaying(false)
      return
    }
    setIsReversing(false)
    setActiveMove(activeMoves[moveIndex])
    setAnimationNonce((n) => n + 1)
  }, [activeMove, moveIndex, activeMoves])

  const handleBack = () => {
    if (activeMove !== null || moveIndex <= 0) return
    setIsAutoPlaying(false)
    setMoveIndex((i) => Math.max(0, i - 1))
  }

  const handleReplayMove = () => {
    if (activeMove !== null || activeMoves.length === 0) return
    setIsAutoPlaying(false)
    if (moveIndex < activeMoves.length) {
      setIsReversing(false)
      setActiveMove(activeMoves[moveIndex])
      setAnimationNonce((n) => n + 1)
    }
  }

  const handleReplayAll = () => {
    setActiveMove(null)
    setMoveIndex(0)
    setIsAutoPlaying(true)
  }

  const handleToggleAutoPlay = () => {
    if (isAutoPlaying) {
      setIsAutoPlaying(false)
      return
    }
    if (moveIndex >= activeMoves.length) {
      setMoveIndex(0)
    }
    setIsAutoPlaying(true)
  }

  const handleAnimComplete = useCallback(() => {
    if (!activeMove) return
    setActiveMove(null)
    if (!isReversing) {
      setMoveIndex((prev) => {
        const next = Math.min(activeMoves.length, prev + 1)
        if (next === activeMoves.length) {
          setIsAutoPlaying(false)
          if (tab === 'learn') {
            onMarkStageLearned(stageId)
          }
        }
        return next
      })
    }
  }, [activeMove, isReversing, activeMoves.length, tab, onMarkStageLearned, stageId])

  // Drive AutoPlay timer cleanly
  useEffect(() => {
    if (!isAutoPlaying || activeMove !== null || moveIndex >= activeMoves.length) return
    const pauseMs = speed === 'slow' ? 520 : 280
    const timer = window.setTimeout(() => {
      playNextMove()
    }, pauseMs)
    return () => window.clearTimeout(timer)
  }, [isAutoPlaying, activeMove, moveIndex, activeMoves.length, speed, playNextMove])

  // Compute state shown BEFORE animation starts (Three.js animates from `displayedState` by `activeMove`)
  const cubeVisualState = displayedState
  const previewMove = !activeMove && moveIndex < activeMoves.length ? activeMoves[moveIndex] : null

  const isStageLearned = progress.completedStages.includes(stageId)
  const isStagePracticed = progress.practicedStages.includes(stageId)

  const handleClaimPracticeStar = () => {
    onMarkStagePracticed(stageId)
    onMarkStageLearned(stageId)
    setJustCelebrated(true)
  }

  // Handle stepping between coaching chunks in Practice Mode
  const handlePracticeNextChunk = () => {
    if (practiceStepIdx < practiceData.stageSteps.length - 1) {
      setPracticeStepIdx((i) => i + 1)
      setMoveIndex(0)
      setActiveMove(null)
      setIsAutoPlaying(false)
    }
  }

  const handlePracticePrevChunk = () => {
    if (practiceStepIdx > 0) {
      setPracticeStepIdx((i) => i - 1)
      setMoveIndex(0)
      setActiveMove(null)
      setIsAutoPlaying(false)
    }
  }

  // Unused helper reference guard
  void applyMove

  return (
    <div className="tutorial-wrapper">
      {/* 7-Step Horizontal Stage Selector */}
      <nav className="stage-stepper" aria-label="7 Beginner Steps">
        {CURRICULUM_STAGES.map((st) => {
          const isCurrent = st.id === stageId
          const done = progress.completedStages.includes(st.id)
          const practiced = progress.practicedStages.includes(st.id)
          return (
            <button
              key={st.id}
              type="button"
              className={`stage-pill ${isCurrent ? 'stage-pill-active' : ''} ${done ? 'stage-pill-done' : ''}`}
              onClick={() => onSelectStage(st.id)}
              aria-current={isCurrent ? 'step' : undefined}
            >
              <span className="stage-pill-num">{st.id}</span>
              <span className="stage-pill-label">{st.shortTitle}</span>
              {(done || practiced) && (
                <Star
                  size={14}
                  fill="#FACC15"
                  color="#CA8A04"
                  className="stage-pill-star"
                />
              )}
            </button>
          )
        })}
      </nav>

      {/* Main Split-Pane Layout (Side-by-side on iPad Landscape, Stacked on Portrait) */}
      <div className="split-pane">
        {/* Left/Top: 3D Cube + Move Playback */}
        <section className="pane-cube card-surface">
          <div className="pane-cube-header">
            <span className="hold-cue-pill">
              <Target size={16} />
              <span>{lesson.holdCue}</span>
            </span>
            {tab === 'learn' && activeCase.algorithmLabel && (
              <span className="alg-tag">{activeCase.algorithmLabel}</span>
            )}
          </div>

          <div className="cube-viewport">
            <RubiksCube3D
              state={cubeVisualState}
              activeMove={activeMove}
              animationNonce={animationNonce}
              previewMove={tab === 'learn' || practiceHintShown ? previewMove : null}
              speed={speed}
              highlightCubies={tab === 'learn' || practiceHintShown ? highlightCubies : undefined}
              onAnimationComplete={handleAnimComplete}
              ariaLabel={`3D Rubik's Cube for ${lesson.title}`}
            />
          </div>

          {(tab === 'learn' || practiceHintShown) ? (
            <MoveControlsBar
              moves={activeMoves}
              moveIndex={moveIndex}
              isAnimating={activeMove !== null}
              isAutoPlaying={isAutoPlaying}
              speed={speed}
              showNotation={showNotation}
              onNext={playNextMove}
              onBack={handleBack}
              onReplayMove={handleReplayMove}
              onReplayAll={handleReplayAll}
              onToggleAutoPlay={handleToggleAutoPlay}
              onSpeedChange={onSpeedChange}
            />
          ) : (
            <div className="practice-blind-box">
              <p>
                <strong>Your Turn!</strong> Study the scrambled 3D cube above and try solving{' '}
                <strong>{lesson.shortTitle}</strong> on your own cube — or reveal the step-by-step coach anytime!
              </p>
              <button
                type="button"
                className="btn btn-sky btn-icon-label"
                onClick={() => setPracticeHintShown(true)}
              >
                <Eye size={20} />
                <span>Show Step-by-Step Hint</span>
              </button>
            </div>
          )}
        </section>

        {/* Right/Bottom: Lesson Guide, Case Cards, or Practice Challenge */}
        <section className="pane-coach card-surface">
          <div className="coach-top-bar">
            <div>
              <h1 className="lesson-heading">{lesson.title}</h1>
              <p className="lesson-goal-title">{lesson.goalTitle}</p>
            </div>
            <div className="segmented-control" role="tablist" aria-label="Lesson mode">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'learn'}
                className={`seg-btn ${tab === 'learn' ? 'seg-btn-active' : ''}`}
                onClick={() => handleSwitchTab('learn')}
              >
                Learn Cases
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'practice'}
                className={`seg-btn ${tab === 'practice' ? 'seg-btn-active' : ''}`}
                onClick={() => handleSwitchTab('practice')}
              >
                Practice Step
              </button>
            </div>
          </div>

          {tab === 'learn' ? (
            <div className="coach-scroll-body">
              <p className="lesson-summary">{lesson.goalSummary}</p>

              <div className="kid-tip-box">
                <Lightbulb size={20} className="icon-amber" />
                <span>{lesson.magicPhrase}</span>
              </div>

              <div className="cases-section">
                <h2 className="section-subheading">My cube looks like THIS (tap a card):</h2>
                <div className="case-cards-list">
                  {lesson.cases.map((c, idx) => {
                    const selected = idx === selectedCaseIdx
                    return (
                      <button
                        key={c.id}
                        type="button"
                        className={`case-card ${selected ? 'case-card-selected' : ''}`}
                        onClick={() => handleSelectCase(idx)}
                        aria-pressed={selected}
                      >
                        <MiniCaseDiagram kind={c.diagram} />
                        <div className="case-card-text">
                          <strong>{c.title}</strong>
                          <span>{c.subtitle}</span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Active Case Explanation */}
              <div className="active-case-detail">
                <h3>How to solve this case:</h3>
                <p>{activeCase.explanation}</p>
                <div className="case-phrase-pill">
                  <Sparkles size={16} />
                  <span>{activeCase.kidPhrase}</span>
                </div>
              </div>

              {/* Stage Completion Footer */}
              <div className="stage-footer-actions">
                <button
                  type="button"
                  className={`btn ${isStageLearned ? 'btn-secondary' : 'btn-green'} btn-icon-label`}
                  onClick={() => onMarkStageLearned(stageId)}
                >
                  <CheckCircle2 size={20} />
                  <span>{isStageLearned ? 'Step Learned ★' : 'Got It! Earn Step Star ★'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-amber btn-icon-label"
                  onClick={() => handleSwitchTab('practice')}
                >
                  <Award size={20} />
                  <span>Practice This Step</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="coach-scroll-body">
              <div className="practice-header-box">
                <div>
                  <h2>Practice Challenge: {lesson.shortTitle}</h2>
                  <p>
                    Everything before Step {stageId} is already solved for you! Walk through all{' '}
                    <strong>{practiceData.stageSteps.length}</strong> guided sub-steps for this scramble.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-icon-label"
                  onClick={handleNewPractice}
                >
                  <RefreshCw size={18} />
                  <span>New Scramble</span>
                </button>
              </div>

              {practiceHintShown && activePracticeStep && (
                <div className="practice-step-card">
                  <div className="practice-step-meta">
                    <span className="step-counter-pill">
                      Sub-step {practiceStepIdx + 1} of {practiceData.stageSteps.length}
                    </span>
                    {activePracticeStep.algorithmName && (
                      <span className="alg-tag">{activePracticeStep.algorithmName}</span>
                    )}
                  </div>
                  <h3>{activePracticeStep.title}</h3>
                  <p>{activePracticeStep.explanation}</p>
                  <div className="kid-tip-box">
                    <Lightbulb size={18} className="icon-amber" />
                    <span>{activePracticeStep.kidTip}</span>
                  </div>

                  {practiceData.stageSteps.length > 1 && (
                    <div className="practice-chunk-nav">
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={practiceStepIdx === 0}
                        onClick={handlePracticePrevChunk}
                      >
                        Prev Sub-step
                      </button>
                      <button
                        type="button"
                        className="btn btn-sky"
                        disabled={practiceStepIdx >= practiceData.stageSteps.length - 1}
                        onClick={handlePracticeNextChunk}
                      >
                        Next Sub-step →
                      </button>
                    </div>
                  )}
                </div>
              )}

              {justCelebrated && (
                <div className="celebration-banner" role="status">
                  <Sparkles size={24} color="#CA8A04" />
                  <div>
                    <strong>Awesome job! Practice Star Unlocked! ★</strong>
                    <p>
                      {stageId < 7
                        ? `Ready to level up to Step ${stageId + 1}: ${CURRICULUM_STAGES[stageId].shortTitle}?`
                        : 'You practiced the final step — you are a Rubik\'s Cube Champion!'}
                    </p>
                  </div>
                </div>
              )}

              <div className="stage-footer-actions">
                <button
                  type="button"
                  className="btn btn-green btn-icon-label"
                  onClick={handleClaimPracticeStar}
                >
                  <Star size={20} fill="#FACC15" color="#FFFFFF" />
                  <span>
                    {isStagePracticed ? 'Practice Star Earned ★ (Claim Again)' : 'I Solved This Step! ★'}
                  </span>
                </button>
                {stageId < 7 && (
                  <button
                    type="button"
                    className="btn btn-sky btn-icon-label"
                    onClick={() => onSelectStage((stageId + 1) as BeginnerStageId)}
                  >
                    <span>Next Step ({stageId + 1}) →</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
