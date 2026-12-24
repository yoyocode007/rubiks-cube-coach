import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  Award,
  BookOpen,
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
import {
  CURRICULUM_STAGES,
  getStageGuidePdfUrl,
  getStageLesson,
  type ExplanationCubePreview,
} from '../data/curriculum'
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

type LessonTab = 'explanations' | 'learn' | 'practice'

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
  const [tab, setTab] = useState<LessonTab>('explanations')
  const [selectedCaseIdx, setSelectedCaseIdx] = useState(0)
  const [selectedExplainIdx, setSelectedExplainIdx] = useState(0)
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

  const explainPreviews: ExplanationCubePreview[] = useMemo(() => {
    const list: ExplanationCubePreview[] = []
    for (const block of lesson.explanationGuide.blocks) {
      if (block.cubePreview) list.push(block.cubePreview)
    }
    if (lesson.explanationGuide.goalPreview) {
      list.push(lesson.explanationGuide.goalPreview)
    }
    return list
  }, [lesson.explanationGuide])

  const activeExplainPreview = explainPreviews[selectedExplainIdx] ?? explainPreviews[0]
  const activeCase = lesson.cases[selectedCaseIdx] ?? lesson.cases[0]
  const activePracticeStep = practiceData.stageSteps[practiceStepIdx]

  const baseState: CubeState = useMemo(() => {
    if (tab === 'explanations') return activeExplainPreview.state
    if (tab === 'learn') return activeCase.setupState
    return activePracticeStep ? activePracticeStep.beforeState : practiceData.startCube
  }, [tab, activeExplainPreview, activeCase, activePracticeStep, practiceData.startCube])

  const activeMoves: Move[] = useMemo(() => {
    if (tab === 'explanations') return []
    if (tab === 'learn') return activeCase.demoMoves
    return activePracticeStep ? activePracticeStep.moves : []
  }, [tab, activeCase, activePracticeStep])

  const highlightCubies: string[] | undefined = useMemo(() => {
    if (tab === 'explanations') return activeExplainPreview.highlightCubies
    if (moveIndex >= activeMoves.length) return undefined
    if (tab === 'learn') {
      if (activeCase.moveHighlights && activeCase.moveHighlights[moveIndex]) {
        return activeCase.moveHighlights[moveIndex]
      }
      return activeCase.highlightCubies
    }
    return activePracticeStep?.highlightCubies
  }, [tab, activeExplainPreview, activeCase, activePracticeStep, moveIndex, activeMoves.length])

  const currentMoveNote: string | undefined = useMemo(() => {
    if (tab === 'learn') {
      return activeCase.moveNotes?.[moveIndex]
    }
    if (tab === 'practice') {
      return activePracticeStep?.title
    }
    return undefined
  }, [tab, activeCase, activePracticeStep, moveIndex])

  const displayedState: CubeState = useMemo(() => {
    if (tab === 'explanations') return baseState
    return applyMoves(baseState, activeMoves.slice(0, moveIndex))
  }, [tab, baseState, activeMoves, moveIndex])

  const hasMorePracticeChunks =
    tab === 'practice' && practiceStepIdx < practiceData.stageSteps.length - 1

  const replayTimerRef = React.useRef<number | null>(null)
  const activeStagePillRef = React.useRef<HTMLButtonElement | null>(null)

  const clearReplayTimer = useCallback(() => {
    if (replayTimerRef.current !== null) {
      window.clearTimeout(replayTimerRef.current)
      replayTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    return () => clearReplayTimer()
  }, [clearReplayTimer])

  useEffect(() => {
    activeStagePillRef.current?.scrollIntoView({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    })
  }, [stageId])

  const handleSelectCase = (idx: number) => {
    clearReplayTimer()
    setSelectedCaseIdx(idx)
    setMoveIndex(0)
    setActiveMove(null)
    setIsAutoPlaying(false)
  }

  const handleSwitchTab = (nextTab: LessonTab) => {
    clearReplayTimer()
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
    clearReplayTimer()
    setPracticeSeed((s) => s + 137)
    setPracticeStepIdx(0)
    setPracticeHintShown(false)
    setMoveIndex(0)
    setActiveMove(null)
    setIsAutoPlaying(false)
    setJustCelebrated(false)
  }

  const handlePracticeNextChunk = useCallback(() => {
    clearReplayTimer()
    if (practiceStepIdx < practiceData.stageSteps.length - 1) {
      setPracticeStepIdx((i) => i + 1)
      setMoveIndex(0)
      setActiveMove(null)
      setIsAutoPlaying(false)
    }
  }, [clearReplayTimer, practiceStepIdx, practiceData.stageSteps.length])

  const handlePracticePrevChunk = useCallback(() => {
    clearReplayTimer()
    if (practiceStepIdx > 0) {
      setPracticeStepIdx((i) => i - 1)
      setMoveIndex(0)
      setActiveMove(null)
      setIsAutoPlaying(false)
    }
  }, [clearReplayTimer, practiceStepIdx])

  const playNextMove = useCallback(() => {
    if (activeMove !== null) return
    clearReplayTimer()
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
  }, [activeMove, clearReplayTimer, moveIndex, activeMoves, hasMorePracticeChunks, handlePracticeNextChunk])

  const handleBack = () => {
    if (activeMove !== null) return
    clearReplayTimer()
    setIsAutoPlaying(false)
    if (moveIndex > 0) {
      setMoveIndex((i) => Math.max(0, i - 1))
    } else if (tab === 'practice' && practiceStepIdx > 0) {
      handlePracticePrevChunk()
    }
  }

  const handleReplayMove = () => {
    if (activeMove !== null || activeMoves.length === 0 || moveIndex <= 0) return
    clearReplayTimer()
    setIsAutoPlaying(false)
    const targetIdx = Math.min(activeMoves.length - 1, moveIndex - 1)
    const mv = activeMoves[targetIdx]
    setMoveIndex(targetIdx)
    replayTimerRef.current = window.setTimeout(() => {
      replayTimerRef.current = null
      setActiveMove(mv)
      setAnimationNonce((n) => n + 1)
    }, 24)
  }

  const handleReplayAll = () => {
    clearReplayTimer()
    setActiveMove(null)
    setMoveIndex(0)
    setIsAutoPlaying(true)
  }

  const handleToggleAutoPlay = () => {
    clearReplayTimer()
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

  const previewMove =
    tab === 'explanations'
      ? (activeExplainPreview.previewMove ?? null)
      : !activeMove && moveIndex < activeMoves.length
        ? activeMoves[moveIndex]
        : null
  const explainStageMask: BeginnerStageId | null = !focusColors
    ? null
    : activeExplainPreview.stageMask !== undefined
      ? activeExplainPreview.stageMask
      : stageId
  const activeStageMask: BeginnerStageId | null =
    tab === 'explanations' ? explainStageMask : tab === 'learn' && focusColors ? stageId : null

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
              ref={isCurrent ? activeStagePillRef : undefined}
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
        {/* Left/Top: 3D Cube + Move Playback or Explanation Example Switcher */}
        <section className="pane-cube card-surface">
          <div className="pane-cube-header">
            <span className="hold-cue-pill">
              <Target size={16} />
              <span>{lesson.holdCue}</span>
            </span>

            <div className="pane-cube-badges">
              {(tab === 'explanations' || tab === 'learn') && stageId <= 6 && (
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
              {tab === 'explanations' && activeExplainPreview && (
                <span className="alg-tag">{activeExplainPreview.label}</span>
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
              previewMove={tab === 'explanations' || tab === 'learn' || practiceHintShown ? previewMove : null}
              speed={speed}
              highlightCubies={tab === 'explanations' || tab === 'learn' || practiceHintShown ? highlightCubies : undefined}
              stageMask={activeStageMask}
              showPeekBottom={lesson.showPeekBottom}
              onAnimationComplete={handleAnimComplete}
              ariaLabel={`3D Rubik's Cube for ${lesson.title}`}
            />
          </div>

          {tab === 'explanations' ? (
            <div className="explain-cube-bar">
              <div className="explain-cube-caption">
                <Lightbulb size={18} className="icon-amber" />
                <span>{activeExplainPreview.caption}</span>
              </div>
              {explainPreviews.length > 1 && (
                <div className="explain-preview-pills" role="group" aria-label="3D examples for this step">
                  {explainPreviews.map((pv, idx) => (
                    <button
                      key={`${pv.label}-${idx}`}
                      type="button"
                      className={`explain-preview-pill ${idx === selectedExplainIdx ? 'explain-preview-pill-active' : ''}`}
                      onClick={() => setSelectedExplainIdx(idx)}
                      aria-pressed={idx === selectedExplainIdx}
                    >
                      {pv.label}
                    </button>
                  ))}
                </div>
              )}
              <div className="explain-cube-hint">
                Drag the cube with your finger to look all around · Ready to animate? Tap <strong>Learn Cases</strong>!
              </div>
            </div>
          ) : tab === 'learn' || practiceHintShown ? (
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

        {/* Right/Bottom: 1. Explanations -> 2. Learn Cases -> 3. Practice Step */}
        <section className="pane-coach card-surface">
          <div className="coach-top-bar coach-top-bar-stacked">
            <div>
              <h1 className="lesson-heading">{lesson.title}</h1>
              <p className="lesson-goal-title">{lesson.goalTitle}</p>
            </div>
            <div className="segmented-control tutorial-tabs" role="tablist" aria-label="Lesson mode">
              <button
                type="button"
                role="tab"
                id="tab-explanations"
                aria-selected={tab === 'explanations'}
                className={`seg-btn ${tab === 'explanations' ? 'seg-btn-active' : ''}`}
                onClick={() => handleSwitchTab('explanations')}
              >
                <BookOpen size={16} />
                <span>Explanations</span>
              </button>
              <button
                type="button"
                role="tab"
                id="tab-learn-cases"
                aria-selected={tab === 'learn'}
                className={`seg-btn ${tab === 'learn' ? 'seg-btn-active' : ''}`}
                onClick={() => handleSwitchTab('learn')}
              >
                <Eye size={16} />
                <span>Learn Cases</span>
              </button>
              <button
                type="button"
                role="tab"
                id="tab-practice-step"
                aria-selected={tab === 'practice'}
                className={`seg-btn ${tab === 'practice' ? 'seg-btn-active' : ''}`}
                onClick={() => handleSwitchTab('practice')}
              >
                <Target size={16} />
                <span>Practice Step</span>
              </button>
            </div>
          </div>

          {tab === 'explanations' ? (
            <div className="coach-scroll-body">
              <div className="explain-hold-banner">
                <Target size={19} className="explain-hold-icon" />
                <div>
                  <span className="explain-hold-kicker">HOW TO HOLD THE CUBE</span>
                  <strong>{lesson.explanationGuide.holdCard}</strong>
                </div>
              </div>

              <p className="lesson-summary">{lesson.explanationGuide.intro}</p>

              <div className="explain-blocks-list">
                {lesson.explanationGuide.blocks.map((block) => {
                  const previewIdx = block.cubePreview
                    ? explainPreviews.findIndex((pv) => pv === block.cubePreview)
                    : -1
                  const isPreviewSelected = previewIdx >= 0 && previewIdx === selectedExplainIdx
                  return (
                    <article
                      key={block.id}
                      className={`explain-block-card explain-tone-${block.tone ?? 'blue'}`}
                    >
                      <div className="explain-block-head">
                        <div className="explain-block-head-text">
                          <span className="explain-badge">{block.badge}</span>
                          <h2>{block.title}</h2>
                        </div>
                        {block.diagram && (
                          <div className="explain-diagram-wrap">
                            <MiniCaseDiagram kind={block.diagram} />
                          </div>
                        )}
                      </div>

                      <p className="explain-block-body">{block.body}</p>

                      {block.bullets && block.bullets.length > 0 && (
                        <ul className="explain-bullets">
                          {block.bullets.map((line, i) => (
                            <li key={i}>{line}</li>
                          ))}
                        </ul>
                      )}

                      {block.callout && (
                        <div className="explain-callout">
                          <Lightbulb size={16} className="icon-amber" />
                          <span>{block.callout}</span>
                        </div>
                      )}

                      {previewIdx >= 0 && (
                        <button
                          type="button"
                          className={`explain-show-3d-btn ${isPreviewSelected ? 'explain-show-3d-active' : ''}`}
                          onClick={() => setSelectedExplainIdx(previewIdx)}
                        >
                          <Eye size={15} />
                          <span>
                            {isPreviewSelected
                              ? `Showing on 3D Cube ✓ (${block.cubePreview?.label})`
                              : `Show "${block.cubePreview?.label}" on 3D Cube`}
                          </span>
                        </button>
                      )}
                    </article>
                  )
                })}
              </div>

              <div className="explain-checklist-card">
                <div className="explain-checklist-head">
                  <CheckCircle2 size={19} className="icon-green" />
                  <h3>How Do I Know Step {lesson.id} Is Done?</h3>
                </div>
                <ul className="explain-checklist-ul">
                  {lesson.explanationGuide.doneChecklist.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="stage-footer-actions">
                <button
                  type="button"
                  id="btn-go-learn-cases"
                  className="btn btn-sky btn-icon-label"
                  onClick={() => handleSwitchTab('learn')}
                >
                  <span>Next: Watch 3D Learn Cases</span>
                  <ArrowRight size={19} />
                </button>
                <button
                  type="button"
                  className="btn btn-orange btn-icon-label"
                  onClick={() => handleSwitchTab('practice')}
                >
                  <Target size={19} />
                  <span>Try Practice Step</span>
                </button>
              </div>

              <div className="lesson-resource-links">
                <a
                  href={lesson.videoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`video-link-card ${!isOnline ? 'video-link-offline' : ''}`}
                >
                  <span className="video-link-icon">
                    {isOnline ? <PlayCircle size={20} /> : <WifiOff size={18} />}
                  </span>
                  <span className="video-link-body">
                    <strong>Watch Step {lesson.id} Video</strong>
                    <span>
                      {isOnline
                        ? 'Optional EasiestSolve YouTube lesson'
                        : 'Needs Wi-Fi — all explanations work offline!'}
                    </span>
                  </span>
                  <ExternalLink size={16} className="video-link-arrow" />
                </a>

                <a
                  href={getStageGuidePdfUrl(lesson.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="video-link-card guide-link-card"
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
            </div>
          ) : tab === 'learn' ? (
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
                        : 'You practiced Step 8 "Oliver\'s Final Battle" — Heart mended, you are a Rubik\'s Cube Champion!'}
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
