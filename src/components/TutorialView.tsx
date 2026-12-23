import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Award,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileText,
  Focus,
  Lightbulb,
  RefreshCw,
  Sparkles,
  Star,
  Target,
  WifiOff,
  PlayCircle,
} from 'lucide-react'
import { generatePracticeCubeForStage, solveBeginnerMethod } from '../cube/beginnerSolver'
import { applyMoves } from '../cube/cubeModel'
import type { BeginnerStageId, CoachingStep, CubeState, Move } from '../cube/types'
import { CURRICULUM_STAGES, getStageGuidePdfUrl, getStageLesson } from '../data/curriculum'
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
  // Stage focus mask ON by default for steps 1-6 so future-step pieces are muted gray
  const [focusColors, setFocusColors] = useState(true)
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )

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

  useEffect(() => {
    const onOnline = () => setIsOnline(true)
    const onOffline = () => setIsOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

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
    if (moveIndex >= activeMoves.length) return undefined
    if (tab === 'learn') {
      if (activeCase.moveHighlights && activeCase.moveHighlights[moveIndex]) {
        return activeCase.moveHighlights[moveIndex]
      }
      return activeCase.highlightCubies
    }
    return activePracticeStep?.highlightCubies
  }, [tab, activeCase, activePracticeStep, moveIndex, activeMoves.length])

  const currentMoveNote: string | undefined = useMemo(() => {
    if (tab === 'learn') {
      return activeCase.moveNotes?.[moveIndex]
    }
    return activePracticeStep?.title
  }, [tab, activeCase, activePracticeStep, moveIndex])

  const displayedState: CubeState = useMemo(() => {
    return applyMoves(baseState, activeMoves.slice(0, moveIndex))
  }, [baseState, activeMoves, moveIndex])

  const hasMorePracticeChunks =
    tab === 'practice' && practiceStepIdx < practiceData.stageSteps.length - 1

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

  const handlePracticeNextChunk = useCallback(() => {
    if (practiceStepIdx < practiceData.stageSteps.length - 1) {
      setPracticeStepIdx((i) => i + 1)
      setMoveIndex(0)
      setActiveMove(null)
      setIsAutoPlaying(false)
    }
  }, [practiceStepIdx, practiceData.stageSteps.length])

  const handlePracticePrevChunk = useCallback(() => {
    if (practiceStepIdx > 0) {
      setPracticeStepIdx((i) => i - 1)
      setMoveIndex(0)
      setActiveMove(null)
      setIsAutoPlaying(false)
    }
  }, [practiceStepIdx])

  const playNextMove = useCallback(() => {
    if (activeMove !== null) return
    if (moveIndex >= activeMoves.length) {
      if (hasMorePracticeChunks) {
        handlePracticeNextChunk()
      } else {
        setIsAutoPlaying(false)
      }
      return
    }
    setActiveMove(activeMoves[moveIndex])
    setAnimationNonce((n) => n + 1)
  }, [activeMove, moveIndex, activeMoves, hasMorePracticeChunks, handlePracticeNextChunk])

  const handleBack = () => {
    if (activeMove !== null) return
    setIsAutoPlaying(false)
    if (moveIndex > 0) {
      setMoveIndex((i) => Math.max(0, i - 1))
    } else if (tab === 'practice' && practiceStepIdx > 0) {
      handlePracticePrevChunk()
    }
  }

  const handleReplayMove = () => {
    if (activeMove !== null || activeMoves.length === 0) return
    setIsAutoPlaying(false)
    if (moveIndex < activeMoves.length) {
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
  }, [activeMove, activeMoves.length, tab, onMarkStageLearned, stageId])

  // Drive AutoPlay timer cleanly
  useEffect(() => {
    if (!isAutoPlaying || activeMove !== null || moveIndex >= activeMoves.length) return
    const pauseMs = speed === 'slow' ? 540 : 290
    const timer = window.setTimeout(() => {
      playNextMove()
    }, pauseMs)
    return () => window.clearTimeout(timer)
  }, [isAutoPlaying, activeMove, moveIndex, activeMoves.length, speed, playNextMove])

  const previewMove = !activeMove && moveIndex < activeMoves.length ? activeMoves[moveIndex] : null
  const isStageLearned = progress.completedStages.includes(stageId)
  const isStagePracticed = progress.practicedStages.includes(stageId)

  const handleClaimPracticeStar = () => {
    onMarkStagePracticed(stageId)
    onMarkStageLearned(stageId)
    setJustCelebrated(true)
  }

  const atEndOfSequence = moveIndex >= activeMoves.length
  const practiceNextLabel =
    atEndOfSequence && hasMorePracticeChunks
      ? `Next Sub-step (${practiceStepIdx + 2}/${practiceData.stageSteps.length})`
      : undefined

  return (
    <div className="tutorial-wrapper">
      {/* 8-Step Horizontal Stage Selector */}
      <nav className="stage-stepper" aria-label="8 EasiestSolve Steps">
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
                  size={13}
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

            <div className="pane-cube-badges">
              {tab === 'learn' && stageId <= 6 && (
                <button
                  type="button"
                  id="btn-toggle-focus-mask"
                  className={`focus-toggle-btn ${focusColors ? 'focus-toggle-on' : ''}`}
                  onClick={() => setFocusColors((f) => !f)}
                  aria-pressed={focusColors}
                  title="Gray out later-step stickers so you can focus only on this step"
                >
                  <Focus size={15} />
                  <span>{focusColors ? 'Focus Mode ON' : 'All Colors'}</span>
                </button>
              )}
              {tab === 'learn' && activeCase.algorithmLabel && (
                <span className="alg-tag">{activeCase.algorithmLabel}</span>
              )}
            </div>
          </div>

          <div className="cube-viewport">
            <RubiksCube3D
              state={displayedState}
              activeMove={activeMove}
              animationNonce={animationNonce}
              previewMove={tab === 'learn' || practiceHintShown ? previewMove : null}
              speed={speed}
              highlightCubies={tab === 'learn' || practiceHintShown ? highlightCubies : undefined}
              stageMask={tab === 'learn' && focusColors ? stageId : null}
              showPeekBottom={lesson.showPeekBottom}
              onAnimationComplete={handleAnimComplete}
              ariaLabel={`3D Rubik's Cube for ${lesson.title}`}
            />
          </div>

          {tab === 'learn' || practiceHintShown ? (
            <MoveControlsBar
              moves={activeMoves}
              moveIndex={moveIndex}
              isAnimating={activeMove !== null}
              isAutoPlaying={isAutoPlaying}
              speed={speed}
              showNotation={showNotation}
              currentMoveNote={currentMoveNote}
              onNext={playNextMove}
              onBack={handleBack}
              onReplayMove={handleReplayMove}
              onReplayAll={handleReplayAll}
              onToggleAutoPlay={handleToggleAutoPlay}
              onSpeedChange={onSpeedChange}
              canGoBackOverride={
                activeMove === null && (moveIndex > 0 || (tab === 'practice' && practiceStepIdx > 0))
              }
              canGoNextOverride={
                activeMove === null && (!atEndOfSequence || hasMorePracticeChunks)
              }
              nextLabel={practiceNextLabel}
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

        {/* Right/Bottom: Lesson Guide, Video Link, Case Cards, or Practice Challenge */}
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

              {/* Per-Step Official Video + Offline Printable PDF Guide Cards */}
              <div className="lesson-resource-links">
                <a
                  href={lesson.videoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`video-link-card ${!isOnline ? 'video-link-offline' : ''}`}
                  id={`link-video-step-${lesson.id}`}
                >
                  <span className="video-link-icon">
                    {isOnline ? <PlayCircle size={20} /> : <WifiOff size={18} />}
                  </span>
                  <span className="video-link-body">
                    <strong>Watch Step {lesson.id} Video</strong>
                    <span>
                      {isOnline
                        ? 'Official EasiestSolve YouTube lesson'
                        : 'Needs Wi-Fi — 3D & PDF work offline!'}
                    </span>
                  </span>
                  <ExternalLink size={16} className="video-link-arrow" />
                </a>

                <a
                  href={getStageGuidePdfUrl(lesson.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="video-link-card guide-link-card"
                  id={`link-guide-step-${lesson.id}`}
                >
                  <span className="video-link-icon guide-link-icon">
                    <FileText size={20} />
                  </span>
                  <span className="video-link-body">
                    <strong>View Step {lesson.id} Guide (PDF)</strong>
                    <span>Printable illustrated page {lesson.guidePage} · Works offline</span>
                  </span>
                  <ExternalLink size={16} className="video-link-arrow" />
                </a>
              </div>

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
                {stageId < 8 && (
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

              <a
                href={getStageGuidePdfUrl(lesson.id)}
                target="_blank"
                rel="noopener noreferrer"
                className="video-link-card guide-link-card guide-link-compact"
              >
                <span className="video-link-icon guide-link-icon">
                  <FileText size={18} />
                </span>
                <span className="video-link-body">
                  <strong>Need a quick peek? View Step {lesson.id} Guide (PDF)</strong>
                  <span>Opens illustrated printable page {lesson.guidePage} · Works 100% offline</span>
                </span>
                <ExternalLink size={16} className="video-link-arrow" />
              </a>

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
                      {stageId < 8
                        ? `Ready to level up to Step ${stageId + 1}: ${CURRICULUM_STAGES[stageId].shortTitle}?`
                        : 'You practiced Step 8 "Finish Him!" — you are a Rubik\'s Cube Champion!'}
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
                {stageId < 8 && (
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
