import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Camera,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  Mic,
  MicOff,
  Paintbrush,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { solveBeginnerMethod } from '../cube/beginnerSolver'
import { applyMoves, createScrambledCube, createSolvedCube, MOVE_INFO } from '../cube/cubeModel'
import type { Color, CubeState, Move, SolvePlan } from '../cube/types'
import type { PlaybackSpeed } from '../utils/storage'
import {
  isSpeechSynthesisSupported,
  isVoiceCommandsSupported,
  speakCoachLine,
  startVoiceCommandListener,
  stopSpeaking,
  type VoiceCommandController,
} from '../utils/voiceCoach'
import { unlockCaptureAudio } from '../utils/autoCapture'
import { CameraScanner } from './CameraScanner'
import { ManualPainter } from './ManualPainter'
import { RubiksCube3D } from './RubiksCube3D'

type HelperMode = 'choose' | 'scan' | 'review' | 'coach'

interface LiveHelperViewProps {
  speed: PlaybackSpeed
  showNotation: boolean
  voiceEnabled: boolean
  onSpeedChange: (speed: PlaybackSpeed) => void
  onVoiceEnabledChange: (enabled: boolean) => void
  onRescueCompleted: () => void
}

export const LiveHelperView: React.FC<LiveHelperViewProps> = ({
  speed,
  showNotation,
  voiceEnabled,
  onSpeedChange,
  onVoiceEnabledChange,
  onRescueCompleted,
}) => {
  const [mode, setMode] = useState<HelperMode>('choose')
  const [workingCube, setWorkingCube] = useState<CubeState>(() => createSolvedCube())
  const [lowConfIndices, setLowConfIndices] = useState<number[]>([])
  const [cameFromCamera, setCameFromCamera] = useState(false)

  // Rescue coaching state
  const [plan, setPlan] = useState<SolvePlan | null>(null)
  const [stepIdx, setStepIdx] = useState(0)
  const [moveIdx, setMoveIdx] = useState(0)
  const [activeMove, setActiveMove] = useState<Move | null>(null)
  const [animNonce, setAnimNonce] = useState(0)
  const [rescueSolved, setRescueSolved] = useState(false)

  // Optional Voice Commands ("Next", "Repeat", "Back")
  const [voiceCmdEnabled, setVoiceCmdEnabled] = useState(false)
  const [voiceCmdStatus, setVoiceCmdStatus] = useState<'idle' | 'listening' | 'unavailable'>('idle')
  const [voiceCmdNote, setVoiceCmdNote] = useState<string>('')
  const voiceListenerRef = useRef<VoiceCommandController | null>(null)
  const repeatTimerRef = useRef<number | null>(null)

  const clearRepeatTimer = useCallback(() => {
    if (repeatTimerRef.current !== null) {
      window.clearTimeout(repeatTimerRef.current)
      repeatTimerRef.current = null
    }
  }, [])

  const currentStep = plan && !plan.alreadySolved ? plan.steps[stepIdx] ?? null : null
  const currentMoves = useMemo(() => (currentStep ? currentStep.moves : []), [currentStep])
  const isAtStepEnd = currentStep !== null && moveIdx >= currentMoves.length
  const isFinalStep = plan !== null && stepIdx >= plan.steps.length - 1

  const displayedCubeState: CubeState = useMemo(() => {
    if (!currentStep) return plan?.finalState ?? workingCube
    return applyMoves(currentStep.beforeState, currentMoves.slice(0, moveIdx))
  }, [currentStep, currentMoves, moveIdx, plan, workingCube])

  // Speak current move / step introduction cleanly when voiceEnabled is on
  const speakCurrentCue = useCallback(
    (includeStepIntro: boolean, sIdx = stepIdx, mIdx = moveIdx) => {
      if (!voiceEnabled || !plan || plan.alreadySolved) return
      const st = plan.steps[sIdx]
      if (!st) return
      if (mIdx >= st.moves.length) {
        if (sIdx < plan.steps.length - 1) {
          speakCoachLine('Nice job! Tap Next to move to the next step.')
        } else {
          speakCoachLine('Woohoo! You solved the entire Rubik\'s Cube! Awesome job!')
        }
        return
      }
      const mv = st.moves[mIdx]
      const moveSpeech = MOVE_INFO[mv].voiceCue
      const text = includeStepIntro ? `${st.voiceIntro} First move: ${moveSpeech}.` : moveSpeech
      speakCoachLine(text)
    },
    [voiceEnabled, plan, stepIdx, moveIdx],
  )

  const transitionMode = useCallback(
    (nextMode: HelperMode) => {
      clearRepeatTimer()
      if (nextMode !== 'coach') {
        stopSpeaking()
        voiceListenerRef.current?.stop()
        voiceListenerRef.current = null
        setVoiceCmdEnabled(false)
        setVoiceCmdStatus('idle')
      }
      setMode(nextMode)
    },
    [clearRepeatTimer],
  )

  // Clean up TTS, pending timer & mic on unmount
  useEffect(() => {
    return () => {
      clearRepeatTimer()
      stopSpeaking()
      voiceListenerRef.current?.stop()
    }
  }, [clearRepeatTimer])

  const startCoaching = (validState: CubeState) => {
    clearRepeatTimer()
    const solvedPlan = solveBeginnerMethod(validState)
    setWorkingCube(validState)
    setPlan(solvedPlan)
    setStepIdx(0)
    setMoveIdx(0)
    setActiveMove(null)
    setRescueSolved(solvedPlan.alreadySolved)
    setMode('coach')

    if (voiceEnabled) {
      if (solvedPlan.alreadySolved) {
        speakCoachLine('Woohoo! Your cube is already completely solved!')
      } else if (solvedPlan.steps[0]) {
        const first = solvedPlan.steps[0]
        const mv = first.moves[0]
        speakCoachLine(`${solvedPlan.detectedMessage} ${first.voiceIntro} First move: ${MOVE_INFO[mv].voiceCue}.`)
      }
    }
  }

  const handleScanComplete = (stickers: Color[], lowConf: number[]) => {
    setWorkingCube(stickers)
    setLowConfIndices(lowConf)
    setCameFromCamera(true)
    setMode('review')
  }

  const handleTrySampleCube = () => {
    const { state } = createScrambledCube(16)
    setWorkingCube(state)
    setLowConfIndices([])
    setCameFromCamera(false)
    startCoaching(state)
  }

  // Advance 1 move (or move to next step if current step finished)
  const handleNext = useCallback(() => {
    if (!plan || plan.alreadySolved || activeMove !== null) return
    clearRepeatTimer()
    const st = plan.steps[stepIdx]
    if (!st) return

    if (moveIdx < st.moves.length) {
      const mv = st.moves[moveIdx]
      setActiveMove(mv)
      setAnimNonce((n) => n + 1)
      if (voiceEnabled) {
        speakCoachLine(MOVE_INFO[mv].voiceCue)
      }
      return
    }

    // Current coaching step finished -> advance to next step
    if (stepIdx < plan.steps.length - 1) {
      const nextStepIdx = stepIdx + 1
      setStepIdx(nextStepIdx)
      setMoveIdx(0)
      speakCurrentCue(true, nextStepIdx, 0)
    } else if (!rescueSolved) {
      setRescueSolved(true)
      onRescueCompleted()
      if (voiceEnabled) {
        speakCoachLine('Congratulations! You solved the Rubik\'s Cube!')
      }
    }
  }, [plan, activeMove, clearRepeatTimer, stepIdx, moveIdx, voiceEnabled, rescueSolved, onRescueCompleted, speakCurrentCue])

  const handleBack = useCallback(() => {
    if (!plan || plan.alreadySolved || activeMove !== null) return
    clearRepeatTimer()
    setRescueSolved(false)
    if (moveIdx > 0) {
      const prevMove = moveIdx - 1
      setMoveIdx(prevMove)
      speakCurrentCue(false, stepIdx, prevMove)
    } else if (stepIdx > 0) {
      const prevStep = stepIdx - 1
      setStepIdx(prevStep)
      setMoveIdx(0)
      speakCurrentCue(true, prevStep, 0)
    }
  }, [plan, activeMove, clearRepeatTimer, moveIdx, stepIdx, speakCurrentCue])

  const handleRepeat = useCallback(() => {
    if (!plan || plan.alreadySolved || activeMove !== null) return
    clearRepeatTimer()
    const st = plan.steps[stepIdx]
    if (!st) return

    if (moveIdx > 0) {
      // Rewind 1 move and replay it smoothly + speak it again
      const targetIdx = moveIdx - 1
      setMoveIdx(targetIdx)
      const mv = st.moves[targetIdx]
      repeatTimerRef.current = window.setTimeout(() => {
        repeatTimerRef.current = null
        setActiveMove(mv)
        setAnimNonce((n) => n + 1)
      }, 30)
      if (voiceEnabled) {
        speakCoachLine(`Again: ${MOVE_INFO[mv].voiceCue}`)
      }
    } else {
      // Speak current step intro
      speakCurrentCue(true, stepIdx, 0)
    }
  }, [plan, activeMove, clearRepeatTimer, stepIdx, moveIdx, voiceEnabled, speakCurrentCue])

  const handleAnimComplete = useCallback(() => {
    if (!activeMove || !plan) return
    setActiveMove(null)
    const st = plan.steps[stepIdx]
    if (!st) return

    const nextM = moveIdx + 1
    setMoveIdx(nextM)

    // Auto-advance seamlessly to celebration on very last move of very last step!
    if (nextM >= st.moves.length && stepIdx >= plan.steps.length - 1) {
      setRescueSolved(true)
      onRescueCompleted()
      if (voiceEnabled) {
        speakCoachLine('Woohoo! You solved the entire Rubik\'s Cube! Awesome job!')
      }
    }
  }, [activeMove, plan, stepIdx, moveIdx, onRescueCompleted, voiceEnabled])

  // Keep latest callbacks accessible to SpeechRecognition without restarting mic
  const callbacksRef = useRef({ handleNext, handleBack, handleRepeat })
  useEffect(() => {
    callbacksRef.current = { handleNext, handleBack, handleRepeat }
  }, [handleNext, handleBack, handleRepeat])

  const toggleVoiceCommands = () => {
    if (voiceCmdEnabled) {
      voiceListenerRef.current?.stop()
      voiceListenerRef.current = null
      setVoiceCmdEnabled(false)
      setVoiceCmdStatus('idle')
      setVoiceCmdNote('')
      return
    }
    setVoiceCmdNote('')
    const ctrl = startVoiceCommandListener(
      (cmd) => {
        if (cmd === 'next') callbacksRef.current.handleNext()
        else if (cmd === 'repeat') callbacksRef.current.handleRepeat()
        else if (cmd === 'back') callbacksRef.current.handleBack()
      },
      (status, reason) => {
        if (status === 'listening') {
          setVoiceCmdEnabled(true)
          setVoiceCmdStatus('listening')
        } else if (status === 'unavailable') {
          setVoiceCmdEnabled(false)
          setVoiceCmdStatus('unavailable')
          setVoiceCmdNote(reason ?? 'Voice commands are not supported on this browser.')
        } else {
          setVoiceCmdEnabled(false)
          setVoiceCmdStatus('idle')
        }
      },
    )
    voiceListenerRef.current = ctrl
  }

  // ---------- Mode Views ----------

  if (mode === 'scan') {
    return (
      <CameraScanner
        onComplete={handleScanComplete}
        onSwitchToManual={() => {
          setCameFromCamera(false)
          setLowConfIndices([])
          transitionMode('review')
        }}
        onBack={() => transitionMode('choose')}
      />
    )
  }

  if (mode === 'review') {
    return (
      <ManualPainter
        initialState={workingCube}
        lowConfidenceIndices={lowConfIndices}
        fromCamera={cameFromCamera}
        onConfirmSolve={startCoaching}
        onOpenCamera={() => {
          unlockCaptureAudio()
          transitionMode('scan')
        }}
        onBack={() => transitionMode('choose')}
      />
    )
  }

  if (mode === 'choose') {
    return (
      <div className="helper-choose-layout">
        <div className="helper-hero card-surface">
          <span className="step-counter-pill">100% Offline · Zero Hallucinations · 8-Step EasiestSolve</span>
          <h1>I&apos;m Stuck! Live Cube Helper</h1>
          <p>
            Show Cube Buddy your real Rubik&apos;s Cube! We&apos;ll figure out which of the 8
            EasiestSolve steps you&apos;re already on and coach you move-by-move with voice
            instructions until it&apos;s solved!
          </p>

          <div className="helper-entry-grid">
            <button
              type="button"
              id="btn-open-camera-scanner"
              className="action-tile action-tile-orange"
              onClick={() => {
                unlockCaptureAudio()
                transitionMode('scan')
              }}
            >
              <div className="action-tile-icon">
                <Camera size={32} />
              </div>
              <div className="action-tile-body">
                <span className="action-tile-title">Scan with iPad Camera</span>
                <span className="action-tile-desc">
                  Hands-free 1-second Auto-Snap, lighting-smart colors &amp; 1-tap fixes
                </span>
              </div>
            </button>

            <button
              type="button"
              id="btn-open-manual-painter"
              className="action-tile action-tile-blue"
              onClick={() => {
                setWorkingCube(createSolvedCube())
                setLowConfIndices([])
                setCameFromCamera(false)
                transitionMode('review')
              }}
            >
              <div className="action-tile-icon">
                <Paintbrush size={32} />
              </div>
              <div className="action-tile-body">
                <span className="action-tile-title">Paint My Cube</span>
                <span className="action-tile-desc">
                  Tap colors directly onto the unfolded cube net — fast and works in any lighting!
                </span>
              </div>
            </button>

            <button
              type="button"
              id="btn-try-demo-rescue"
              className="action-tile action-tile-green"
              onClick={handleTrySampleCube}
            >
              <div className="action-tile-icon">
                <Shuffle size={32} />
              </div>
              <div className="action-tile-body">
                <span className="action-tile-title">Try a Sample Stuck Cube</span>
                <span className="action-tile-desc">
                  Jump straight into the 3D Voice Coach with a test scramble to see how it works!
                </span>
              </div>
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ---------- Mode: Live Rescue Coach ----------

  const activeStepMove = currentStep && !isAtStepEnd ? currentStep.moves[moveIdx] : null
  const activeMoveInfo = activeStepMove ? MOVE_INFO[activeStepMove] : null
  const totalSteps = plan?.steps.length ?? 0
  const overallPercent =
    totalSteps === 0
      ? 100
      : rescueSolved
        ? 100
        : Math.round(((stepIdx + (currentMoves.length > 0 ? moveIdx / currentMoves.length : 0)) / totalSteps) * 100)

  return (
    <div className="helper-coach-wrapper">
      {/* Top Status & Voice Controls Bar */}
      <div className="scanner-topbar">
        <button
          type="button"
          className="btn btn-secondary btn-icon-label"
          onClick={() => transitionMode('review')}
        >
          <ArrowLeft size={18} />
          <span>Edit Cube</span>
        </button>

        <div className="voice-controls-cluster">
          {isSpeechSynthesisSupported() && (
            <button
              type="button"
              className={`btn ${voiceEnabled ? 'btn-sky' : 'btn-secondary'} btn-icon-label`}
              onClick={() => {
                const next = !voiceEnabled
                if (!next) stopSpeaking()
                onVoiceEnabledChange(next)
              }}
              aria-pressed={voiceEnabled}
            >
              {voiceEnabled ? <Volume2 size={19} /> : <VolumeX size={19} />}
              <span>{voiceEnabled ? 'Voice Coach ON' : 'Voice Coach OFF'}</span>
            </button>
          )}

          <button
            type="button"
            className={`btn ${voiceCmdEnabled ? 'btn-green' : 'btn-secondary'} btn-icon-label`}
            onClick={toggleVoiceCommands}
            aria-pressed={voiceCmdEnabled}
            title={
              isVoiceCommandsSupported()
                ? 'Say "Next", "Repeat", or "Back" hands-free'
                : 'Check voice command availability'
            }
          >
            {voiceCmdEnabled ? <Mic size={19} /> : <MicOff size={19} />}
            <span>
              {voiceCmdEnabled ? 'Listening ("Next / Repeat / Back")' : 'Voice Commands'}
            </span>
          </button>
        </div>
      </div>

      {voiceCmdNote && (
        <div className="voice-fallback-banner" role="status">
          <span>{voiceCmdNote}</span>
        </div>
      )}

      <div className="split-pane">
        {/* Left/Top: Animated 3D Rescue Cube + Hands-Free Buttons */}
        <section className="pane-cube card-surface">
          <div className="pane-cube-header">
            <span className="hold-cue-pill">
              <Sparkles size={16} />
              <span>
                {rescueSolved
                  ? 'Cube Solved!'
                  : currentStep
                    ? `Step ${stepIdx + 1} of ${totalSteps} · ${currentStep.stageName}`
                    : 'Ready'}
              </span>
            </span>
            <span className="alg-tag">{overallPercent}% Done</span>
          </div>

          <div className="progress-track" aria-label={`Rescue progress ${overallPercent}%`}>
            <div className="progress-fill" style={{ width: `${overallPercent}%` }} />
          </div>

          <div className="cube-viewport">
            <RubiksCube3D
              state={displayedCubeState}
              activeMove={activeMove}
              animationNonce={animNonce}
              previewMove={!activeMove && !rescueSolved ? activeStepMove : null}
              speed={speed}
              highlightCubies={!rescueSolved ? currentStep?.highlightCubies : undefined}
              onAnimationComplete={handleAnimComplete}
              ariaLabel="Live Rescue Coach 3D Rubik's Cube"
            />
          </div>

          {/* Huge Hands-Free Next / Repeat / Back Controls */}
          {!rescueSolved && currentStep && (
            <div className="handsfree-controls">
              <div className={`move-cue-banner ${isAtStepEnd ? 'move-cue-done' : ''}`} aria-live="polite">
                {isAtStepEnd ? (
                  <div className="move-cue-main">
                    <span className="move-cue-eyebrow">Step {stepIdx + 1} finished!</span>
                    <strong className="move-cue-title">Tap Next for Step {stepIdx + 2}!</strong>
                  </div>
                ) : activeMoveInfo ? (
                  <>
                    <div className="move-cue-main">
                      <span className="move-cue-eyebrow">
                        Move {moveIdx + 1} of {currentMoves.length}
                        {activeMoveInfo.isWholeCube ? ' · Whole Cube Turn' : ''}
                      </span>
                      <strong className="move-cue-title">{activeMoveInfo.kidCue}</strong>
                    </div>
                    {showNotation && activeStepMove && (
                      <span className="notation-chip">{activeStepMove}</span>
                    )}
                  </>
                ) : null}
              </div>

              <div className="handsfree-buttons-row">
                <button
                  type="button"
                  className="btn btn-secondary btn-handsfree btn-icon-label"
                  onClick={handleBack}
                  disabled={activeMove !== null || (stepIdx === 0 && moveIdx === 0)}
                >
                  <ChevronLeft size={24} />
                  <span>Back</span>
                </button>

                <button
                  type="button"
                  className="btn btn-sky btn-handsfree btn-icon-label"
                  onClick={handleRepeat}
                  disabled={activeMove !== null || (moveIdx === 0 && !voiceEnabled)}
                >
                  <RotateCcw size={22} />
                  <span>Repeat</span>
                </button>

                <button
                  type="button"
                  id="btn-coach-next"
                  className="btn btn-green btn-handsfree btn-handsfree-next btn-icon-label"
                  onClick={handleNext}
                  disabled={activeMove !== null}
                >
                  <span>
                    {isAtStepEnd
                      ? isFinalStep
                        ? 'Finish!'
                        : 'Next Step'
                      : 'Next Move'}
                  </span>
                  <ChevronRight size={24} />
                </button>
              </div>

              <div className="speed-row">
                <div className="segmented-control" role="group" aria-label="Turn speed">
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
            </div>
          )}
        </section>

        {/* Right/Bottom: Detected Stage Explanation + Coaching Instructions */}
        <section className="pane-coach card-surface">
          {rescueSolved ? (
            <div className="victory-panel">
              <div className="victory-trophy-ring">
                <Trophy size={56} color="#CA8A04" />
              </div>
              <h1>YOU SOLVED THE CUBE!! 🎉</h1>
              <p>
                Amazing teamwork! You followed the 8-Step EasiestSolve Method and solved every
                single sticker!
              </p>
              <div className="stage-footer-actions">
                <button
                  type="button"
                  className="btn btn-orange btn-icon-label"
                  onClick={() => transitionMode('scan')}
                >
                  <Camera size={20} />
                  <span>Scan Another Cube</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sky btn-icon-label"
                  onClick={() => transitionMode('choose')}
                >
                  <span>Back to Live Helper</span>
                </button>
              </div>
            </div>
          ) : plan && currentStep ? (
            <div className="coach-scroll-body">
              {/* Detected Stage Banner */}
              <div className="detected-stage-banner">
                <strong>Where You Started: {plan.detectedStageName}</strong>
                <span>{plan.detectedMessage}</span>
              </div>

              <div className="practice-step-meta">
                <span className="step-counter-pill">
                  {currentStep.stage === 0 ? 'Setup' : `Stage ${currentStep.stage}: ${currentStep.stageName}`}
                </span>
                {currentStep.algorithmName && (
                  <span className="alg-tag">{currentStep.algorithmName}</span>
                )}
              </div>

              <h1 className="lesson-heading">{currentStep.title}</h1>
              <p className="lesson-summary">{currentStep.explanation}</p>

              <div className="kid-tip-box">
                <Lightbulb size={20} className="icon-amber" />
                <span>{currentStep.kidTip}</span>
              </div>

              {/* Move chips for this coaching step */}
              <div className="active-case-detail">
                <h3>Moves in this step ({currentMoves.length}):</h3>
                <div className="move-chips-row">
                  {currentMoves.map((m, idx) => {
                    const info = MOVE_INFO[m]
                    const status = idx < moveIdx ? 'done' : idx === moveIdx ? 'active' : 'upcoming'
                    return (
                      <span key={`${m}-${idx}`} className={`move-chip move-chip-${status}`}>
                        <span className="move-chip-num">{idx + 1}</span>
                        <span>{showNotation ? `${info.shortCue} (${m})` : info.shortCue}</span>
                      </span>
                    )
                  })}
                </div>
              </div>

              {voiceCmdStatus === 'listening' && (
                <div className="listening-pill">
                  <Mic size={16} />
                  <span>Hands-free active — say &ldquo;Next&rdquo;, &ldquo;Repeat&rdquo;, or &ldquo;Back&rdquo;</span>
                </div>
              )}
            </div>
          ) : null}
        </section>
      </div>
    </div>
  )
}
