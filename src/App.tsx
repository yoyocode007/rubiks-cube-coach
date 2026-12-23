import React, { useCallback, useEffect, useState } from 'react'
import { BookOpen, Camera, Star, Zap } from 'lucide-react'
import type { BeginnerStageId } from './cube/types'
import {
  countTotalStars,
  loadProgress,
  saveProgress,
  type PlaybackSpeed,
  type UserProgress,
} from './utils/storage'
import { HomeView, type AppScreen } from './components/HomeView'
import { LiveHelperView } from './components/LiveHelperView'
import { TriggerDrillView } from './components/TriggerDrillView'
import { TutorialView } from './components/TutorialView'

export const App: React.FC = () => {
  const [screen, setScreen] = useState<AppScreen>('home')
  const [activeStage, setActiveStage] = useState<BeginnerStageId>(1)
  const [progress, setProgress] = useState<UserProgress>(() => loadProgress())

  useEffect(() => {
    saveProgress(progress)
  }, [progress])

  const handleNavigate = useCallback((nextScreen: AppScreen, stageId?: BeginnerStageId) => {
    if (stageId) setActiveStage(stageId)
    setScreen(nextScreen)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const handleSpeedChange = useCallback((speed: PlaybackSpeed) => {
    setProgress((p) => ({ ...p, speed }))
  }, [])

  const handleToggleNotation = useCallback(() => {
    setProgress((p) => ({ ...p, showNotation: !p.showNotation }))
  }, [])

  const handleVoiceEnabledChange = useCallback((voiceEnabled: boolean) => {
    setProgress((p) => ({ ...p, voiceEnabled }))
  }, [])

  const handleMarkStageLearned = useCallback((id: BeginnerStageId) => {
    setProgress((p) => {
      if (p.completedStages.includes(id)) return p
      return { ...p, completedStages: [...p.completedStages, id].sort((a, b) => a - b) }
    })
  }, [])

  const handleMarkStagePracticed = useCallback((id: BeginnerStageId) => {
    setProgress((p) => {
      if (p.practicedStages.includes(id)) return p
      return { ...p, practicedStages: [...p.practicedStages, id].sort((a, b) => a - b) }
    })
  }, [])

  const handleRecordTriggerRep = useCallback((hand: 'right' | 'left', completedSixLoop: boolean) => {
    setProgress((p) => ({
      ...p,
      triggerRightReps: hand === 'right' ? p.triggerRightReps + 1 : p.triggerRightReps,
      triggerLeftReps: hand === 'left' ? p.triggerLeftReps + 1 : p.triggerLeftReps,
      sixLoopBadges: completedSixLoop ? p.sixLoopBadges + 1 : p.sixLoopBadges,
    }))
  }, [])

  const handleRescueCompleted = useCallback(() => {
    setProgress((p) => ({
      ...p,
      rescuesCompleted: p.rescuesCompleted + 1,
    }))
  }, [])

  const totalStars = countTotalStars(progress)

  return (
    <div className="app-shell">
      <header className="top-nav">
        <div className="top-nav-inner">
          {/* Brand Home Button */}
          <button
            type="button"
            id="nav-home"
            className="brand-btn"
            onClick={() => handleNavigate('home')}
            aria-label="Cube Buddy Home"
          >
            <img
              src="./icons/icon-192.png"
              alt=""
              width={38}
              height={38}
              className="brand-icon"
            />
            <span className="brand-text">
              <strong>Cube Buddy</strong>
              <small>3×3 Coach</small>
            </span>
          </button>

          {/* Main 3 Navigation Tabs (>= 48px touch height) */}
          <nav className="main-tabs" aria-label="Main sections">
            <button
              type="button"
              id="nav-tutorial"
              className={`nav-tab ${screen === 'tutorial' ? 'nav-tab-active nav-tab-blue' : ''}`}
              onClick={() => handleNavigate('tutorial')}
              aria-current={screen === 'tutorial' ? 'page' : undefined}
            >
              <BookOpen size={19} />
              <span>7-Step Coach</span>
            </button>

            <button
              type="button"
              id="nav-drill"
              className={`nav-tab ${screen === 'drill' ? 'nav-tab-active nav-tab-green' : ''}`}
              onClick={() => handleNavigate('drill')}
              aria-current={screen === 'drill' ? 'page' : undefined}
            >
              <Zap size={19} />
              <span>Trigger Drill</span>
            </button>

            <button
              type="button"
              id="nav-helper"
              className={`nav-tab ${screen === 'helper' ? 'nav-tab-active nav-tab-orange' : ''}`}
              onClick={() => handleNavigate('helper')}
              aria-current={screen === 'helper' ? 'page' : undefined}
            >
              <Camera size={19} />
              <span>I&apos;m Stuck!</span>
            </button>
          </nav>

          {/* Right Utilities: Notation Toggle & Earned Stars */}
          <div className="nav-right-tools">
            <button
              type="button"
              id="btn-toggle-notation"
              className={`notation-toggle ${progress.showNotation ? 'notation-toggle-on' : ''}`}
              onClick={handleToggleNotation}
              aria-pressed={progress.showNotation}
              title="Show or hide standard Rubik's cube notation like R U R' U'"
            >
              <span className="notation-code">R U R&apos;</span>
              <span className="notation-state">{progress.showNotation ? 'ON' : 'OFF'}</span>
            </button>

            <div className="header-star-pill" aria-label={`${totalStars} stars earned`}>
              <Star size={18} fill="#FACC15" color="#CA8A04" />
              <span>{totalStars}</span>
            </div>
          </div>
        </div>
      </header>

      <main className="app-main">
        {screen === 'home' && (
          <HomeView
            progress={progress}
            speed={progress.speed}
            onNavigate={handleNavigate}
          />
        )}

        {screen === 'tutorial' && (
          <TutorialView
            key={activeStage}
            stageId={activeStage}
            progress={progress}
            speed={progress.speed}
            showNotation={progress.showNotation}
            onSelectStage={setActiveStage}
            onSpeedChange={handleSpeedChange}
            onMarkStageLearned={handleMarkStageLearned}
            onMarkStagePracticed={handleMarkStagePracticed}
          />
        )}

        {screen === 'drill' && (
          <TriggerDrillView
            progress={progress}
            speed={progress.speed}
            showNotation={progress.showNotation}
            onSpeedChange={handleSpeedChange}
            onRecordTriggerRep={handleRecordTriggerRep}
          />
        )}

        {screen === 'helper' && (
          <LiveHelperView
            speed={progress.speed}
            showNotation={progress.showNotation}
            voiceEnabled={progress.voiceEnabled}
            onSpeedChange={handleSpeedChange}
            onVoiceEnabledChange={handleVoiceEnabledChange}
            onRescueCompleted={handleRescueCompleted}
          />
        )}
      </main>
    </div>
  )
}

export default App
