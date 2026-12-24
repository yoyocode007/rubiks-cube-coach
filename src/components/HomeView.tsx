import React, { useCallback, useState } from 'react'
import {
  BookOpen,
  Camera,
  ExternalLink,
  FileText,
  Flame,
  Shuffle,
  Sparkles,
  Star,
  Trophy,
  PlayCircle,
  Zap,
} from 'lucide-react'
import { applyMove, createSolvedCube, generateScrambleMoves } from '../cube/cubeModel'
import type { BeginnerStageId, CubeState, Move } from '../cube/types'
import {
  CURRICULUM_STAGES,
  EASIEST_SOLVE_FULL_VIDEO_URL,
  EASIEST_SOLVE_SITE_URL,
  GUIDE_PDF_URL,
} from '../data/curriculum'
import { countTotalStars, type PlaybackSpeed, type UserProgress } from '../utils/storage'
import { RubiksCube3D } from './RubiksCube3D'

export type AppScreen = 'home' | 'tutorial' | 'drill' | 'helper'

interface HomeViewProps {
  progress: UserProgress
  speed: PlaybackSpeed
  onNavigate: (screen: AppScreen, stageId?: BeginnerStageId) => void
}

export const HomeView: React.FC<HomeViewProps> = ({ progress, speed, onNavigate }) => {
  const [demoState, setDemoState] = useState<CubeState>(() => createSolvedCube())
  const [queue, setQueue] = useState<Move[]>([])
  const [activeMove, setActiveMove] = useState<Move | null>(null)
  const [nonce, setNonce] = useState(0)

  const totalStars = countTotalStars(progress)
  const nextStage: BeginnerStageId = (() => {
    for (const s of CURRICULUM_STAGES) {
      if (!progress.completedStages.includes(s.id)) return s.id
    }
    return 1
  })()

  const handleAnimComplete = useCallback(() => {
    if (!activeMove) return
    setDemoState((prev) => applyMove(prev, activeMove))
    if (queue.length > 0) {
      const [next, ...rest] = queue
      setQueue(rest)
      setActiveMove(next)
      setNonce((n) => n + 1)
    } else {
      setActiveMove(null)
    }
  }, [activeMove, queue])

  const triggerFunScramble = () => {
    if (queue.length > 0 || activeMove !== null) return
    const [first, ...rest] = generateScrambleMoves(6)
    setQueue(rest)
    setActiveMove(first)
    setNonce((n) => n + 1)
  }

  const resetDemoCube = () => {
    setQueue([])
    setActiveMove(null)
    setDemoState(createSolvedCube())
  }

  return (
    <div className="home-layout">
      {/* Left/Top Showcase: Interactive 3D Toy Cube */}
      <section className="home-cube-card card-surface">
        <div className="home-cube-wrap">
          <RubiksCube3D
            state={demoState}
            activeMove={activeMove}
            animationNonce={nonce}
            speed={speed}
            onAnimationComplete={handleAnimComplete}
            ariaLabel="Interactive 3D Rubik's Cube showcase"
          />
        </div>
        <div className="home-cube-actions">
          <button
            type="button"
            className="btn btn-sky btn-icon-label"
            onClick={triggerFunScramble}
            disabled={activeMove !== null || queue.length > 0}
          >
            <Shuffle size={19} />
            <span>Mix It Up!</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-icon-label"
            onClick={resetDemoCube}
          >
            <Sparkles size={19} />
            <span>Reset Solved</span>
          </button>
        </div>
      </section>

      {/* Right/Bottom Launchpad */}
      <section className="home-launchpad">
        <div className="home-hero">
          <h1>Let&apos;s Solve the Cube!</h1>
          <p className="home-subtitle">
            Park the White Cars, find the Lost Dogs, feed the Yellow Fish — master all 8 fun{' '}
            <strong>EasiestSolve</strong> steps or scan your real cube anytime you get stuck!
          </p>
        </div>

        {/* Big Action Cards */}
        <div className="home-cards-grid">
          <button
            type="button"
            id="btn-start-tutorial"
            className="action-tile action-tile-blue"
            onClick={() => onNavigate('tutorial', nextStage)}
          >
            <div className="action-tile-icon">
              <BookOpen size={30} />
            </div>
            <div className="action-tile-body">
              <span className="action-tile-title">
                {progress.completedStages.length > 0
                  ? `Continue Step ${nextStage}: ${CURRICULUM_STAGES[nextStage - 1].shortTitle}`
                  : 'Start 8-Step Tutorial'}
              </span>
              <span className="action-tile-desc">
                Animated 3D lessons, case cards, YouTube links, printable PDF guide &amp; practice
              </span>
            </div>
          </button>

          <button
            type="button"
            id="btn-start-stuck"
            className="action-tile action-tile-orange"
            onClick={() => onNavigate('helper')}
          >
            <div className="action-tile-icon">
              <Camera size={30} />
            </div>
            <div className="action-tile-body">
              <span className="action-tile-title">I&apos;m Stuck! Live Helper</span>
              <span className="action-tile-desc">
                Scan with your iPad camera or paint your cube for voice-guided EasiestSolve rescue!
              </span>
            </div>
          </button>

          <button
            type="button"
            id="btn-start-drill"
            className="action-tile action-tile-green"
            onClick={() => onNavigate('drill')}
          >
            <div className="action-tile-icon">
              <Zap size={30} />
            </div>
            <div className="action-tile-body">
              <span className="action-tile-title">Pattern &amp; Chant Drill</span>
              <span className="action-tile-desc">
                Practice Lost Dog, FUR-URF, Yellow Fish, Mario&apos;s Pipe &amp; Oliver&apos;s Final Battle with magic loops!
              </span>
            </div>
          </button>
        </div>

        {/* 8-Step EasiestSolve Star Roadmap */}
        <div className="roadmap-card card-surface">
          <div className="roadmap-header">
            <div className="roadmap-title-row">
              <Trophy size={20} className="icon-gold" />
              <h2>Your 8-Step EasiestSolve Journey</h2>
            </div>
            <div className="stars-badge">
              <Star size={17} fill="#FACC15" color="#CA8A04" />
              <span>{totalStars} Stars Earned</span>
            </div>
          </div>
          <div className="roadmap-steps">
            {CURRICULUM_STAGES.map((st) => {
              const learned = progress.completedStages.includes(st.id)
              const practiced = progress.practicedStages.includes(st.id)
              return (
                <button
                  key={st.id}
                  type="button"
                  className={`roadmap-pill ${learned ? 'roadmap-pill-done' : ''}`}
                  onClick={() => onNavigate('tutorial', st.id)}
                >
                  <span className="roadmap-pill-num">Step {st.id}</span>
                  <span className="roadmap-pill-name">{st.shortTitle}</span>
                  <span className="roadmap-pill-stars" aria-label={`${Number(learned) + Number(practiced)} stars`}>
                    <Star
                      size={14}
                      fill={learned ? '#FACC15' : 'none'}
                      color={learned ? '#CA8A04' : '#94A3B8'}
                    />
                    <Star
                      size={14}
                      fill={practiced ? '#FACC15' : 'none'}
                      color={practiced ? '#CA8A04' : '#94A3B8'}
                    />
                  </span>
                </button>
              )
            })}
          </div>
          <div className="roadmap-footer-row">
            {(progress.sixLoopBadges > 0 || progress.rescuesCompleted > 0) && (
              <div className="bonus-badge-strip">
                <Flame size={16} color="#EA580C" />
                <span>
                  {[
                    progress.sixLoopBadges > 0 ? `Chant Master ×${progress.sixLoopBadges}` : null,
                    progress.rescuesCompleted > 0 ? `Cube Rescues: ${progress.rescuesCompleted}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </div>
            )}
            <div className="credit-links-row">
              <a
                href={GUIDE_PDF_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="credit-link-pill credit-link-pdf"
                id="link-full-guide-pdf"
              >
                <FileText size={15} />
                <span>Printable 8-Step Guide (PDF)</span>
                <ExternalLink size={12} />
              </a>
              <a
                href={EASIEST_SOLVE_FULL_VIDEO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="credit-link-pill"
              >
                <PlayCircle size={15} />
                <span>Full 8-Step Video</span>
                <ExternalLink size={12} />
              </a>
              <a
                href={EASIEST_SOLVE_SITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="credit-link-pill credit-link-muted"
              >
                <span>Method by EasiestSolve.com</span>
                <ExternalLink size={12} />
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
