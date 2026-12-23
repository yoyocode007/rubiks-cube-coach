import { describe, expect, it } from 'vitest'
import {
  mapReticleCellsToVideoPixels,
  unmirrorFaceGrid,
  type BoxRect,
} from '../cameraGeometry'

function buildCenteredReticleCells(videoRect: BoxRect, sizeFraction: number): BoxRect[] {
  const boxSize = Math.min(videoRect.width, videoRect.height) * sizeFraction
  const left0 = videoRect.left + (videoRect.width - boxSize) / 2
  const top0 = videoRect.top + (videoRect.height - boxSize) / 2
  const cell = boxSize / 3
  const cells: BoxRect[] = []
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      cells.push({
        left: left0 + c * cell,
        top: top0 + r * cell,
        width: cell,
        height: cell,
      })
    }
  }
  return cells
}

describe('Camera reticle DOM-to-video object-fit:cover coordinate mapping', () => {
  it('maps iPad Portrait 9:16 video inside a wide camera frame without sampling outside the visible crop', () => {
    // Classic iPad Portrait Safari case that previously broke:
    // Camera stream is portrait 720x1280, rendered inside a 685x390 landscape box via object-fit: cover!
    const videoRect: BoxRect = { left: 40, top: 200, width: 685, height: 390 }
    const videoW = 720
    const videoH = 1280
    const cells = buildCenteredReticleCells(videoRect, 0.66)

    const mapped = mapReticleCellsToVideoPixels({
      videoRect,
      cellRects: cells,
      videoWidth: videoW,
      videoHeight: videoH,
      mirrored: false,
    })

    expect(mapped).not.toBeNull()
    const m = mapped!

    // Under object-fit: cover, scale = 685 / 720 = 0.95139, visible Y span in video is ~410px centered at 640: [435..845].
    const scale = Math.max(videoRect.width / videoW, videoRect.height / videoH)
    const visibleHalfH = (videoRect.height / scale) / 2
    const visibleMinY = videoH / 2 - visibleHalfH
    const visibleMaxY = videoH / 2 + visibleHalfH

    // Every single cell center AND its sampling patch MUST stay strictly inside the visible cropped video!
    for (const pt of m.points) {
      expect(pt.vy - pt.radius).toBeGreaterThan(visibleMinY)
      expect(pt.vy + pt.radius).toBeLessThan(visibleMaxY)
      expect(pt.vx - pt.radius).toBeGreaterThan(0)
      expect(pt.vx + pt.radius).toBeLessThan(videoW)
    }

    // Center cell (4) maps directly to the exact video center (360, 640)!
    expect(m.points[4].vx).toBeCloseTo(360, 1)
    expect(m.points[4].vy).toBeCloseTo(640, 1)

    // And the mapped 3x3 square has equal width and height in video pixels (zero aspect distortion!)
    const dx = m.points[5].vx - m.points[3].vx
    const dy = m.points[7].vy - m.points[1].vy
    expect(Math.abs(dx - dy)).toBeLessThan(1.5)
  })

  it('maps iPad Landscape 16:9 video inside a 4:3 frame identically to the displayed pixels', () => {
    const videoRect: BoxRect = { left: 20, top: 160, width: 424, height: 338 }
    const videoW = 1280
    const videoH = 720
    const cells = buildCenteredReticleCells(videoRect, 0.66)

    const mapped = mapReticleCellsToVideoPixels({
      videoRect,
      cellRects: cells,
      videoWidth: videoW,
      videoHeight: videoH,
    })!

    // Center maps exactly to (640, 360)
    expect(mapped.points[4].vx).toBeCloseTo(640, 1)
    expect(mapped.points[4].vy).toBeCloseTo(360, 1)

    // Top-left cell (0) and bottom-right cell (8) are symmetric around center
    expect(mapped.points[0].vx + mapped.points[8].vx).toBeCloseTo(1280, 1)
    expect(mapped.points[0].vy + mapped.points[8].vy).toBeCloseTo(720, 1)

    // Tight inner sampling radius stays well away from sticker borders (< 20% of cell spacing)
    const cellSpacing = mapped.points[1].vx - mapped.points[0].vx
    expect(mapped.points[0].radius).toBeLessThan(cellSpacing * 0.2)
  })

  it('handles front-camera horizontal mirroring and unmirrorFaceGrid restores physical WCA column order', () => {
    const videoRect: BoxRect = { left: 0, top: 0, width: 400, height: 300 }
    const cells = buildCenteredReticleCells(videoRect, 0.66)

    const unmirrored = mapReticleCellsToVideoPixels({
      videoRect,
      cellRects: cells,
      videoWidth: 1200,
      videoHeight: 900,
      mirrored: false,
    })!

    const mirrored = mapReticleCellsToVideoPixels({
      videoRect,
      cellRects: cells,
      videoWidth: 1200,
      videoHeight: 900,
      mirrored: true,
    })!

    // Screen left cell (col 0) under mirrored front preview samples video right (col 2)
    expect(mirrored.points[0].vx).toBeCloseTo(unmirrored.points[2].vx, 1)
    expect(mirrored.points[2].vx).toBeCloseTo(unmirrored.points[0].vx, 1)

    // Unmirroring the captured 3x3 face restores exact physical col 0, 1, 2 order!
    const physical = unmirrorFaceGrid(mirrored.points)
    for (let i = 0; i < 9; i++) {
      expect(physical[i].vx).toBeCloseTo(unmirrored.points[i].vx, 1)
      expect(physical[i].vy).toBeCloseTo(unmirrored.points[i].vy, 1)
    }
  })
})
