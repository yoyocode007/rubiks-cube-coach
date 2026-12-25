/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  areTopCornersHeadlights,
  countDaisyPetals,
  countSolvedWhiteCrossEdges,
  detectBeginnerStage,
  isMiddleLayerSolved,
  isWhiteCrossSolved,
  isWhiteLayerSolved,
  isYellowCrossSolved,
  isYellowTopSolved,
} from '../../cube/beginnerSolver'
import { applyMoves, FACELET_GEOMETRY, isSolved, parseMoveSequence } from '../../cube/cubeModel'
import { getVisibleFaceletsForStage } from '../../cube/stageMask'
import { FACE_CENTER_INDEX } from '../../cube/types'
import { validateCubeState } from '../../cube/validator'
import { CURRICULUM_STAGES, getStageGuidePdfUrl, getStageVideoUrl, GUIDE_PDF_URL } from '../curriculum'

describe('8-Step EasiestSolve Curriculum stage accuracy, video links & progression', () => {
  it('contains all 8 stages with valid official YouTube video links and mathematically legal case states', () => {
    expect(CURRICULUM_STAGES).toHaveLength(8)
    for (let i = 0; i < 8; i++) {
      const stage = CURRICULUM_STAGES[i]
      expect(stage.id).toBe(i + 1)
      expect(stage.videoUrl).toMatch(/^https:\/\/youtu\.be\/[A-Za-z0-9_-]{11}$/)
      expect(getStageVideoUrl(stage.id)).toBe(`./videos/step-${i + 1}.mp4`)
      expect(stage.videoLabel.length).toBeGreaterThan(5)
      expect(stage.cases.length).toBeGreaterThanOrEqual(2)
      for (const c of stage.cases) {
        const v = validateCubeState(c.setupState)
        expect(v.valid, `Case ${c.id} has invalid setupState: ${JSON.stringify(v.issues)}`).toBe(true)
        expect(c.demoMoves.length).toBeGreaterThan(0)
        if (c.moveNotes) {
          expect(c.moveNotes.length, `Case ${c.id} moveNotes length mismatch`).toBe(c.demoMoves.length)
        }
      }
    }
  })

  it('never prematurely solves the entire cube in Steps 1 through 7', () => {
    for (const stage of CURRICULUM_STAGES) {
      if (stage.id === 8) continue
      for (const c of stage.cases) {
        const after = applyMoves(c.setupState, c.demoMoves)
        expect(
          isSolved(after),
          `Stage ${stage.id} case ${c.id} must NOT solve the entire cube prematurely!`,
        ).toBe(false)
      }
    }
  })

  it('Stage 1 (The Daisy): parks all 4 White Cars around the Yellow House without solving the White Plus', () => {
    const stage1 = CURRICULUM_STAGES[0]
    for (const c of stage1.cases) {
      expect(c.setupState[FACE_CENTER_INDEX.U]).toBe('Y')
      expect(countDaisyPetals(c.setupState), `${c.id} should start with < 4 petals`).toBeLessThan(4)
      const after = applyMoves(c.setupState, c.demoMoves)
      expect(countDaisyPetals(after), `${c.id} must finish with 4 White petals`).toBe(4)
      expect(isWhiteCrossSolved(after)).toBe(false)
    }
  })

  it('Stage 2 (The White Plus): EVERY case starts from a real 4-petal Daisy and default builds the full White Plus', () => {
    const stage2 = CURRICULUM_STAGES[1]
    for (const c of stage2.cases) {
      expect(c.setupState[FACE_CENTER_INDEX.U]).toBe('Y')
      expect(countDaisyPetals(c.setupState), `${c.id} must start from a full 4-petal Daisy`).toBe(4)
      expect(countSolvedWhiteCrossEdges(c.setupState), `${c.id} must start with 0 White Plus edges`).toBe(0)
      expect(detectBeginnerStage(c.setupState).stage).toBe(2)
    }

    const fullPlus = stage2.cases[0]
    expect(fullPlus.id).toBe('plus-full-4')
    const afterFull = applyMoves(fullPlus.setupState, fullPlus.demoMoves)
    expect(isWhiteCrossSolved(afterFull)).toBe(true)
    expect(isWhiteLayerSolved(afterFull)).toBe(false)
    expect(isSolved(afterFull)).toBe(false)
    expect(detectBeginnerStage(afterFull).stage).toBe(3)

    for (const singleId of ['plus-one-petal', 'plus-already-matched']) {
      const c = stage2.cases.find((x) => x.id === singleId)!
      const after = applyMoves(c.setupState, c.demoMoves)
      expect(countSolvedWhiteCrossEdges(after)).toBe(1)
      expect(countDaisyPetals(after)).toBe(3)
    }
  })

  it('Stage 3 (Find the Lost Dogs): holds White Plus on TOP (U=W) and solves White Layer only', () => {
    const stage3 = CURRICULUM_STAGES[2]
    for (const c of stage3.cases) {
      expect(c.setupState[FACE_CENTER_INDEX.U], `${c.id} must hold White Plus on TOP!`).toBe('W')
      expect(isWhiteCrossSolved(c.setupState), `${c.id} must start with solved White Plus`).toBe(true)
      expect(isWhiteLayerSolved(c.setupState), `${c.id} must not start solved`).toBe(false)
      const after = applyMoves(c.setupState, c.demoMoves)
      expect(isWhiteLayerSolved(after), `${c.id} must finish the White Layer`).toBe(true)
      expect(isMiddleLayerSolved(after), `${c.id} must NOT already have middle layer solved`).toBe(false)
    }

    // Verify exact Lost Dog orientations & Focus Mode visibility (must NEVER be a gray non-White corner!)
    const isTopCornerSolved = (s: readonly string[], [u, f, side]: [number, number, number], fCtr: number, sCtr: number) =>
      s[u] === 'W' && s[f] === s[fCtr] && s[side] === s[sCtr]

    const dogRight = stage3.cases.find((c) => c.id === 'dog-right')!
    expect(dogRight.setupState[26]).toBe(dogRight.setupState[22]) // tail matches Front farmer
    expect(dogRight.setupState[15]).toBe('W') // White nose points RIGHT
    expect(isTopCornerSolved(dogRight.setupState, [6, 18, 38], 22, 40)).toBe(true) // UFL solved
    expect(isTopCornerSolved(dogRight.setupState, [2, 45, 11], 49, 13)).toBe(true) // UBR solved
    expect(isTopCornerSolved(dogRight.setupState, [0, 47, 36], 49, 40)).toBe(true) // UBL solved

    const dogLeft = stage3.cases.find((c) => c.id === 'dog-left')!
    expect(dogLeft.setupState[24]).toBe(dogLeft.setupState[22]) // tail matches Front farmer
    expect(dogLeft.setupState[44]).toBe('W') // White nose points LEFT
    expect(isTopCornerSolved(dogLeft.setupState, [8, 20, 9], 22, 13)).toBe(true) // UFR solved

    const dogBottom = stage3.cases.find((c) => c.id === 'dog-bottom')!
    expect(dogBottom.setupState[29]).toBe('W') // White facing straight DOWN on bottom at DFR!
    expect(isTopCornerSolved(dogBottom.setupState, [6, 18, 38], 22, 40)).toBe(true) // all 3 other top corners solved!
    expect(isTopCornerSolved(dogBottom.setupState, [2, 45, 11], 49, 13)).toBe(true)
    expect(isTopCornerSolved(dogBottom.setupState, [0, 47, 36], 49, 40)).toBe(true)

    const dogStuck = stage3.cases.find((c) => c.id === 'dog-stuck')!
    // UFR (8, 9, 20) MUST actually hold the twisted White Lost Dog (NOT a gray Yellow corner!)
    expect([dogStuck.setupState[8], dogStuck.setupState[9], dogStuck.setupState[20]]).toContain('W')
    expect(dogStuck.setupState[8]).not.toBe('W') // Twisted sideways, not solved on top!
    const stuckMask = getVisibleFaceletsForStage(dogStuck.setupState, 3)
    expect(stuckMask[8]).toBe(true)
    expect(stuckMask[9]).toBe(true)
    expect(stuckMask[20]).toBe(true)
    expect(isTopCornerSolved(dogStuck.setupState, [6, 18, 38], 22, 40)).toBe(true)
    expect(isTopCornerSolved(dogStuck.setupState, [2, 45, 11], 49, 13)).toBe(true)
    expect(isTopCornerSolved(dogStuck.setupState, [0, 47, 36], 49, 40)).toBe(true)
  })

  it('Stage 4 (ABC\'s): holds Yellow in FRONT & White in BACK, forms big T on top, and solves middle edge cleanly', () => {
    const stage4 = CURRICULUM_STAGES[3]
    const abcLeft = stage4.cases.find((c) => c.id === 'abc-left')!
    const abcRight = stage4.cases.find((c) => c.id === 'abc-right')!
    const abcStuck = stage4.cases.find((c) => c.id === 'abc-stuck')!

    for (const c of [abcLeft, abcRight, abcStuck]) {
      expect(c.setupState[FACE_CENTER_INDEX.F], `${c.id} must hold Yellow in FRONT!`).toBe('Y')
      expect(c.setupState[FACE_CENTER_INDEX.B], `${c.id} must hold solved White in BACK!`).toBe('W')
      expect(isWhiteLayerSolved(c.setupState)).toBe(true)
    }

    // LEFT T-check: U[7] === U[4] (big T on top), F[1] === L[4] (Keyword LEFT!)
    expect(abcLeft.setupState[7]).toBe(abcLeft.setupState[4])
    expect(abcLeft.setupState[19]).toBe(abcLeft.setupState[40])
    const afterLeft = applyMoves(abcLeft.setupState, abcLeft.demoMoves)
    expect(isMiddleLayerSolved(afterLeft)).toBe(true)
    expect(isYellowCrossSolved(afterLeft)).toBe(false)

    // RIGHT T-check: U[7] === U[4] (big T on top), F[1] === R[4] (Keyword RIGHT!)
    expect(abcRight.setupState[7]).toBe(abcRight.setupState[4])
    expect(abcRight.setupState[19]).toBe(abcRight.setupState[13])
    const afterRight = applyMoves(abcRight.setupState, abcRight.demoMoves)
    expect(isMiddleLayerSolved(afterRight)).toBe(true)
    expect(isYellowCrossSolved(afterRight)).toBe(false)

    // Stuck case: ALL 4 Yellow-front edges start containing Yellow, while UR (1,1,0 — front-top-right, visible!)
    // holds a mismatched colored middle edge (NO Yellow!) that pops cleanly onto the Yellow front!
    const frontEdgePairs: [number, number][] = [[7, 19], [12, 23], [28, 25], [41, 21]]
    expect(isMiddleLayerSolved(abcStuck.setupState)).toBe(false)
    for (const [a, b] of frontEdgePairs) {
      expect(abcStuck.setupState[a] === 'Y' || abcStuck.setupState[b] === 'Y').toBe(true)
    }
    const stuckMask4 = getVisibleFaceletsForStage(abcStuck.setupState, 4)
    expect(stuckMask4[5]).toBe(true) // U[5] of UR is colored (non-gray)
    expect(stuckMask4[10]).toBe(true) // R[1] of UR is colored (non-gray)
    expect(abcStuck.setupState[5] === abcStuck.setupState[4] && abcStuck.setupState[10] === abcStuck.setupState[13]).toBe(false)
    const afterStuck = applyMoves(abcStuck.setupState, abcStuck.demoMoves)
    expect(isWhiteLayerSolved(afterStuck)).toBe(true)
    expect(frontEdgePairs.some(([a, b]) => afterStuck[a] !== 'Y' && afterStuck[b] !== 'Y')).toBe(true)
  })

  it('Stage 5 (Furry Yellow Plus): matches exact Boomerang (9 o\'clock), Horizontal Bar, and Dot under FUR-URF', () => {
    const stage5 = CURRICULUM_STAGES[4]
    const boom = stage5.cases.find((c) => c.id === 'yp-boomerang')!
    const bar = stage5.cases.find((c) => c.id === 'yp-bar')!
    const dot = stage5.cases.find((c) => c.id === 'yp-dot')!

    for (const c of stage5.cases) {
      expect(c.setupState[FACE_CENTER_INDEX.U]).toBe('Y')
      expect(isMiddleLayerSolved(c.setupState)).toBe(true)
      expect(isYellowCrossSolved(c.setupState)).toBe(false)
    }

    // 9 o'clock Boomerang (U[1] & U[3])
    expect(boom.setupState[1]).toBe('Y')
    expect(boom.setupState[3]).toBe('Y')
    expect(boom.setupState[5]).not.toBe('Y')
    expect(boom.setupState[7]).not.toBe('Y')
    expect(isYellowCrossSolved(applyMoves(boom.setupState, boom.demoMoves))).toBe(true)

    // Horizontal Bar (U[3] & U[5])
    expect(bar.setupState[3]).toBe('Y')
    expect(bar.setupState[5]).toBe('Y')
    expect(bar.setupState[1]).not.toBe('Y')
    expect(bar.setupState[7]).not.toBe('Y')
    expect(isYellowCrossSolved(applyMoves(bar.setupState, bar.demoMoves))).toBe(true)

    // Dot (0 yellow edges)
    expect([dot.setupState[1], dot.setupState[3], dot.setupState[5], dot.setupState[7]].filter((c) => c === 'Y')).toHaveLength(0)
    expect(isYellowCrossSolved(applyMoves(dot.setupState, dot.demoMoves))).toBe(true)
  })

  it('Stage 6 (The Yellow Fish): matches all 4 EasiestSolve Ocean Friends (Fish, Turtle, Crab, Starfish) and solves solid Yellow Top only', () => {
    const stage6 = CURRICULUM_STAGES[5]
    const fish = stage6.cases.find((c) => c.id === 'fish-1x')!
    const turtle = stage6.cases.find((c) => c.id === 'fish-turtle')!
    const crab = stage6.cases.find((c) => c.id === 'fish-crab')!
    const starfish = stage6.cases.find((c) => c.id === 'fish-starfish')!

    const countTopYCorners = (s: readonly string[]) => [s[0], s[2], s[6], s[8]].filter((c) => c === 'Y').length

    // 🐟 Fish: 1 corner at Bottom-Left (U[6]) + Fish Food at Front-Right (F[2]=20)
    expect(countTopYCorners(fish.setupState)).toBe(1)
    expect(fish.setupState[6]).toBe('Y')
    expect(fish.setupState[20]).toBe('Y')

    // 🐢 Turtle: 2 adjacent corners in BACK (U[0] & U[2])
    expect(countTopYCorners(turtle.setupState)).toBe(2)
    expect(turtle.setupState[0]).toBe('Y')
    expect(turtle.setupState[2]).toBe('Y')

    // 🦀 Crab: 2 diagonal corners (U[0] & U[8]) + Yellow facing YOU on Front-Left (F[0]=18)
    expect(countTopYCorners(crab.setupState)).toBe(2)
    expect(crab.setupState[0]).toBe('Y')
    expect(crab.setupState[8]).toBe('Y')
    expect(crab.setupState[18]).toBe('Y')

    // ⭐ Starfish (Clean Plus): 0 corners on top + 2 Yellow stickers on the LEFT side (L[0]=36 & L[2]=38)
    expect(countTopYCorners(starfish.setupState)).toBe(0)
    expect(starfish.setupState[36]).toBe('Y')
    expect(starfish.setupState[38]).toBe('Y')

    for (const c of stage6.cases) {
      expect(isYellowCrossSolved(c.setupState)).toBe(true)
      expect(isYellowTopSolved(c.setupState)).toBe(false)
      const after = applyMoves(c.setupState, c.demoMoves)
      expect(isYellowTopSolved(after), `${c.id} must solve the entire Yellow top face`).toBe(true)
      expect(isSolved(after)).toBe(false)
    }
  })

  it('Stage 7 (Thumbs Up Corners): matches 1-pair-in-BACK and 0-pairs cases and finishes all 4 headlights without solving edges', () => {
    const stage7 = CURRICULUM_STAGES[6]
    const one = stage7.cases.find((c) => c.id === 'thumbs-one')!
    const none = stage7.cases.find((c) => c.id === 'thumbs-none')!

    expect(one.setupState[45]).toBe(one.setupState[47]) // Headlights in BACK!
    expect(one.setupState[18]).not.toBe(one.setupState[20])

    expect(none.setupState[45]).not.toBe(none.setupState[47])
    expect(none.setupState[18]).not.toBe(none.setupState[20])
    expect(none.setupState[9]).not.toBe(none.setupState[11])
    expect(none.setupState[36]).not.toBe(none.setupState[38])

    for (const c of stage7.cases) {
      expect(isYellowTopSolved(c.setupState)).toBe(true)
      expect(areTopCornersHeadlights(c.setupState)).toBe(false)
      const after = applyMoves(c.setupState, c.demoMoves)
      expect(areTopCornersHeadlights(after), `${c.id} must match all 4 corner pairs`).toBe(true)
      expect(isSolved(after)).toBe(false)
    }
  })

  it('Stage 8 (Final Move "Finish Him!"): EVERY case starts unsolved with headlights and finishes 100% SOLVED!', () => {
    const stage8 = CURRICULUM_STAGES[7]
    for (const c of stage8.cases) {
      expect(areTopCornersHeadlights(c.setupState)).toBe(true)
      expect(isSolved(c.setupState)).toBe(false)
      const after = applyMoves(c.setupState, c.demoMoves)
      expect(isSolved(after), `${c.id} must solve the entire cube!`).toBe(true)
    }
  })

  it('stageMask keeps exact piece-count visibility invariant across arbitrary moves, slices and flips', () => {
    const base = CURRICULUM_STAGES[1].cases[0].setupState
    const turned = applyMoves(base, parseMoveSequence("R U E' M F2 y z2"))

    const countVisible = (mask: boolean[]) => mask.filter(Boolean).length

    expect(countVisible(getVisibleFaceletsForStage(base, 1))).toBe(14)
    expect(countVisible(getVisibleFaceletsForStage(turned, 1))).toBe(14)
    expect(countVisible(getVisibleFaceletsForStage(base, 2))).toBe(14)
    expect(countVisible(getVisibleFaceletsForStage(base, 3))).toBe(26)
    expect(countVisible(getVisibleFaceletsForStage(base, 4))).toBe(34)
    expect(countVisible(getVisibleFaceletsForStage(base, 5))).toBe(38)
    expect(countVisible(getVisibleFaceletsForStage(base, 6))).toBe(42)
    expect(countVisible(getVisibleFaceletsForStage(base, 7))).toBe(54)
    expect(countVisible(getVisibleFaceletsForStage(base, 8))).toBe(54)
  })

  it('EVERY highlighted cubie on EVERY move of ALL 24 cases across all 8 steps has colored stickers under Focus Mode (zero gray highlights!)', () => {
    for (const stage of CURRICULUM_STAGES) {
      for (const c of stage.cases) {
        const mask0 = getVisibleFaceletsForStage(c.setupState, stage.id)
        for (const coord of c.highlightCubies) {
          const idxs = FACELET_GEOMETRY.filter(
            (g) => `${g.pos.x},${g.pos.y},${g.pos.z}` === coord,
          ).map((g) => g.index)
          expect(
            idxs.some((idx) => mask0[idx]),
            `Stage ${stage.id} case ${c.id}: highlightCubies entry ${coord} is completely gray at start!`,
          ).toBe(true)
        }

        if (c.moveHighlights) {
          expect(c.moveHighlights.length, `${c.id} moveHighlights length mismatch`).toBe(c.demoMoves.length)
        }

        let cur = c.setupState
        for (let i = 0; i < c.demoMoves.length; i++) {
          const mask = getVisibleFaceletsForStage(cur, stage.id)
          const activeHls = c.moveHighlights ? c.moveHighlights[i] : c.highlightCubies
          for (const coord of activeHls) {
            const idxs = FACELET_GEOMETRY.filter(
              (g) => `${g.pos.x},${g.pos.y},${g.pos.z}` === coord,
            ).map((g) => g.index)
            expect(
              idxs.some((idx) => mask[idx]),
              `Stage ${stage.id} case ${c.id} move ${i + 1} (${c.demoMoves[i]}): highlighted cubie ${coord} is completely gray!`,
            ).toBe(true)
          }
          cur = applyMoves(cur, [c.demoMoves[i]])
        }
      }
    }
  })

  it('maps every step 1..8 to its exact printable PDF page (2..9) and bundles a valid 10-page PDF', () => {
    expect(GUIDE_PDF_URL).toBe('./guides/cube-buddy-8-step-guide.pdf')
    for (const stage of CURRICULUM_STAGES) {
      expect(stage.guidePage).toBe(stage.id + 1)
      expect(getStageGuidePdfUrl(stage.id)).toBe(`${GUIDE_PDF_URL}#page=${stage.id + 1}`)
    }

    const pdfPath = resolve(process.cwd(), 'public', 'guides', 'cube-buddy-8-step-guide.pdf')
    const pdfBytes = readFileSync(pdfPath)
    expect(pdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-')
    const pageMatches = pdfBytes.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []
    expect(pageMatches.length).toBe(10)
  })

  it('provides complete, self-sufficient Explanations with valid non-gray 3D previews for every step', () => {
    for (const stage of CURRICULUM_STAGES) {
      const guide = stage.explanationGuide
      expect(guide.intro.length).toBeGreaterThan(40)
      expect(guide.holdCard.length).toBeGreaterThan(15)
      expect(guide.blocks.length).toBeGreaterThanOrEqual(3)
      expect(guide.doneChecklist.length).toBeGreaterThanOrEqual(1)

      const previews = [
        ...guide.blocks.map((b) => b.cubePreview).filter((p) => p !== undefined),
        ...(guide.goalPreview ? [guide.goalPreview] : []),
      ]
      expect(previews.length, `Stage ${stage.id} must have >= 2 visual previews`).toBeGreaterThanOrEqual(2)

      for (const pv of previews) {
        const v = validateCubeState(pv.state)
        expect(v.valid, `Stage ${stage.id} preview "${pv.label}" invalid: ${JSON.stringify(v.issues)}`).toBe(true)
        const maskId = pv.stageMask === undefined ? stage.id : pv.stageMask
        if (maskId && pv.highlightCubies) {
          const mask = getVisibleFaceletsForStage(pv.state, maskId)
          for (const coord of pv.highlightCubies) {
            const idxs = FACELET_GEOMETRY.filter(
              (g) => `${g.pos.x},${g.pos.y},${g.pos.z}` === coord,
            ).map((g) => g.index)
            expect(
              idxs.some((idx) => mask[idx]),
              `Stage ${stage.id} preview "${pv.label}": highlighted cubie ${coord} is gray!`,
            ).toBe(true)
          }
        }
      }
    }

    // Verify Step 4 is 100% self-sufficient without watching the video or PDF
    const step4Text = JSON.stringify(CURRICULUM_STAGES[3].explanationGuide)
    expect(step4Text).toContain('NO Yellow')
    expect(step4Text).toContain('Big \\"T\\"')
    expect(step4Text).toContain('Keyword')
    expect(step4Text).toContain('Delicious Sandwich')
    expect(step4Text).toContain('Fix Your Whites')
    expect(step4Text).toContain('ALL 4 Front Edges Have Yellow')

    // Verify Step 7 ("Mario's Pipe") carries the complete 9-beat Mario's Bob-omb story aligned 1:1 with Aa-Perm moves
    const step7 = CURRICULUM_STAGES[6]
    expect(step7.title).toBe("Step 7: Mario's Pipe")
    expect(step7.shortTitle).toBe("Mario's Pipe")
    const step7Text = JSON.stringify(step7.explanationGuide)
    expect(step7Text).toContain('Mario')
    expect(step7Text).toContain('Luigi')
    expect(step7Text).toContain('Toad')
    expect(step7Text).toContain('Bob-omb')
    for (const c of step7.cases) {
      expect(c.moveNotes?.length, `${c.id} moveNotes must match demoMoves length`).toBe(c.demoMoves.length)
    }

    // Verify Step 8 ("Oliver's Final Battle") carries the spoiler-free Ni no Kuni story aligned 1:1 with Ub-Perm moves
    const step8 = CURRICULUM_STAGES[7]
    expect(step8.title).toBe("Step 8: Oliver's Final Battle")
    const step8Text = JSON.stringify(step8.explanationGuide)
    expect(step8Text).toContain('Oliver')
    expect(step8Text).toContain('Drippy')
    expect(step8Text).toContain('Mitey')
    expect(step8Text).toContain('Fireball')
    expect(step8Text.toLowerCase()).not.toContain('give heart')
    expect(step8Text.toLowerCase()).not.toContain('heart mended')
    expect(step8Text.toLowerCase()).not.toContain('mornstar')
    for (const c of step8.cases) {
      expect(c.moveNotes?.length, `${c.id} moveNotes must match demoMoves length`).toBe(c.demoMoves.length)
    }
  })
})
