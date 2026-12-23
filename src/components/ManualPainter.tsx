import React, { useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  RotateCcw,
  Shuffle,
  Sparkles,
} from 'lucide-react'
import { detectBeginnerStage } from '../cube/beginnerSolver'
import { createScrambledCube, createSolvedCube, setSticker } from '../cube/cubeModel'
import {
  ALL_COLORS,
  COLOR_INFO,
  FACE_CENTER_INDEX,
  FACE_OFFSET,
  type Color,
  type CubeState,
  type Face,
} from '../cube/types'
import { validateCubeState } from '../cube/validator'
import { RubiksCube3D } from './RubiksCube3D'

interface ManualPainterProps {
  initialState: CubeState
  lowConfidenceIndices?: number[]
  fromCamera?: boolean
  onConfirmSolve: (validState: CubeState) => void
  onOpenCamera: () => void
  onBack: () => void
}

const FACE_TITLES: Record<Face, string> = {
  U: 'TOP (Yellow)',
  L: 'LEFT (Red)',
  F: 'FRONT (Green)',
  R: 'RIGHT (Orange)',
  B: 'BACK (Blue)',
  D: 'BOTTOM (White)',
}

const CENTER_SET = new Set<number>(Object.values(FACE_CENTER_INDEX))

export const ManualPainter: React.FC<ManualPainterProps> = ({
  initialState,
  lowConfidenceIndices = [],
  fromCamera = false,
  onConfirmSolve,
  onOpenCamera,
  onBack,
}) => {
  const [stickers, setStickers] = useState<CubeState>(initialState)
  const [selectedColor, setSelectedColor] = useState<Color>('W')
  const [flaggedIndices, setFlaggedIndices] = useState<Set<number>>(
    () => new Set(lowConfidenceIndices),
  )

  const validation = useMemo(() => validateCubeState(stickers), [stickers])
  const stagePreview = useMemo(
    () => (validation.valid ? detectBeginnerStage(stickers) : null),
    [validation.valid, stickers],
  )

  const handlePaintSticker = (index: number) => {
    // Keep the 6 center stickers locked so orientation stays crystal clear
    if (CENTER_SET.has(index)) return
    setStickers((prev) => setSticker(prev, index, selectedColor))
    if (flaggedIndices.has(index)) {
      const next = new Set(flaggedIndices)
      next.delete(index)
      setFlaggedIndices(next)
    }
  }

  const handleLoadSampleScramble = () => {
    const { state } = createScrambledCube(18)
    setStickers(state)
    setFlaggedIndices(new Set())
  }

  const handleResetSolved = () => {
    setStickers(createSolvedCube())
    setFlaggedIndices(new Set())
  }

  const renderFaceGrid = (face: Face) => {
    const base = FACE_OFFSET[face]
    return (
      <div className="net-face" key={face} aria-label={FACE_TITLES[face]}>
        <span className="net-face-label">{FACE_TITLES[face]}</span>
        <div className="net-face-grid">
          {Array.from({ length: 9 }).map((_, i) => {
            const idx = base + i
            const col = stickers[idx]
            const cInfo = COLOR_INFO[col]
            const isCenter = i === 4
            const isFlagged = flaggedIndices.has(idx)
            return (
              <button
                key={idx}
                type="button"
                className={`net-cell ${isCenter ? 'net-cell-center' : ''} ${isFlagged ? 'net-cell-flagged' : ''}`}
                style={{
                  backgroundColor: cInfo.hex,
                  borderColor: cInfo.darkHex,
                  color: cInfo.textColor,
                }}
                onClick={() => handlePaintSticker(idx)}
                disabled={isCenter}
                title={
                  isCenter
                    ? `${cInfo.name} center (locked)`
                    : `Tap to paint ${COLOR_INFO[selectedColor].name}`
                }
                aria-label={`${FACE_TITLES[face]} square ${i + 1}: ${cInfo.name}`}
              >
                {isCenter ? '●' : isFlagged ? '?' : ''}
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div className="painter-layout">
      <div className="scanner-topbar">
        <button type="button" className="btn btn-secondary btn-icon-label" onClick={onBack}>
          <ArrowLeft size={19} />
          <span>Back</span>
        </button>

        <div className="painter-quick-actions">
          <button type="button" className="btn btn-secondary btn-icon-label" onClick={onOpenCamera}>
            <Camera size={18} />
            <span>{fromCamera ? 'Re-Scan Camera' : 'Use Camera'}</span>
          </button>
          <button type="button" className="btn btn-secondary btn-icon-label" onClick={handleLoadSampleScramble}>
            <Shuffle size={18} />
            <span>Sample Scramble</span>
          </button>
          <button type="button" className="btn btn-secondary btn-icon-label" onClick={handleResetSolved}>
            <RotateCcw size={18} />
            <span>Reset</span>
          </button>
        </div>
      </div>

      <div className="split-pane painter-split">
        {/* Left: Color Swatch Palette + Unfolded 6-Face Net */}
        <section className="pane-painter-net card-surface">
          <div className="painter-header">
            <h1 className="lesson-heading">
              {fromCamera ? 'Check Your Scan (Tap Any Sticker to Fix)' : 'Paint Your Cube Colors'}
            </h1>
            <p className="lesson-goal-title">
              Pick a color below, then tap any square to paint it! (Centers stay locked so Yellow is on Top and Green is in Front.)
            </p>
          </div>

          {/* 6 Color Swatches with Live 9/9 Counts */}
          <div className="swatch-palette" role="radiogroup" aria-label="Sticker paint colors">
            {ALL_COLORS.map((c) => {
              const info = COLOR_INFO[c]
              const count = validation.colorCounts[c]
              const selected = selectedColor === c
              const countOk = count === 9
              return (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`swatch-btn ${selected ? 'swatch-btn-selected' : ''}`}
                  onClick={() => setSelectedColor(c)}
                >
                  <span
                    className="swatch-chip"
                    style={{ backgroundColor: info.hex, borderColor: info.darkHex }}
                  />
                  <span className="swatch-name">{info.name}</span>
                  <span className={`swatch-count ${countOk ? 'swatch-count-ok' : 'swatch-count-warn'}`}>
                    {count}/9
                  </span>
                </button>
              )
            })}
          </div>

          {flaggedIndices.size > 0 && (
            <div className="low-conf-hint">
              <span>
                Squares marked with <strong>?</strong> had tricky lighting — double-check them and tap to fix if needed!
              </span>
            </div>
          )}

          {/* Unfolded Cross Net: Row 1 = U, Row 2 = L F R B, Row 3 = D */}
          <div className="cube-net-grid">
            <div className="net-spacer" />
            {renderFaceGrid('U')}
            <div className="net-spacer" />
            <div className="net-spacer" />

            {renderFaceGrid('L')}
            {renderFaceGrid('F')}
            {renderFaceGrid('R')}
            {renderFaceGrid('B')}

            <div className="net-spacer" />
            {renderFaceGrid('D')}
            <div className="net-spacer" />
            <div className="net-spacer" />
          </div>
        </section>

        {/* Right: Synced 3D Verification Preview + Validity Checker + Start Rescue */}
        <section className="pane-painter-side card-surface">
          <div className="painter-preview-3d">
            <RubiksCube3D
              state={stickers}
              compact
              ariaLabel="Live 3D preview of your painted cube"
            />
          </div>

          {validation.valid && stagePreview ? (
            <div className="validity-card validity-ok" role="status">
              <div className="validity-title-row">
                <CheckCircle2 size={24} color="#16A34A" />
                <strong>Cube Looks 100% Ready!</strong>
              </div>
              <p>{stagePreview.message}</p>
              <button
                type="button"
                id="btn-start-rescue-plan"
                className="btn btn-green btn-capture-big btn-icon-label"
                onClick={() => onConfirmSolve(stickers)}
              >
                <Sparkles size={22} />
                <span>
                  {stagePreview.stage === 8
                    ? 'Already Solved! View Celebration'
                    : 'Guide Me Step-by-Step! →'}
                </span>
              </button>
            </div>
          ) : (
            <div className="validity-card validity-error" role="alert">
              <div className="validity-title-row">
                <AlertCircle size={24} color="#DC2626" />
                <strong>{validation.issues[0]?.title ?? 'Check Your Stickers'}</strong>
              </div>
              <p>{validation.issues[0]?.kidMessage}</p>
              <div className="validity-hint">{validation.issues[0]?.hint}</div>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
