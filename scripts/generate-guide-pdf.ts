import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  findMovesToWhiteOnTop,
  generatePracticeCubeForStage,
} from '../src/cube/beginnerSolver'
import {
  applyMove,
  applyMoves,
  createSolvedCube,
  FACELET_GEOMETRY,
  findCubieCoordsByColors,
  MOVE_INFO,
} from '../src/cube/cubeModel'
import { getVisibleFaceletsForStage } from '../src/cube/stageMask'
import {
  ALL_FACES,
  FACE_OFFSET,
  type BeginnerStageId,
  type Color,
  type CubeState,
  type Face,
  type Move,
} from '../src/cube/types'
import {
  CURRICULUM_STAGES,
  EASIEST_SOLVE_FULL_VIDEO_URL,
  EASIEST_SOLVE_SITE_URL,
  getStageLesson,
} from '../src/data/curriculum'

const __dirname = dirname(fileURLToPath(import.meta.url))
const candidateRoot = resolve(__dirname, '..')
const ROOT = process.env.GUIDE_REPO_ROOT || (existsSync(join(candidateRoot, 'package.json')) ? candidateRoot : process.cwd())
const OUT_PDF = join(ROOT, 'public', 'guides', 'cube-buddy-8-step-guide.pdf')
const SCRATCH_DIR = process.env.GUIDE_SCRATCH_DIR || join(ROOT, '.guide-build-tmp')
const OUT_HTML = join(SCRATCH_DIR, 'cube-buddy-8-step-guide.html')

// Bright, print-safe Rubik's sticker colors (high contrast on white US Letter paper)
const PRINT_COLOR: Record<Color, string> = {
  W: '#FFFFFF',
  Y: '#FDE047',
  G: '#22C55E',
  B: '#2563EB',
  R: '#EF4444',
  O: '#FB923C',
}

const GRAY_MASK_FILL = '#94A3B8'

type CameraPreset = 'front-right' | 'front-left' | 'bottom-peek'

interface Vec3 {
  x: number
  y: number
  z: number
}

const FACE_BASIS: Record<Face, { n: Vec3; r: Vec3; d: Vec3 }> = {
  U: { n: { x: 0, y: 1, z: 0 }, r: { x: 1, y: 0, z: 0 }, d: { x: 0, y: 0, z: 1 } },
  D: { n: { x: 0, y: -1, z: 0 }, r: { x: 1, y: 0, z: 0 }, d: { x: 0, y: 0, z: -1 } },
  F: { n: { x: 0, y: 0, z: 1 }, r: { x: 1, y: 0, z: 0 }, d: { x: 0, y: -1, z: 0 } },
  B: { n: { x: 0, y: 0, z: -1 }, r: { x: -1, y: 0, z: 0 }, d: { x: 0, y: -1, z: 0 } },
  R: { n: { x: 1, y: 0, z: 0 }, r: { x: 0, y: 0, z: -1 }, d: { x: 0, y: -1, z: 0 } },
  L: { n: { x: -1, y: 0, z: 0 }, r: { x: 0, y: 0, z: 1 }, d: { x: 0, y: -1, z: 0 } },
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '')
  const r = Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * factor))
  const g = Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * factor))
  const b = Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * factor))
  return `rgb(${r},${g},${b})`
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Pure vector orthographic 3D isometric Rubik's Cube SVG generator.
 * Uses the exact same right-handed geometry & MOVE_INFO as RubiksCube3D.tsx.
 */
function renderIsoCubeSvg(opts: {
  state: CubeState
  size?: number
  stageMask?: BeginnerStageId | null
  highlightCubies?: readonly string[]
  moveArrow?: Move | null
  camera?: CameraPreset
}): string {
  const size = opts.size ?? 128
  const camPreset = opts.camera ?? 'front-right'

  let az = 0.54 // ~31 deg right of front
  let el = 0.44 // ~25 deg above
  if (camPreset === 'front-left') {
    az = -0.54
    el = 0.44
  } else if (camPreset === 'bottom-peek') {
    az = 0.52
    el = -0.56
  }

  const cosEl = Math.cos(el)
  const sinEl = Math.sin(el)
  const cosAz = Math.cos(az)
  const sinAz = Math.sin(az)

  const camDir: Vec3 = { x: cosEl * sinAz, y: sinEl, z: cosEl * cosAz }
  const rightVec: Vec3 = { x: cosAz, y: 0, z: -sinAz }
  const upVec: Vec3 = { x: -sinEl * sinAz, y: cosEl, z: -sinEl * cosAz }

  const cx = 100
  const cy = 100
  const scale = 33.5

  const proj = (p: Vec3): [number, number] => [
    cx + scale * dot(p, rightVec),
    cy - scale * dot(p, upVec),
  ]

  const ptsStr = (pts: [number, number][]) =>
    pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')

  const mask = opts.stageMask ? getVisibleFaceletsForStage(opts.state, opts.stageMask) : null
  const hlSet = new Set(opts.highlightCubies ?? [])

  const faceShade: Record<Face, number> = {
    U: 1.0,
    F: 0.97,
    R: 0.9,
    L: 0.9,
    D: 0.93,
    B: 0.88,
  }

  const visibleFaces = ALL_FACES.filter((f) => dot(FACE_BASIS[f].n, camDir) > 0.05)

  const layers: string[] = []

  // Soft studio drop shadow underneath cube
  layers.push(`<ellipse cx="100" cy="181" rx="54" ry="10" fill="rgba(15,23,42,0.10)" />`)

  // Draw each visible face's dark plastic chassis + 9 rounded-inset stickers
  for (const face of visibleFaces) {
    const { n, r, d } = FACE_BASIS[face]
    const base = FACE_OFFSET[face]

    // Face outer dark body quad (-1.53..+1.53)
    const bodyHalf = 1.53
    const faceQuad: Vec3[] = [
      { x: n.x * 1.5 + (-bodyHalf) * r.x + (-bodyHalf) * d.x, y: n.y * 1.5 + (-bodyHalf) * r.y + (-bodyHalf) * d.y, z: n.z * 1.5 + (-bodyHalf) * r.z + (-bodyHalf) * d.z },
      { x: n.x * 1.5 + bodyHalf * r.x + (-bodyHalf) * d.x, y: n.y * 1.5 + bodyHalf * r.y + (-bodyHalf) * d.y, z: n.z * 1.5 + bodyHalf * r.z + (-bodyHalf) * d.z },
      { x: n.x * 1.5 + bodyHalf * r.x + bodyHalf * d.x, y: n.y * 1.5 + bodyHalf * r.y + bodyHalf * d.y, z: n.z * 1.5 + bodyHalf * r.z + bodyHalf * d.z },
      { x: n.x * 1.5 + (-bodyHalf) * r.x + bodyHalf * d.x, y: n.y * 1.5 + (-bodyHalf) * r.y + bodyHalf * d.y, z: n.z * 1.5 + (-bodyHalf) * r.z + bodyHalf * d.z },
    ]
    layers.push(
      `<polygon points="${ptsStr(faceQuad.map(proj))}" fill="#1E293B" stroke="#0F172A" stroke-width="2.4" stroke-linejoin="round" />`,
    )

    // 9 individual stickers
    const inset = 0.42
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const idx = base + row * 3 + col
        const fg = FACELET_GEOMETRY[idx]
        const cubieKey = `${fg.pos.x},${fg.pos.y},${fg.pos.z}`
        const isVisible = mask ? mask[idx] : true
        const isHighlighted = hlSet.has(cubieKey)

        const rawHex = isVisible ? PRINT_COLOR[opts.state[idx]] : GRAY_MASK_FILL
        const fill = shadeHex(rawHex, faceShade[face])

        const center: Vec3 = {
          x: n.x * 1.51 + (col - 1) * r.x + (row - 1) * d.x,
          y: n.y * 1.51 + (col - 1) * r.y + (row - 1) * d.y,
          z: n.z * 1.51 + (col - 1) * r.z + (row - 1) * d.z,
        }

        const corners: Vec3[] = [
          { x: center.x - inset * r.x - inset * d.x, y: center.y - inset * r.y - inset * d.y, z: center.z - inset * r.z - inset * d.z },
          { x: center.x + inset * r.x - inset * d.x, y: center.y + inset * r.y - inset * d.y, z: center.z + inset * r.z - inset * d.z },
          { x: center.x + inset * r.x + inset * d.x, y: center.y + inset * r.y + inset * d.y, z: center.z + inset * r.z + inset * d.z },
          { x: center.x - inset * r.x + inset * d.x, y: center.y - inset * r.y + inset * d.y, z: center.z - inset * r.z + inset * d.z },
        ]

        const stroke = isHighlighted ? '#F59E0B' : opts.state[idx] === 'W' && isVisible ? '#CBD5E1' : '#0F172A'
        const strokeWidth = isHighlighted ? '2.8' : '1.1'
        layers.push(
          `<polygon points="${ptsStr(corners.map(proj))}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" />`,
        )
      }
    }
  }

  // Optional 3D directional curved turn arrow!
  if (opts.moveArrow) {
    const info = MOVE_INFO[opts.moveArrow]
    let axisVec: Vec3
    let uVec: Vec3
    let vVec: Vec3
    let startAngle = 0

    if (info.axis === 'x') {
      axisVec = { x: 1, y: 0, z: 0 }
      uVec = { x: 0, y: 1, z: 0 }
      vVec = { x: 0, y: 0, z: 1 }
      startAngle = info.angleRad > 0 ? 0.35 : 1.25
    } else if (info.axis === 'y') {
      axisVec = { x: 0, y: 1, z: 0 }
      uVec = { x: 0, y: 0, z: 1 }
      vVec = { x: 1, y: 0, z: 0 }
      if (camPreset === 'front-left') {
        startAngle = info.angleRad > 0 ? -1.05 : 0.2
      } else {
        startAngle = info.angleRad > 0 ? -0.2 : 1.05
      }
    } else {
      axisVec = { x: 0, y: 0, z: 1 }
      uVec = { x: 1, y: 0, z: 0 }
      vVec = { x: 0, y: 1, z: 0 }
      startAngle = info.angleRad > 0 ? 0.35 : 1.35
    }

    const isDouble = Math.abs(Math.abs(info.angleRad) - Math.PI) < 0.05
    const isMiddleSlice = info.layer === 0
    const sign = info.angleRad >= 0 ? 1 : -1
    const arcSpan = isDouble ? 1.32 : 0.98
    const radius = info.isWholeCube ? 2.15 : isMiddleSlice ? 2.02 : 1.92
    const layerOffset = info.layer === null ? 0 : info.layer * 1.0

    const pts2d: [number, number][] = []
    const segs = 20
    for (let i = 0; i <= segs; i++) {
      const theta = startAngle + sign * arcSpan * (i / segs)
      const pt3: Vec3 = {
        x: axisVec.x * layerOffset + uVec.x * Math.cos(theta) * radius + vVec.x * Math.sin(theta) * radius,
        y: axisVec.y * layerOffset + uVec.y * Math.cos(theta) * radius + vVec.y * Math.sin(theta) * radius,
        z: axisVec.z * layerOffset + uVec.z * Math.cos(theta) * radius + vVec.z * Math.sin(theta) * radius,
      }
      pts2d.push(proj(pt3))
    }

    const pathD = pts2d
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
      .join(' ')

    const end = pts2d[pts2d.length - 1]
    const prev = pts2d[pts2d.length - 3]
    const dx = end[0] - prev[0]
    const dy = end[1] - prev[1]
    const len = Math.hypot(dx, dy) || 1
    const ux = dx / len
    const uy = dy / len
    const px = -uy
    const py = ux

    const tip: [number, number] = [end[0] + ux * 11, end[1] + uy * 11]
    const b1: [number, number] = [end[0] - ux * 4 + px * 8.5, end[1] - uy * 4 + py * 8.5]
    const b2: [number, number] = [end[0] - ux * 4 - px * 8.5, end[1] - uy * 4 - py * 8.5]

    const arrowFill = info.isWholeCube ? '#0EA5E9' : isMiddleSlice ? '#10B981' : '#F59E0B'
    const arrowBorder = info.isWholeCube ? '#0369A1' : isMiddleSlice ? '#047857' : '#B45309'

    // Crisp white halo behind arrow so it pops over any sticker color when printed!
    layers.push(
      `<path d="${pathD}" fill="none" stroke="#FFFFFF" stroke-width="11.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.92" />`,
    )
    layers.push(
      `<path d="${pathD}" fill="none" stroke="${arrowBorder}" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round" />`,
    )
    layers.push(
      `<path d="${pathD}" fill="none" stroke="${arrowFill}" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round" />`,
    )
    layers.push(
      `<polygon points="${ptsStr([tip, b1, b2])}" fill="${arrowFill}" stroke="${arrowBorder}" stroke-width="1.8" stroke-linejoin="round" />`,
    )

    if (isDouble) {
      const mid = pts2d[Math.floor(pts2d.length / 2)]
      layers.push(
        `<rect x="${(mid[0] - 18).toFixed(1)}" y="${(mid[1] - 10).toFixed(1)}" width="36" height="19" rx="9" fill="#0F172A" stroke="#FFFFFF" stroke-width="2" />`,
      )
      layers.push(
        `<text x="${mid[0].toFixed(1)}" y="${(mid[1] + 3.5).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="900" fill="#FDE047" font-family="system-ui,sans-serif">180°</text>`,
      )
    }
  }

  return `<svg viewBox="0 0 200 196" width="${size}" height="${Math.round(size * 0.98)}" xmlns="http://www.w3.org/2000/svg">${layers.join('')}</svg>`
}

/**
 * Crisp 2D top-down grid SVG (for Yellow Plus shapes, Yellow Fish, Headlights, Pocket Cheat Sheet).
 */
function renderTopGridSvg(opts: {
  size?: number
  cells: string[]
  edgeMarkers?: { top?: string; right?: string; bottom?: string; left?: string }
  cornerMarkers?: {
    tlTop?: string
    trTop?: string
    tlLeft?: string
    blLeft?: string
    trRight?: string
    brRight?: string
    blBottom?: string
    brBottom?: string
  }
}): string {
  const size = opts.size ?? 74
  const em = opts.edgeMarkers
  const cm = opts.cornerMarkers
  const parts: string[] = []
  const stroke = '#334155'

  if (em?.top) parts.push(`<rect x="28" y="2" width="20" height="6" rx="3" fill="${em.top}" stroke="${stroke}" stroke-width="1.3" />`)
  if (em?.bottom) parts.push(`<rect x="28" y="68" width="20" height="6" rx="3" fill="${em.bottom}" stroke="${stroke}" stroke-width="1.3" />`)
  if (em?.left) parts.push(`<rect x="2" y="28" width="6" height="20" rx="3" fill="${em.left}" stroke="${stroke}" stroke-width="1.3" />`)
  if (em?.right) parts.push(`<rect x="68" y="28" width="6" height="20" rx="3" fill="${em.right}" stroke="${stroke}" stroke-width="1.3" />`)

  if (cm?.tlTop) parts.push(`<rect x="13" y="2" width="13" height="6" rx="2.5" fill="${cm.tlTop}" stroke="${stroke}" stroke-width="1.2" />`)
  if (cm?.trTop) parts.push(`<rect x="50" y="2" width="13" height="6" rx="2.5" fill="${cm.trTop}" stroke="${stroke}" stroke-width="1.2" />`)
  if (cm?.blBottom) parts.push(`<rect x="13" y="68" width="13" height="6" rx="2.5" fill="${cm.blBottom}" stroke="${stroke}" stroke-width="1.2" />`)
  if (cm?.brBottom) parts.push(`<rect x="50" y="68" width="13" height="6" rx="2.5" fill="${cm.brBottom}" stroke="${stroke}" stroke-width="1.2" />`)
  if (cm?.tlLeft) parts.push(`<rect x="2" y="13" width="6" height="13" rx="2.5" fill="${cm.tlLeft}" stroke="${stroke}" stroke-width="1.2" />`)
  if (cm?.blLeft) parts.push(`<rect x="2" y="50" width="6" height="13" rx="2.5" fill="${cm.blLeft}" stroke="${stroke}" stroke-width="1.2" />`)
  if (cm?.trRight) parts.push(`<rect x="68" y="13" width="6" height="13" rx="2.5" fill="${cm.trRight}" stroke="${stroke}" stroke-width="1.2" />`)
  if (cm?.brRight) parts.push(`<rect x="68" y="50" width="6" height="13" rx="2.5" fill="${cm.brRight}" stroke="${stroke}" stroke-width="1.2" />`)

  parts.push(`<rect x="11" y="11" width="54" height="54" rx="8" fill="#1E293B" />`)
  opts.cells.forEach((fill, idx) => {
    const r = Math.floor(idx / 3)
    const c = idx % 3
    parts.push(`<rect x="${14 + c * 17}" y="${14 + r * 17}" width="14" height="14" rx="3" fill="${fill}" />`)
  })

  return `<svg viewBox="0 0 76 76" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`
}

/**
 * Renders a crisp horizontal sequence of mini 3D cubes showing every move of an algorithm!
 */
function renderMoveStrip(opts: {
  startState: CubeState
  moves: readonly Move[]
  labels: readonly string[]
  stageMask?: BeginnerStageId | null
  trackColors?: readonly Color[]
  camera?: CameraPreset
  cubeSize?: number
  cols?: number
  includeFinal?: { label: string; sub: string }
}): string {
  const cubeSize = opts.cubeSize ?? 86
  const cols = opts.cols ?? Math.min(opts.moves.length + (opts.includeFinal ? 1 : 0), 6)
  const frames: string[] = []
  let cur = opts.startState

  for (let i = 0; i < opts.moves.length; i++) {
    const mv = opts.moves[i]
    const info = MOVE_INFO[mv]
    const hl = opts.trackColors ? findCubieCoordsByColors(cur, opts.trackColors) : undefined
    frames.push(`
      <div class="move-tile">
        <div class="move-tile-top">
          <span class="move-badge">${i + 1}</span>
          <span class="move-code">${escapeHtml(mv)}</span>
        </div>
        <div class="move-tile-cube">
          ${renderIsoCubeSvg({
            state: cur,
            size: cubeSize,
            stageMask: opts.stageMask,
            highlightCubies: hl,
            moveArrow: mv,
            camera: opts.camera,
          })}
        </div>
        <div class="move-tile-label">${escapeHtml(opts.labels[i] ?? info.shortCue)}</div>
        <div class="move-tile-sub">${escapeHtml(info.shortCue)}</div>
      </div>
    `)
    cur = applyMove(cur, mv)
  }

  if (opts.includeFinal) {
    const hl = opts.trackColors ? findCubieCoordsByColors(cur, opts.trackColors) : undefined
    frames.push(`
      <div class="move-tile move-tile-done">
        <div class="move-tile-top">
          <span class="move-badge move-badge-done">✓</span>
          <span class="move-code">DONE</span>
        </div>
        <div class="move-tile-cube">
          ${renderIsoCubeSvg({
            state: cur,
            size: cubeSize,
            stageMask: opts.stageMask,
            highlightCubies: hl,
            camera: opts.camera,
          })}
        </div>
        <div class="move-tile-label">${escapeHtml(opts.includeFinal.label)}</div>
        <div class="move-tile-sub">${escapeHtml(opts.includeFinal.sub)}</div>
      </div>
    `)
  }

  return `<div class="move-strip" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">${frames.join('')}</div>`
}

function pageHeader(stepNum: BeginnerStageId, accent: string, title: string, holdCue: string, videoUrl: string): string {
  const shortUrl = videoUrl.replace(/^https?:\/\//, '')
  return `
    <header class="step-header" style="border-left-color: ${accent};">
      <div class="step-header-left">
        <div class="step-pill-tag" style="background: ${accent};">STEP ${stepNum} OF 8</div>
        <h1>${escapeHtml(title)}</h1>
      </div>
      <div class="step-header-right">
        <div class="hold-box"><strong>HOLD:</strong> ${escapeHtml(holdCue)}</div>
        <div class="video-tag">Video: <a href="${escapeHtml(videoUrl)}">${escapeHtml(shortUrl)}</a></div>
      </div>
    </header>
  `
}

function pageFooter(pageNum: number): string {
  return `
    <footer class="page-footer">
      <span><strong>Cube Buddy</strong> · 8-Step EasiestSolve Illustrated Printable Guide</span>
      <span>Page ${pageNum} of 10</span>
    </footer>
  `
}

function buildHtml(): string {
  const C = {
    Y: '#FDE047',
    W: '#FFFFFF',
    G: '#22C55E',
    B: '#2563EB',
    R: '#EF4444',
    O: '#FB923C',
    N: '#CBD5E1',
  }

  const solved = createSolvedCube()
  const daisyDone = generatePracticeCubeForStage(2, 4201)
  const whitePlusTop = generatePracticeCubeForStage(3, 3001) // Already White on TOP!
  const whiteLayerTop = (() => {
    const s4 = generatePracticeCubeForStage(4, 3001)
    return applyMoves(s4, findMovesToWhiteOnTop(s4))
  })()

  // Pull exact verified cases directly from CURRICULUM_STAGES!
  const s1 = getStageLesson(1)
  const s2 = getStageLesson(2)
  const s3 = getStageLesson(3)
  const s4 = getStageLesson(4)
  const s5 = getStageLesson(5)
  const s6 = getStageLesson(6)
  const s7 = getStageLesson(7)
  const s8 = getStageLesson(8)

  const daisyRoad = s1.cases[0]
  const daisyTeleport = s1.cases[1]
  const daisyMedian = s1.cases[2]

  const plusOne = s2.cases[1]

  const dogRight = s3.cases[0]
  const dogLeft = s3.cases[1]
  const dogBottom = s3.cases[2]
  const dogStuck = s3.cases[3]

  const abcLeft = s4.cases[0]
  const abcStuck = s4.cases[2]

  const ypBoom = s5.cases[0]

  const fish1x = s6.cases[0]

  const thumbsOne = s7.cases[0]

  const finish1x = s8.cases[0]

  // Step 4 Fix-Your-Whites start state (after A-B-C-D-E of abcLeft)
  const abcLeftAfterAE = applyMoves(abcLeft.setupState, abcLeft.demoMoves.slice(0, 5))
  const abcLeft8WhitesOnTop = applyMoves(abcLeft.setupState, abcLeft.demoMoves.slice(0, 8))

  // ---------------- PAGE 1: COVER & QUICK-START MAP ----------------
  const page1 = `
    <section class="sheet page-cover">
      <div class="cover-hero">
        <div class="cover-hero-text">
          <div class="cover-kicker">CUBE BUDDY · PRINTABLE KID&apos;S HANDBOOK</div>
          <h1 class="cover-title">Solve the 3×3 Rubik&apos;s Cube<br/>in 8 Easy Steps!</h1>
          <p class="cover-sub">
            Park the White Cars · Find the Lost Dogs · Make a Delicious Sandwich · Feed the Yellow Fish!
            Follow the fun <strong>EasiestSolve</strong> stories &amp; chants step by step — with real 3D cube pictures for every move.
          </p>
          <div class="cover-links">
            <span>Full Video: <a href="${EASIEST_SOLVE_FULL_VIDEO_URL}">youtube.com/watch?v=3RfYX7o9RbE</a></span>
            <span>·</span>
            <span>Method: <a href="${EASIEST_SOLVE_SITE_URL}">easiestsolve.com</a></span>
          </div>
        </div>
        <div class="cover-cube-wrap">
          ${renderIsoCubeSvg({ state: solved, size: 174 })}
        </div>
      </div>

      <div class="two-col-tight">
        <div class="info-card">
          <h2>1. Know Your 3 Cube Pieces</h2>
          <div class="pieces-row">
            <div class="piece-mini">
              ${renderIsoCubeSvg({ state: solved, size: 84, highlightCubies: ['0,1,0', '0,0,1', '1,0,0'] })}
              <strong>CENTERS (6)</strong>
              <span>1 sticker each. They NEVER move — they name each side!</span>
            </div>
            <div class="piece-mini">
              ${renderIsoCubeSvg({ state: solved, size: 84, highlightCubies: ['0,1,1', '1,1,0', '1,0,1'] })}
              <strong>EDGES (12)</strong>
              <span>2 stickers each. Your White Cars, Petals &amp; Middle Edges!</span>
            </div>
            <div class="piece-mini">
              ${renderIsoCubeSvg({ state: solved, size: 84, highlightCubies: ['1,1,1', '-1,1,1', '1,-1,1'] })}
              <strong>CORNERS (8)</strong>
              <span>3 stickers each. Your Lost Dogs &amp; Final Corners!</span>
            </div>
          </div>
        </div>

        <div class="info-card">
          <h2>2. How to Read Arrows &amp; Words</h2>
          <ul class="legend-list">
            <li><span class="dot dot-amber"></span><strong>Orange Arrow:</strong> Turn an outer layer (Right, Left, Top, Bottom, Front, Back).</li>
            <li><span class="dot dot-emerald"></span><strong>Green Arrow:</strong> Turn a <strong>MIDDLE</strong> slice (Step 4 <em>Delicious Sandwich</em> &amp; <em>Middle Column</em>!).</li>
            <li><span class="dot dot-sky"></span><strong>Blue Arrow:</strong> Rotate or flip the <strong>WHOLE CUBE</strong> in your hands.</li>
            <li><span class="badge-180">180°</span><strong>"FLIP" (2):</strong> Turn that layer <strong>TWICE</strong> (halfway around, either way works!).</li>
            <li><strong>"Clock" vs "Counter":</strong> Imagine looking straight at that face like a wall clock! <code>R</code> = Clock, <code>R&apos;</code> = Counter.</li>
          </ul>
        </div>
      </div>

      <div class="roadmap-box">
        <h2>3. Your 8-Step Checklist (Check off each step as you master it!)</h2>
        <div class="roadmap-grid">
          ${CURRICULUM_STAGES.map(
            (st) => `
            <div class="roadmap-item" style="border-top-color: ${st.accentHex};">
              <div class="roadmap-item-head">
                <span class="checkbox-sq"></span>
                <span class="rm-step" style="color: ${st.accentHex};">Step ${st.id}</span>
                <span class="rm-page">p. ${st.id + 1}</span>
              </div>
              <div class="rm-title">${escapeHtml(st.shortTitle)}</div>
              <div class="rm-goal">${escapeHtml(st.goalTitle)}</div>
            </div>
          `,
          ).join('')}
        </div>
      </div>

      <div class="practice-routine-box">
        <h2>4. How to Practice Like a Pro!</h2>
        <div class="routine-grid">
          <div class="routine-item">
            <span class="routine-num">1</span>
            <div>
              <div class="routine-title">Master 1 Step at a Time</div>
              <div class="routine-desc">Practice each step 3 times in the Cube Buddy iPad app until you can do it without peeking!</div>
            </div>
          </div>
          <div class="routine-item">
            <span class="routine-num">2</span>
            <div>
              <div class="routine-title">Say the Chants Out Loud!</div>
              <div class="routine-desc">Saying <em>&ldquo;FUR-URF&rdquo;</em>, <em>&ldquo;Delicious Sandwich!&rdquo;</em>, and <em>&ldquo;Clock, Clock, Counter&rdquo;</em> locks moves into memory fast!</div>
            </div>
          </div>
          <div class="routine-item">
            <span class="routine-num">3</span>
            <div>
              <div class="routine-title">Ever Get Stuck?</div>
              <div class="routine-desc">Tap <strong>&ldquo;I&apos;m Stuck!&rdquo;</strong> in Cube Buddy on iPad to scan your real cube for instant voice-guided rescue!</div>
            </div>
          </div>
        </div>
      </div>

      <div class="tip-strip">
        <strong>Gray Stickers in This Guide = &ldquo;Ignore For Now!&rdquo;</strong>
        Just like Focus Mode in the Cube Buddy iPad app, gray stickers belong to later steps so your eyes stay locked on the exact pieces you need right now!
      </div>

      ${pageFooter(1)}
    </section>
  `

  // ---------------- PAGE 2: STEP 1 — THE DAISY ----------------
  const page2 = `
    <section class="sheet">
      ${pageHeader(1, s1.accentHex, s1.title + ' — Park the 4 White Cars!', s1.holdCue, s1.videoUrl)}

      <div class="goal-banner">
        <div class="goal-text">
          <h2>Goal: Put 4 White Edge &ldquo;Cars&rdquo; Around the Yellow House!</h2>
          <p>
            Hold the <strong>Yellow center (&ldquo;Yellow House&rdquo;)</strong> on TOP. Only the 4 <strong>White edge pieces</strong> are White Cars — ignore White corners (&ldquo;they&apos;re just trouble!&rdquo;).
            <strong>Golden Rule — No Car Crashes:</strong> Always spin the Top layer first so an <em>empty parking spot</em> sits above the car before driving it up!
          </p>
        </div>
        <div class="goal-cube">
          ${renderIsoCubeSvg({ state: daisyDone, size: 112, stageMask: 1, highlightCubies: ['0,1,0', '0,1,1', '1,1,0', '0,1,-1', '-1,1,0'] })}
          <span class="goal-caption">Finished Daisy!</span>
        </div>
      </div>

      <div class="case-stack">
        <div class="case-panel">
          <div class="case-panel-head">
            <span class="case-num">Case A</span>
            <h3>White Car on the Road (Middle Layer) — 1 Quick Drive UP!</h3>
          </div>
          <div class="case-panel-body">
            <p class="case-desc">Spot a White sticker on the side road (middle row). Make sure the top spot right above it is empty (spin Top if needed), then drive that side straight UP into the Daisy!</p>
            ${renderMoveStrip({
              startState: daisyRoad.setupState,
              moves: daisyRoad.demoMoves,
              labels: ['Drive UP!'],
              stageMask: 1,
              trackColors: [daisyRoad.setupState[23], daisyRoad.setupState[12]],
              cubeSize: 94,
              cols: 2,
              includeFinal: { label: 'Car Parked!', sub: '4 petals done' },
            })}
          </div>
        </div>

        <div class="case-panel">
          <div class="case-panel-head">
            <span class="case-num">Case B</span>
            <h3>Teleporting White Car (Hiding on Bottom) — Double Flip 180°!</h3>
          </div>
          <div class="case-panel-body">
            <p class="case-desc">Peek underneath the cube! Found a White edge pointing straight down? Spin Top so an empty parking spot sits right above it, then flip that front side <strong>TWICE (180°)</strong> to teleport it straight to the top!</p>
            <div class="move-strip" style="grid-template-columns: repeat(3, minmax(0, 1fr));">
              <div class="move-tile">
                <div class="move-tile-top"><span class="move-badge">👀</span><span class="move-code">PEEK</span></div>
                <div class="move-tile-cube">${renderIsoCubeSvg({ state: daisyTeleport.setupState, size: 90, stageMask: 1, highlightCubies: ['0,-1,1'], camera: 'bottom-peek' })}</div>
                <div class="move-tile-label">Spot on Bottom</div>
                <div class="move-tile-sub">White faces down</div>
              </div>
              <div class="move-tile">
                <div class="move-tile-top"><span class="move-badge">1</span><span class="move-code">F2</span></div>
                <div class="move-tile-cube">${renderIsoCubeSvg({ state: daisyTeleport.setupState, size: 90, stageMask: 1, highlightCubies: ['0,-1,1'], moveArrow: 'F2' })}</div>
                <div class="move-tile-label">Flip 180°!</div>
                <div class="move-tile-sub">Front Twice</div>
              </div>
              <div class="move-tile move-tile-done">
                <div class="move-tile-top"><span class="move-badge move-badge-done">✓</span><span class="move-code">DONE</span></div>
                <div class="move-tile-cube">${renderIsoCubeSvg({ state: applyMoves(daisyTeleport.setupState, daisyTeleport.demoMoves), size: 90, stageMask: 1, highlightCubies: ['0,1,1'] })}</div>
                <div class="move-tile-label">Teleported!</div>
                <div class="move-tile-sub">Right onto top</div>
              </div>
            </div>
          </div>
        </div>

        <div class="case-panel">
          <div class="case-panel-head">
            <span class="case-num">Case C</span>
            <h3>White Car Stuck in the Median (Facing Sideways) — 3 Easy Moves!</h3>
          </div>
          <div class="case-panel-body">
            <p class="case-desc">White sticker sitting on the top or bottom row facing <em>YOU</em> instead of up/down? Spin Front once to put it onto the road, turn Top to open a free parking spot (no crashes!), then drive it straight UP!</p>
            ${renderMoveStrip({
              startState: daisyMedian.setupState,
              moves: daisyMedian.demoMoves,
              labels: ['Onto Road', 'Open Spot', 'Drive UP!'],
              stageMask: 1,
              trackColors: [daisyMedian.setupState[7], daisyMedian.setupState[19]],
              cubeSize: 86,
              cols: 4,
              includeFinal: { label: 'Daisy Done!', sub: 'All 4 cars parked' },
            })}
          </div>
        </div>
      </div>

      ${pageFooter(2)}
    </section>
  `

  // ---------------- PAGE 3: STEP 2 — THE WHITE PLUS ----------------
  const page3 = `
    <section class="sheet">
      ${pageHeader(2, s2.accentHex, s2.title + ' — Match Petal Tips & Flip!', s2.holdCue, s2.videoUrl)}

      <div class="goal-banner">
        <div class="goal-text">
          <h2>Goal: Turn Your Daisy Into a Perfect White Plus (+) on Bottom!</h2>
          <p>
            Start with your <strong>4-petal Daisy on TOP</strong>! Look at the side color (&ldquo;petal tip&rdquo;) hanging below each White petal.
            Spin <strong>ONLY the Top layer</strong> until the petal tip matches the center sticker right underneath it — then flip that front face <strong>TWICE (180°)</strong>! Repeat for all 4 petals!
          </p>
        </div>
        <div class="goal-cube">
          ${renderIsoCubeSvg({ state: whitePlusTop, size: 118, stageMask: 2, highlightCubies: ['0,1,0', '0,1,1', '1,1,0', '0,1,-1', '-1,1,0'] })}
          <span class="goal-caption">White Plus (Flipped Up!)</span>
        </div>
      </div>

      <div class="case-panel" style="margin-bottom: 12px;">
        <div class="case-panel-head">
          <span class="case-num">4× Repeat</span>
          <h3>Step-by-Step: How to Drop Each Daisy Petal Into the White Plus</h3>
        </div>
        <div class="case-panel-body">
          <div class="move-strip" style="grid-template-columns: repeat(4, minmax(0, 1fr));">
            <div class="move-tile">
              <div class="move-tile-top"><span class="move-badge">1</span><span class="move-code">U&apos;</span></div>
              <div class="move-tile-cube">${renderIsoCubeSvg({ state: plusOne.setupState, size: 108, stageMask: 2, highlightCubies: ['-1,1,0', '0,0,1'], moveArrow: "U'" })}</div>
              <div class="move-tile-label">Spin Top to Match</div>
              <div class="move-tile-sub">Orange tip → Orange center</div>
            </div>
            <div class="move-tile">
              <div class="move-tile-top"><span class="move-badge">2</span><span class="move-code">F2</span></div>
              <div class="move-tile-cube">${renderIsoCubeSvg({ state: applyMove(plusOne.setupState, "U'"), size: 108, stageMask: 2, highlightCubies: ['0,1,1', '0,0,1'], moveArrow: 'F2' })}</div>
              <div class="move-tile-label">Match! Flip 180°</div>
              <div class="move-tile-sub">Front face TWICE down</div>
            </div>
            <div class="move-tile">
              <div class="move-tile-top"><span class="move-badge">3</span><span class="move-code">× 4</span></div>
              <div class="move-tile-cube">${renderIsoCubeSvg({ state: applyMoves(plusOne.setupState, plusOne.demoMoves), size: 108, stageMask: 2, highlightCubies: ['0,-1,1', '0,0,1'], camera: 'bottom-peek' })}</div>
              <div class="move-tile-label">Petal Locked In!</div>
              <div class="move-tile-sub">Repeat for other 3 petals</div>
            </div>
            <div class="move-tile move-tile-done">
              <div class="move-tile-top"><span class="move-badge move-badge-done">4</span><span class="move-code">z2</span></div>
              <div class="move-tile-cube">${renderIsoCubeSvg({ state: whitePlusTop, size: 108, stageMask: 2, highlightCubies: ['0,1,0', '0,1,1', '1,1,0', '0,1,-1', '-1,1,0'] })}</div>
              <div class="move-tile-label">Flip Cube Over!</div>
              <div class="move-tile-sub">White Plus now on TOP</div>
            </div>
          </div>
        </div>
      </div>

      <div class="two-col-tight">
        <div class="checklist-card">
          <h3>Quick Check Before Moving to Step 3!</h3>
          <ul class="check-ul">
            <li>Flip your whole cube over so <strong>White is on TOP</strong> (and Yellow is on bottom).</li>
            <li>You see a bright <strong>White Plus (+)</strong> on top (ignore any extra White corners for now!).</li>
            <li>Look at ALL FOUR sides: every side has <strong>2 matching colors stacked vertically</strong> (top-middle matches center!).</li>
          </ul>
        </div>

        <div class="chant-card" style="background: #EFF6FF; border-color: #60A5FA;">
          <div class="chant-kicker" style="color: #1D4ED8;">REMEMBER THE RULE</div>
          <div class="chant-big" style="color: #0C4A6E;">&ldquo;Match the Tip,<br/>Then Double Flip!&rdquo;</div>
          <p class="chant-note">
            Never flip a petal down until its side color matches the center right below it!
            If a petal tip <em>already</em> matches, skip Step 1 and flip 180° right away!
          </p>
        </div>
      </div>

      <div class="oops-card">
        <strong>Oops — One of My Side Colors Doesn&apos;t Match Underneath?</strong>
        Easy fix! Hold Yellow back on TOP, face the wrong side, and flip that Front face <strong>TWICE (<code>F2</code>)</strong> to send that petal right back up to the Daisy. Now spin Top to match its real center, and flip <code>F2</code> back down!
      </div>

      <div class="tip-strip" style="margin-top: 10px;">
        <strong>Ready for Step 3?</strong> Keep your finished White Plus on <strong>TOP</strong> — it&apos;s about to become the farmhouse on top of the hill in <em>Find the Lost Dogs!</em>
      </div>

      ${pageFooter(3)}
    </section>
  `

  // ---------------- PAGE 4: STEP 3 — FIND THE LOST DOGS ----------------
  const page4 = `
    <section class="sheet">
      ${pageHeader(3, s3.accentHex, s3.title + ' (White Corners)', s3.holdCue, s3.videoUrl)}

      <div class="goal-banner">
        <div class="goal-text">
          <h2>Goal: Bring All 4 &ldquo;Lost Dogs&rdquo; Home to Finish the White Top!</h2>
          <p>
            Hold the <strong>White Plus on TOP</strong> (the farmhouse!) with the 4 side centers as the <strong>farmers</strong>.
            Find a White corner (&ldquo;Lost Dog&rdquo;) along the <strong>bottom row (Layer 3)</strong>. Spin Bottom until the dog&apos;s side color (<strong>tail</strong>) sits under its matching <strong>farmer</strong> — then check if White points <strong>RIGHT</strong> or <strong>LEFT</strong>!
          </p>
        </div>
        <div class="goal-cube">
          ${renderIsoCubeSvg({ state: whiteLayerTop, size: 106, stageMask: 3 })}
          <span class="goal-caption">White Top + T-Sides Done!</span>
        </div>
      </div>

      <div class="case-panel" style="margin-bottom: 8px;">
        <div class="case-panel-head">
          <span class="case-num">RIGHT</span>
          <h3>Lost Dog Pointing RIGHT — Hide Right · Farmer Down · Dog Smells · Go Home!</h3>
        </div>
        <div class="case-panel-body">
          ${renderMoveStrip({
            startState: dogRight.setupState,
            moves: dogRight.demoMoves,
            labels: ['1. Hide Right', '2. Farmer Down', '3. Dog Smells', '4. Go Home!'],
            stageMask: 3,
            trackColors: ['W', dogRight.setupState[26], dogRight.setupState[29]],
            cubeSize: 84,
            cols: 5,
            includeFinal: { label: 'Dog Home!', sub: 'Locked on top' },
          })}
        </div>
      </div>

      <div class="case-panel" style="margin-bottom: 8px;">
        <div class="case-panel-head">
          <span class="case-num">LEFT</span>
          <h3>Lost Dog Pointing LEFT — Mirror! Hide Left · Farmer Down · Dog Smells · Go Home!</h3>
        </div>
        <div class="case-panel-body">
          ${renderMoveStrip({
            startState: dogLeft.setupState,
            moves: dogLeft.demoMoves,
            labels: ['1. Hide Left', '2. Farmer Down', '3. Dog Smells', '4. Go Home!'],
            stageMask: 3,
            trackColors: ['W', dogLeft.setupState[24], dogLeft.setupState[27]],
            camera: 'front-left',
            cubeSize: 84,
            cols: 5,
            includeFinal: { label: 'Dog Home!', sub: 'Locked on top' },
          })}
        </div>
      </div>

      <div class="two-col-tight" style="margin-bottom: 8px;">
        <div class="mini-rescue-card">
          <div class="mini-rescue-head">Tricky Dog #1: Hiding on the Very Bottom!</div>
          <div class="mini-rescue-row">
            ${renderIsoCubeSvg({ state: dogBottom.setupState, size: 84, stageMask: 3, highlightCubies: ['1,-1,1'], camera: 'bottom-peek' })}
            <div>
              <p>Spin Layer 3 so the bottom dog sits right under an <strong>empty top-right corner</strong>, then pop it to the side:</p>
              <div class="move-pill-inline">Right DOWN (<code>R&apos;</code>) → Bottom TWICE (<code>D2</code>) → Right UP (<code>R</code>)</div>
              <p class="small-note">Now match its tail to its farmer and rescue it!</p>
            </div>
          </div>
        </div>

        <div class="mini-rescue-card">
          <div class="mini-rescue-head">Tricky Dog #2: Stuck Twisted on Top Row!</div>
          <div class="mini-rescue-row">
            ${renderIsoCubeSvg({ state: dogStuck.setupState, size: 84, stageMask: 3, highlightCubies: ['1,1,1'], moveArrow: "R'" })}
            <div>
              <p>Hold the stuck/twisted White corner at <strong>front-right</strong>, then pop it down to Layer 3:</p>
              <div class="move-pill-inline">Right DOWN (<code>R&apos;</code>) → Bottom LEFT (<code>D&apos;</code>) → Right UP (<code>R</code>)</div>
              <p class="small-note">White Plus stays safe — now walk the dog home!</p>
            </div>
          </div>
        </div>
      </div>

      <div class="tip-strip">
        <strong>Quick Check Before Step 4!</strong> All 9 stickers on TOP should be <strong>White</strong>, and all 4 sides should have a solid matching top row + center (like an upside-down letter <strong>T</strong> on every side!).
      </div>

      ${pageFooter(4)}
    </section>
  `

  // ---------------- PAGE 5: STEP 4 — ABC'S ----------------
  const page5 = `
    <section class="sheet">
      ${pageHeader(4, s4.accentHex, s4.title + ' — The Delicious Sandwich!', s4.holdCue, s4.videoUrl)}

      <div class="setup-row-2">
        <div class="setup-card">
          ${renderIsoCubeSvg({ state: abcLeft.setupState, size: 92, stageMask: 4, highlightCubies: ['0,1,1'] })}
          <div>
            <h3>Setup: Make a Big &ldquo;T&rdquo; → Pick Your Keyword!</h3>
            <p>Hold <strong>YELLOW in Front</strong> &amp; <strong>White in Back</strong>. Find a front edge with <strong>NO Yellow</strong>. Spin Front so its top sticker matches the top center (big <strong>T</strong>). Look at its front tip color: whichever side has that center is your <strong>Keyword (LEFT or RIGHT)</strong>!</p>
          </div>
        </div>
        <div class="setup-card setup-card-alt">
          ${renderIsoCubeSvg({ state: abcStuck.setupState, size: 92, stageMask: 4, highlightCubies: ['1,1,0'] })}
          <div>
            <h3>All 4 Front Edges Have Yellow?</h3>
            <p>A middle edge is stuck in the wrong slot (like Red-Green in the Orange-Green slot!). Hold it at top-right and run <strong>ABC&apos;s RIGHT</strong> once to pop it out onto the Yellow front!</p>
          </div>
        </div>
      </div>

      <div class="case-panel" style="margin-bottom: 9px;">
        <div class="case-panel-head">
          <span class="case-num">A–E</span>
          <h3>Part 1 (Shown for Keyword = LEFT): A-Away · B-Bottom · C-Column · D-Delicious Sandwich · E-Up!</h3>
        </div>
        <div class="case-panel-body">
          ${renderMoveStrip({
            startState: abcLeft.setupState,
            moves: abcLeft.demoMoves.slice(0, 5),
            labels: ['A: Away (F)', 'B: Bottom Left', 'C: Left Down', 'D: SANDWICH!', 'E: Left Up'],
            stageMask: 4,
            trackColors: [abcLeft.setupState[7], abcLeft.setupState[19]],
            cubeSize: 84,
            cols: 5,
          })}
          <div class="mirror-bar">
            <strong>Keyword = RIGHT?</strong> Exact mirror! <strong>A:</strong> Front CCW (<code>F&apos;</code>) · <strong>B:</strong> Bottom RIGHT (<code>D</code>) · <strong>C:</strong> Right DOWN (<code>R&apos;</code>) · <strong>D:</strong> Middle Row RIGHT (<code>E</code>) · <strong>E:</strong> Right UP (<code>R</code>)
          </div>
        </div>
      </div>

      <div class="case-panel" style="margin-bottom: 9px;">
        <div class="case-panel-head">
          <span class="case-num">F</span>
          <h3>Part 2 — F: Fix Your Whites! (Reunite the Lonely White Back Into All 9 Whites)</h3>
        </div>
        <div class="case-panel-body">
          <div class="move-strip" style="grid-template-columns: repeat(6, minmax(0, 1fr));">
            <div class="move-tile">
              <div class="move-tile-top"><span class="move-badge">F1</span><span class="move-code">U</span></div>
              <div class="move-tile-cube">${renderIsoCubeSvg({ state: abcLeftAfterAE, size: 78, stageMask: 4, moveArrow: 'U' })}</div>
              <div class="move-tile-label">3 + 5 = 8!</div>
              <div class="move-tile-sub">Merge on Right</div>
            </div>
            <div class="move-tile">
              <div class="move-tile-top"><span class="move-badge">F2</span><span class="move-code">Hold</span></div>
              <div class="move-tile-cube">${renderIsoCubeSvg({ state: abcLeft8WhitesOnTop, size: 78, stageMask: 4, highlightCubies: ['0,-1,1'] })}</div>
              <div class="move-tile-label">8 Whites TOP</div>
              <div class="move-tile-sub">Gap in front</div>
            </div>
            <div class="move-tile">
              <div class="move-tile-top"><span class="move-badge">F3</span><span class="move-code">D</span></div>
              <div class="move-tile-cube">${renderIsoCubeSvg({ state: abcLeft8WhitesOnTop, size: 78, stageMask: 4, moveArrow: 'D' })}</div>
              <div class="move-tile-label">Hide Lonely</div>
              <div class="move-tile-sub">Bottom away</div>
            </div>
            <div class="move-tile">
              <div class="move-tile-top"><span class="move-badge">F4</span><span class="move-code">M</span></div>
              <div class="move-tile-cube">${renderIsoCubeSvg({ state: applyMove(abcLeft8WhitesOnTop, 'D'), size: 78, stageMask: 4, moveArrow: 'M' })}</div>
              <div class="move-tile-label">Middle Down</div>
              <div class="move-tile-sub">Green arrow!</div>
            </div>
            <div class="move-tile">
              <div class="move-tile-top"><span class="move-badge">F5</span><span class="move-code">D&apos;</span></div>
              <div class="move-tile-cube">${renderIsoCubeSvg({ state: applyMoves(abcLeft8WhitesOnTop, ['D', 'M']), size: 78, stageMask: 4, moveArrow: "D'" })}</div>
              <div class="move-tile-label">Bring Back</div>
              <div class="move-tile-sub">Bottom back</div>
            </div>
            <div class="move-tile move-tile-done">
              <div class="move-tile-top"><span class="move-badge move-badge-done">F6</span><span class="move-code">M&apos;</span></div>
              <div class="move-tile-cube">${renderIsoCubeSvg({ state: applyMoves(abcLeft8WhitesOnTop, ['D', 'M', "D'"]), size: 78, stageMask: 4, moveArrow: "M'" })}</div>
              <div class="move-tile-label">Middle UP!</div>
              <div class="move-tile-sub">All 9 Whites!</div>
            </div>
          </div>
          <div class="mirror-bar">
            <strong>For Keyword = RIGHT:</strong> Merge Whites with Top RIGHT (<code>U&apos;</code>), put 8 Whites on Top, then hide lonely White LEFT (<code>D&apos;</code>) → Middle DOWN (<code>M</code>) → Back RIGHT (<code>D</code>) → Middle UP (<code>M&apos;</code>)!
          </div>
        </div>
      </div>

      <div class="tip-strip">
        <strong>Quick Check Before Step 5!</strong> Flip the cube so <strong>Yellow is on TOP</strong> and White is on BOTTOM. All 2 bottom rows (Bottom + Middle layers) should now be <strong>100% solved on all 4 sides!</strong>
      </div>

      ${pageFooter(5)}
    </section>
  `

  // ---------------- PAGE 6: STEP 5 — THE FURRY YELLOW PLUS ----------------
  const page6 = `
    <section class="sheet">
      ${pageHeader(5, s5.accentHex, s5.title + ' — The "FUR-URF" Chant!', s5.holdCue, s5.videoUrl)}

      <div class="chant-hero" style="background: #FFFBEB; border-color: #F59E0B;">
        <div class="chant-kicker" style="color: #B45309;">SAY THIS 6-MOVE CHANT OUT LOUD!</div>
        <div class="chant-hero-line">&ldquo;F - U - R Clockwise, &nbsp; U - R - F Counter-Clockwise!&rdquo;</div>
        <div class="chant-hero-sub"><code>F &nbsp; U &nbsp; R &nbsp; U&apos; &nbsp; R&apos; &nbsp; F&apos;</code> &nbsp;·&nbsp; Bottom 2 layers stay 100% safe!</div>
      </div>

      <div class="progression-card">
        <h3>Look ONLY at the Yellow Center &amp; 4 Edges (Ignore Yellow Corners!)</h3>
        <div class="progression-row">
          <div class="prog-step">
            ${renderTopGridSvg({ size: 72, cells: [C.N, C.N, C.N, C.N, C.Y, C.N, C.N, C.N, C.N] })}
            <strong>1. Yellow Dot</strong>
            <span>Hold any side &amp; run FUR-URF!</span>
          </div>
          <div class="prog-arrow">→</div>
          <div class="prog-step">
            ${renderTopGridSvg({ size: 72, cells: [C.N, C.N, C.N, C.Y, C.Y, C.Y, C.N, C.N, C.N] })}
            <strong>2. Horizontal Bar (—)</strong>
            <span>Hold flat left-to-right (NEVER vertical!)</span>
          </div>
          <div class="prog-arrow">→</div>
          <div class="prog-step">
            ${renderTopGridSvg({ size: 72, cells: [C.N, C.Y, C.N, C.Y, C.Y, C.N, C.N, C.N, C.N] })}
            <strong>3. Boomerang (9 o&apos;clock)</strong>
            <span>Point Back &amp; Left like 9:00!</span>
          </div>
          <div class="prog-arrow">→</div>
          <div class="prog-step prog-step-done">
            ${renderTopGridSvg({ size: 72, cells: [C.N, C.Y, C.N, C.Y, C.Y, C.Y, C.N, C.Y, C.N] })}
            <strong>4. Yellow Plus (+)</strong>
            <span>Step 5 COMPLETE!</span>
          </div>
        </div>
      </div>

      <div class="case-panel">
        <div class="case-panel-head">
          <span class="case-num">6 Moves</span>
          <h3>Move-by-Move: Watch Boomerang (9 o&apos;clock) Turn Into the Yellow Plus!</h3>
        </div>
        <div class="case-panel-body">
          ${renderMoveStrip({
            startState: ypBoom.setupState,
            moves: ypBoom.demoMoves,
            labels: ['1. F Clock', '2. U Clock', '3. R Clock', '4. U\' Counter', '5. R\' Counter', '6. F\' Counter'],
            stageMask: 5,
            cubeSize: 98,
            cols: 4,
            includeFinal: { label: 'Yellow Plus!', sub: 'Ready for Step 6' },
          })}
        </div>
      </div>

      <div class="tip-strip" style="margin-top: 10px;">
        <strong>Magic Shortcut:</strong> When you hold the <strong>Horizontal Bar (—)</strong> flat left-to-right and run FUR-URF once, it lands <em>already</em> at the 9 o&apos;clock Boomerang — so just run FUR-URF a second time right away without turning Top!
      </div>

      ${pageFooter(6)}
    </section>
  `

  // ---------------- PAGE 7: STEP 6 — THE YELLOW FISH (4 OCEAN FRIENDS!) ----------------
  const page7 = `
    <section class="sheet">
      ${pageHeader(6, s6.accentHex, s6.title + ' — Meet the 4 Ocean Friends!', s6.holdCue, s6.videoUrl)}

      <div class="chant-hero" style="background: #F0FDFA; border-color: #14B8A6; margin-bottom: 9px; padding: 8px 12px;">
        <div class="chant-kicker" style="color: #0F766E;">ALTERNATE: RIGHT · TOP · RIGHT · TOP · RIGHT · TOP · RIGHT</div>
        <div class="chant-hero-line">&ldquo;Clock, Clock, Counter — Clock, Clock, FLIP, Counter!&rdquo;</div>
        <div class="chant-hero-sub"><code>R &nbsp; U &nbsp; R&apos; &nbsp; U &nbsp; R &nbsp; U2 &nbsp; R&apos;</code> &nbsp;·&nbsp; Spin ONLY Top to Match Your Ocean Friend, Then Repeat!</div>
      </div>

      <div class="ocean-grid">
        <div class="mini-shape-card mini-shape-star">
          ${renderTopGridSvg({ size: 58, cells: [C.N, C.Y, C.N, C.Y, C.Y, C.Y, C.Y, C.Y, C.N], cornerMarkers: { brBottom: C.Y } })}
          <div>
            <div class="shape-title">1. 🐟 The Fish (1 Yellow Corner)</div>
            <p>Point nose <strong>BOTTOM-LEFT</strong> (&ldquo;feed the fish!&rdquo;). See Yellow <strong>Fish Food</strong> on front-right? <strong>1×</strong> solves Yellow! (No food yet? Do it <strong>2×</strong>!)</p>
          </div>
        </div>
        <div class="mini-shape-card">
          ${renderTopGridSvg({ size: 58, cells: [C.Y, C.Y, C.Y, C.Y, C.Y, C.Y, C.N, C.Y, C.N] })}
          <div>
            <div class="shape-title">2. 🐢 The Turtle (2 Side-by-Side)</div>
            <p>Put <strong>BOTH</strong> Yellow corners in the <strong>BACK</strong> so the Turtle&apos;s head sticks out straight toward <strong>YOU</strong>, then run the 7 moves!</p>
          </div>
        </div>
        <div class="mini-shape-card">
          ${renderTopGridSvg({ size: 58, cells: [C.Y, C.Y, C.N, C.Y, C.Y, C.Y, C.N, C.Y, C.Y], cornerMarkers: { blBottom: C.Y } })}
          <div>
            <div class="shape-title">3. 🦀 The Crab (2 Diagonal)</div>
            <p>Put claws at <strong>BACK-LEFT &amp; FRONT-RIGHT</strong> with a Yellow sticker facing <strong>YOU</strong> on front-left, then run the 7 moves!</p>
          </div>
        </div>
        <div class="mini-shape-card">
          ${renderTopGridSvg({ size: 58, cells: [C.N, C.Y, C.N, C.Y, C.Y, C.Y, C.N, C.Y, C.N], cornerMarkers: { tlLeft: C.Y, blLeft: C.Y } })}
          <div>
            <div class="shape-title">4. ⭐ The Starfish / Clean Plus (0)</div>
            <p>Only the clean Yellow Plus? Put <strong>BOTH</strong> Yellow side stickers on the <strong>LEFT</strong> side (not Front!) → jumps straight to a winning Fish!</p>
          </div>
        </div>
      </div>

      <div class="case-panel">
        <div class="case-panel-head">
          <span class="case-num">7 Moves</span>
          <h3>Move-by-Move: Feed the Yellow Fish (Nose Bottom-Left + Fish Food → Solid Yellow Top!)</h3>
        </div>
        <div class="case-panel-body">
          ${renderMoveStrip({
            startState: fish1x.setupState,
            moves: fish1x.demoMoves,
            labels: ['1. Clock (R)', '2. Clock (U)', '3. Counter (R\')', '4. Clock (U)', '5. Clock (R)', '6. FLIP! (U2)', '7. Counter (R\')'],
            stageMask: 6,
            cubeSize: 82,
            cols: 4,
            includeFinal: { label: 'All Yellow!', sub: '9/9 Yellow on top' },
          })}
        </div>
      </div>

      <div class="tip-strip" style="margin-top: 8px;">
        <strong>Fish Food &amp; &ldquo;Infinite Yellow&rdquo; Tip:</strong> After each 7-move round, spin <strong>ONLY Top</strong> to match your Ocean Friend! If you ever feel stuck looping, double-check that the <strong>Starfish&apos;s 2 Yellow side stickers sit on the LEFT side</strong> (not Front!) and your bottom 2 layers are still solved.
      </div>

      ${pageFooter(7)}
    </section>
  `

  // ---------------- PAGE 8: STEP 7 — THUMBS UP CORNERS ----------------
  const page8 = `
    <section class="sheet">
      ${pageHeader(7, s7.accentHex, s7.title + ' — Match All 4 Corner Pairs!', s7.holdCue, s7.videoUrl)}

      <div class="setup-row-2">
        <div class="setup-card">
          ${renderTopGridSvg({
            size: 74,
            cells: Array(9).fill(C.Y),
            cornerMarkers: { tlTop: C.B, trTop: C.B, blBottom: C.G, brBottom: C.O, blLeft: C.R, brRight: C.G },
          })}
          <div>
            <h3>Setup: Matching Corners (&ldquo;Headlights&rdquo;) in BACK!</h3>
            <p>Look around the top row of all 4 sides for <strong>2 matching corners</strong> (same color on left &amp; right). Spin Top to match them to their side, put that side in the <strong>BACK</strong>, and rest your <strong>LEFT THUMB</strong> on the top-left of Yellow!</p>
          </div>
        </div>
        <div class="setup-card setup-card-alt">
          ${renderTopGridSvg({
            size: 74,
            cells: Array(9).fill(C.Y),
            cornerMarkers: { tlTop: C.B, trTop: C.R, blBottom: C.G, brBottom: C.O },
          })}
          <div>
            <h3>No Side Has Matching Corners Yet?</h3>
            <p>No worries! Run Mario&apos;s Bob-omb story <strong>ONCE</strong> from anywhere — it instantly creates 1 matching corner pair! Put that new pair in the <strong>BACK</strong> and run the story one more time!</p>
          </div>
        </div>
      </div>

      <div class="chant-hero" style="background: #EFF6FF; border-color: #3B82F6; margin-bottom: 9px;">
        <div class="chant-kicker" style="color: #1D4ED8;">MARIO&apos;S BOB-OMB WARP PIPE (LEFT THUMB TOP-LEFT · WATCH RIGHT SIDE OF FRONT!)</div>
        <div class="chant-hero-line" style="font-size: 13.5px;">&ldquo;Mario down, Luigi down, Toad down — Bob-omb BOOM! Mario up, Luigi up — wait, Toad! Mario back down! Fix boom, flip pipe!&rdquo;</div>
        <div class="chant-hero-sub"><code>R&apos; &nbsp; F &nbsp; R&apos; &nbsp; B2 &nbsp; R &nbsp; F&apos; &nbsp; R&apos; &nbsp; B2 &nbsp; R2</code></div>
      </div>

      <div class="case-panel" style="margin-bottom: 10px;">
        <div class="case-panel-head">
          <span class="case-num">9 Moves</span>
          <h3>Move-by-Move: Mario, Luigi &amp; Toad Snap All 4 Corner Pairs Into Place!</h3>
        </div>
        <div class="case-panel-body">
          ${renderMoveStrip({
            startState: thumbsOne.setupState,
            moves: thumbsOne.demoMoves,
            labels: [
              '1. Mario ↓ (R\')',
              '2. Luigi ↓ (F)',
              '3. Toad ↓ (R\')',
              '4. Bob-omb! (B2)',
              '5. Mario ↑ (R)',
              '6. Luigi ↑ (F\')',
              '7. Save Toad! (R\')',
              '8. Fix Boom (B2)',
              '9. Flip Pipe! (R2)',
            ],
            stageMask: null,
            cubeSize: 82,
            cols: 5,
            includeFinal: { label: 'All 4 Pairs!', sub: 'Ready for Step 8' },
          })}
        </div>
      </div>

      <div class="tip-strip">
        <strong>Front Pipe Tip &amp; Finale Check!</strong> For <strong>Luigi</strong> (<code>F</code>/<code>F&apos;</code>), watch the <strong>right side</strong> of Front: clockwise drops it <strong>DOWN</strong>, counter-clockwise lifts it <strong>UP</strong>! When done, spin Top to match all 4 corner pairs and put any completely solved side in the <strong>BACK</strong> for Step 8!
      </div>

      ${pageFooter(8)}
    </section>
  `

  // ---------------- PAGE 9: STEP 8 — OLIVER'S FINAL BATTLE (NI NO KUNI!) ----------------
  const page9 = `
    <section class="sheet">
      ${pageHeader(8, s8.accentHex, s8.title + ' — Ni no Kuni Grand Finale! 🏆', s8.holdCue, s8.videoUrl)}

      <div class="setup-row-2">
        <div class="setup-card">
          ${renderTopGridSvg({
            size: 70,
            cells: Array(9).fill(C.Y),
            edgeMarkers: { top: C.B, right: C.G, bottom: C.R, left: C.O },
            cornerMarkers: {
              tlTop: C.B, trTop: C.B, blBottom: C.G, brBottom: C.G,
              tlLeft: C.R, blLeft: C.R, trRight: C.O, brRight: C.O,
            },
          })}
          <div>
            <h3>Setup: Put Ding Dong Dell in the BACK!</h3>
            <p>Spin Top so all 4 corner pairs match their centers. Put the ONE <strong>completely solved side</strong> in the <strong>BACK</strong> (safe behind you!) and keep <strong>Yellow on TOP</strong> like Drippy&apos;s lantern!</p>
          </div>
        </div>
        <div class="setup-card setup-card-alt">
          ${renderTopGridSvg({
            size: 70,
            cells: Array(9).fill(C.Y),
            edgeMarkers: { top: C.G, right: C.R, bottom: C.B, left: C.O },
            cornerMarkers: {
              tlTop: C.B, trTop: C.B, blBottom: C.G, brBottom: C.G,
              tlLeft: C.R, blLeft: C.R, trRight: C.O, brRight: C.O,
            },
          })}
          <div>
            <h3>No Solved Side Yet? (Or Boss Phase 2!)</h3>
            <p><strong>0 solved sides?</strong> Cast Oliver&apos;s spell <strong>ONCE</strong> from anywhere to build 1 solved side, then put it in the BACK! <strong>Not solved after Try #1?</strong> Boss Phase 2 — keep it in BACK &amp; cast once more!</p>
          </div>
        </div>
      </div>

      <div class="chant-hero" style="background: #FEF2F2; border-color: #EF4444; margin-bottom: 8px; padding: 8px 12px;">
        <div class="chant-kicker" style="color: #B91C1C;">ONLY ALTERNATE RIGHT · TOP · RIGHT · TOP... STARTING WITH OLIVER&apos;S GATEWAY FLIP!</div>
        <div class="chant-hero-line" style="font-size: 13px;">&ldquo;Gateway FLIP! 3 Golden Glims (1-2-3)! Mitey&apos;s 5-Hit COUNTER-Attack (1-2-3-4-5)! Cast Fireball, close the Gateway!&rdquo;</div>
        <div class="chant-hero-sub"><code>R2 &nbsp;·&nbsp; U R U &nbsp;·&nbsp; R&apos; U&apos; R&apos; U&apos; R&apos; &nbsp;·&nbsp; U R&apos;</code> &nbsp; (Flip · 3 Clocks · 5 Counters · Clock, Counter)</div>
      </div>

      <div class="case-panel" style="margin-bottom: 9px;">
        <div class="case-panel-head">
          <span class="case-num">11 Moves</span>
          <h3>Move-by-Move: Oliver&apos;s Gateway, 3 Glims, Mitey&apos;s 5-Hit Counter &amp; Fireball!</h3>
        </div>
        <div class="case-panel-body">
          ${renderMoveStrip({
            startState: finish1x.setupState,
            moves: finish1x.demoMoves,
            labels: [
              '1. Gateway! (R2)',
              '2. Glim #1 (U)',
              '3. Glim #2 (R)',
              '4. Glim #3 (U)',
              '5. Counter 1',
              '6. Counter 2',
              '7. Counter 3',
              '8. Counter 4',
              '9. Counter 5',
              '10. Fireball!',
              '11. Close Gate!',
            ],
            stageMask: null,
            cubeSize: 75,
            cols: 6,
            includeFinal: { label: 'SOLVED! 🏆', sub: 'Battle Won!' },
          })}
        </div>
      </div>

      <div class="tip-strip" style="margin-bottom: 8px;">
        <strong>Ni no Kuni Battle Trick:</strong> <strong>1. Gateway FLIP</strong> (Right 180°) → <strong>2. Drippy&apos;s 3 Golden Glims</strong> (Clock 1-2-3: Top, Right, Top) → <strong>3. Mitey&apos;s 5-Hit COUNTER-Attack</strong> (5 Counter-clockwise hits, starts &amp; ends Right DOWN!) → <strong>4. Cast Fireball &amp; Close Gate</strong> (Top Left, Right Down)!
      </div>

      <div class="cert-card">
        <div class="cert-badge">🏆 OFFICIAL CUBE MASTER!</div>
        <div class="cert-body">
          <div class="cert-title">I Solved the 3×3 Rubik&apos;s Cube All By Myself!</div>
          <div class="cert-fields">
            <span>Cube Master: <span class="cert-line cert-line-lg"></span></span>
            <span>Date: <span class="cert-line"></span></span>
            <span>Best Time: <span class="cert-line cert-line-sm"></span></span>
          </div>
        </div>
      </div>

      ${pageFooter(9)}
    </section>
  `

  // ---------------- PAGE 10: ONE-PAGE POCKET CHEAT SHEET ----------------
  const cheatCards = [
    {
      step: 1,
      accent: s1.accentHex,
      title: '1. The Daisy',
      hold: 'Yellow House on TOP',
      icon: renderTopGridSvg({ size: 56, cells: [C.N, C.W, C.N, C.W, C.Y, C.W, C.N, C.W, C.N] }),
      lines: [
        'Park 4 White edge "Cars" around the Yellow center.',
        'Ignore White corners! Always open a free top spot first.',
        'Road → Drive UP · Bottom → Flip 180° · Median → Front, open, UP.',
      ],
      chant: 'Rule: No Car Crashes — Open Top Spot First!',
    },
    {
      step: 2,
      accent: s2.accentHex,
      title: '2. The White Plus',
      hold: '4-Petal Daisy on TOP',
      icon: renderTopGridSvg({ size: 56, cells: [C.N, C.W, C.N, C.W, C.Y, C.W, C.N, C.W, C.N], edgeMarkers: { top: C.B, right: C.O, bottom: C.G, left: C.R } }),
      lines: [
        'Spin ONLY Top to match each petal tip to its side center.',
        'Flip that Front face TWICE (180°) down to the bottom.',
        'Repeat all 4 petals → flip whole cube over (White Plus on TOP!).',
      ],
      chant: 'Chant: "Match the Tip, Then Double Flip (F2)!"',
    },
    {
      step: 3,
      accent: s3.accentHex,
      title: '3. Find the Lost Dogs',
      hold: 'White Plus on TOP',
      icon: renderTopGridSvg({ size: 56, cells: [C.W, C.W, C.W, C.W, C.W, C.W, C.W, C.W, C.N], cornerMarkers: { brRight: C.W, brBottom: C.G } }),
      lines: [
        'Spin Bottom so the dog tail sits right under its matching farmer.',
        'Pointing RIGHT: Hide Right · Farmer Down · Dog Smells · Home.',
        'Pointing LEFT: Mirror! Hide Left · Farmer Down · Back · Home.',
      ],
      chant: "RIGHT: D F D' F'   ·   LEFT: D' F' D F",
    },
    {
      step: 4,
      accent: s4.accentHex,
      title: "4. ABC's (Middle Layer)",
      hold: 'Yellow FRONT · White BACK',
      icon: renderTopGridSvg({ size: 56, cells: [C.N, C.R, C.N, C.N, C.Y, C.N, C.N, C.N, C.N], edgeMarkers: { top: C.B, left: C.R } }),
      lines: [
        'Make big "T" on top → front tip color = Keyword (LEFT or RIGHT).',
        'A: Away · B: Bottom · C: Column Down · D: Delicious Sandwich · E: Up.',
        'F: Fix Whites (3+5=8 on top → hide lonely → M down → back → M up).',
      ],
      chant: 'A-Away · B-Bottom · C-Col · D-Sandwich · E-Up · F-Fix!',
    },
    {
      step: 5,
      accent: s5.accentHex,
      title: '5. Furry Yellow Plus',
      hold: 'Yellow on TOP (ignore corners)',
      icon: renderTopGridSvg({ size: 56, cells: [C.N, C.Y, C.N, C.Y, C.Y, C.N, C.N, C.N, C.N] }),
      lines: [
        'Progresses: Dot → Flat Bar (—) → Boomerang (9 o\'clock) → Plus (+).',
        'Hold Bar flat left-to-right (never vertical!) and Boomerang at 9:00.',
        'Bottom 2 layers stay 100% safe every time!',
      ],
      chant: "FUR-URF: F  U  R  U'  R'  F'",
    },
    {
      step: 6,
      accent: s6.accentHex,
      title: '6. The Yellow Fish',
      hold: 'Yellow on TOP · Match Ocean Friend!',
      icon: renderTopGridSvg({ size: 56, cells: [C.N, C.Y, C.N, C.Y, C.Y, C.Y, C.Y, C.Y, C.N], cornerMarkers: { brBottom: C.Y } }),
      lines: [
        '🐟 Fish (1): Nose BOTTOM-LEFT (+ Fish Food front-right = 1× win!).',
        '🐢 Turtle (2 adj): Both in BACK · 🦀 Crab (2 diag): Yellow facing YOU.',
        '⭐ Starfish (0): 2 Yellows on LEFT! Alternate Right & Top (R, U...).',
      ],
      chant: "Clock, Clock, Counter — Clock, Clock, FLIP, Counter (R U R' U R U2 R')",
    },
    {
      step: 7,
      accent: s7.accentHex,
      title: "7. Mario's Pipe",
      hold: 'Yellow TOP · Pair in BACK · Left Thumb TL',
      icon: renderTopGridSvg({ size: 56, cells: Array(9).fill(C.Y), cornerMarkers: { tlTop: C.B, trTop: C.B, blBottom: C.G, brBottom: C.O } }),
      lines: [
        'Put matching corner pair in BACK (0 pairs? Run once first!).',
        'Left Thumb on top-left; Luigi (F/F\') watches right side of Front ↓/↑.',
        'Result: All 4 sides get matching corner pairs!',
      ],
      chant: "Mario ↓, Luigi ↓, Toad ↓ — Bob-omb BOOM (B2)! Mario ↑, Luigi ↑ — Save Toad ↓! Fix boom (B2), flip pipe (R2)!",
    },
    {
      step: 8,
      accent: s8.accentHex,
      title: "8. Oliver's Final Battle 🏆",
      hold: 'Yellow TOP (Lantern) · Solved Side in BACK',
      icon: renderTopGridSvg({ size: 56, cells: Array(9).fill(C.Y), edgeMarkers: { top: C.B, right: C.G, bottom: C.R, left: C.O }, cornerMarkers: { tlTop: C.B, trTop: C.B, blBottom: C.G, brBottom: C.G, tlLeft: C.R, blLeft: C.R, trRight: C.O, brRight: C.O } }),
      lines: [
        'Put Ding Dong Dell (solved side) in BACK (0 solved? Cast once!).',
        'Alternate Right & Top starting with Gateway FLIP (R2, 180°).',
        'Cast 1× or 2× (Boss Phase 2!) → Victory, 100% SOLVED!',
      ],
      chant: "Gateway FLIP (R2)! 3 Glims (U R U)! Mitey's 5-Hit Counter (R' U' R' U' R')! Fireball (U), Close Gate (R')!",
    },
  ]

  const page10 = `
    <section class="sheet sheet-last">
      <div class="cheat-banner">
        <div>
          <div class="cover-kicker" style="color: #0284C7;">ONE-PAGE POCKET CHEAT SHEET · TAPE TO YOUR DESK!</div>
          <h1 style="font-size: 22px; margin: 2px 0 0;">All 8 EasiestSolve Steps on One Page</h1>
        </div>
        <div class="cheat-trophy">🏆 Cube Buddy</div>
      </div>

      <div class="cheat-grid">
        ${cheatCards
          .map(
            (card) => `
          <div class="cheat-card" style="border-top-color: ${card.accent};">
            <div class="cheat-card-top">
              <div>
                <h2 style="color: ${card.accent};">${escapeHtml(card.title)}</h2>
                <div class="cheat-hold">${escapeHtml(card.hold)}</div>
              </div>
              ${card.icon}
            </div>
            <ul class="cheat-ul">
              ${card.lines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}
            </ul>
            <div class="cheat-chant">${escapeHtml(card.chant)}</div>
          </div>
        `,
          )
          .join('')}
      </div>

      <div class="tip-strip" style="margin-top: 10px; justify-content: space-between; display: flex; align-items: center;">
        <span><strong>Interactive 3D Coach &amp; Camera Helper:</strong> yoyocode007.github.io/rubiks-cube-coach/</span>
        <span><strong>Videos:</strong> easiestsolve.com</span>
      </div>

      ${pageFooter(10)}
    </section>
  `

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Cube Buddy — 8-Step EasiestSolve Illustrated Printable Guide</title>
<style>
  @page {
    size: letter portrait;
    margin: 0;
  }
  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  html, body {
    margin: 0;
    padding: 0;
    background: #FFFFFF;
    color: #0F172A;
    font-family: "SF Pro Rounded", "Avenir Next", "Segoe UI", system-ui, -apple-system, sans-serif;
  }
  a { color: #0284C7; text-decoration: none; font-weight: 700; }
  code {
    font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
    background: #F1F5F9;
    padding: 1px 5px;
    border-radius: 4px;
    font-size: 1em;
    font-weight: 900;
    color: #0F172A;
  }
  .sheet {
    width: 8.5in;
    height: 11in;
    padding: 0.4in 0.44in 0.34in;
    display: flex;
    flex-direction: column;
    position: relative;
    overflow: hidden;
    background: #FFFFFF;
    page-break-after: always;
    break-after: page;
  }
  .sheet-last {
    page-break-after: auto;
    break-after: auto;
  }

  /* Cover */
  .cover-hero {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    padding: 18px 20px;
    border-radius: 18px;
    background: linear-gradient(135deg, #F0F9FF 0%, #FEFCE8 55%, #FFF7ED 100%);
    border: 2.5px solid #38BDF8;
    margin-bottom: 14px;
  }
  .cover-kicker {
    font-size: 10.5px;
    font-weight: 900;
    letter-spacing: 0.08em;
    color: #0369A1;
  }
  .cover-title {
    font-size: 29px;
    line-height: 1.1;
    font-weight: 900;
    margin: 6px 0 8px;
    color: #0F172A;
  }
  .cover-sub {
    font-size: 12.5px;
    line-height: 1.42;
    color: #334155;
    margin: 0 0 8px;
    font-weight: 600;
  }
  .cover-links {
    display: flex;
    gap: 8px;
    font-size: 11px;
    color: #475569;
    font-weight: 700;
  }
  .cover-cube-wrap { flex-shrink: 0; }

  .two-col-tight {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-bottom: 12px;
  }
  .info-card {
    border: 2px solid #E2E8F0;
    border-radius: 14px;
    padding: 11px 13px;
    background: #F8FAFC;
  }
  .info-card h2 {
    font-size: 13.5px;
    font-weight: 900;
    margin: 0 0 8px;
    color: #0F172A;
  }
  .pieces-row {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
    text-align: center;
  }
  .piece-mini {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
  }
  .piece-mini strong { font-size: 10px; font-weight: 900; color: #0F172A; }
  .piece-mini span { font-size: 9.4px; line-height: 1.25; color: #475569; font-weight: 600; }

  .legend-list {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 5px;
    font-size: 10.6px;
    line-height: 1.32;
    color: #334155;
  }
  .dot {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 99px;
    margin-right: 6px;
    vertical-align: -1px;
  }
  .dot-amber { background: #F59E0B; }
  .dot-emerald { background: #10B981; }
  .dot-sky { background: #0EA5E9; }
  .badge-180 {
    display: inline-block;
    background: #0F172A;
    color: #FDE047;
    font-size: 9px;
    font-weight: 900;
    padding: 1px 5px;
    border-radius: 6px;
    margin-right: 5px;
  }

  .roadmap-box {
    border: 2px solid #E2E8F0;
    border-radius: 16px;
    padding: 12px 14px;
    background: #FFFFFF;
    margin-bottom: 12px;
  }
  .roadmap-box h2 {
    font-size: 14px;
    font-weight: 900;
    margin: 0 0 10px;
  }
  .roadmap-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
  }
  .roadmap-item {
    border: 1.5px solid #E2E8F0;
    border-top-width: 4px;
    border-radius: 11px;
    padding: 8px 9px;
    background: #F8FAFC;
  }
  .roadmap-item-head {
    display: flex;
    align-items: center;
    gap: 5px;
    margin-bottom: 3px;
  }
  .checkbox-sq {
    width: 12px;
    height: 12px;
    border: 2px solid #64748B;
    border-radius: 3px;
    background: #FFFFFF;
    display: inline-block;
  }
  .rm-step { font-size: 10px; font-weight: 900; text-transform: uppercase; }
  .rm-page { margin-left: auto; font-size: 9.5px; font-weight: 800; color: #64748B; }
  .rm-title { font-size: 12px; font-weight: 900; color: #0F172A; margin-bottom: 2px; }
  .rm-goal { font-size: 9.6px; line-height: 1.28; color: #475569; font-weight: 600; }

  /* Step Pages */
  .step-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    border-left: 6px solid #0EA5E9;
    padding: 6px 12px;
    background: #F8FAFC;
    border-radius: 0 12px 12px 0;
    margin-bottom: 10px;
  }
  .step-pill-tag {
    display: inline-block;
    color: #FFFFFF;
    font-size: 9.5px;
    font-weight: 900;
    letter-spacing: 0.06em;
    padding: 2px 8px;
    border-radius: 99px;
    margin-bottom: 2px;
  }
  .step-header h1 {
    font-size: 19px;
    font-weight: 900;
    margin: 0;
    line-height: 1.15;
  }
  .step-header-right {
    text-align: right;
    flex-shrink: 0;
    max-width: 44%;
  }
  .hold-box {
    display: inline-block;
    background: #FEF3C7;
    border: 1.5px solid #FCD34D;
    color: #78350F;
    font-size: 10px;
    font-weight: 800;
    padding: 3px 8px;
    border-radius: 8px;
    margin-bottom: 3px;
  }
  .video-tag {
    font-size: 9.8px;
    font-weight: 700;
    color: #475569;
  }

  .goal-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 10px 14px;
    border-radius: 14px;
    border: 2px solid #E2E8F0;
    background: #FFFDF7;
    margin-bottom: 10px;
  }
  .goal-text h2 { font-size: 14px; font-weight: 900; margin: 0 0 4px; color: #0F172A; }
  .goal-text p { font-size: 11.2px; line-height: 1.4; color: #334155; margin: 0; font-weight: 600; }
  .goal-cube {
    display: flex;
    flex-direction: column;
    align-items: center;
    flex-shrink: 0;
  }
  .goal-caption { font-size: 9.5px; font-weight: 800; color: #0F172A; margin-top: 2px; }

  .case-stack {
    display: flex;
    flex-direction: column;
    gap: 9px;
  }
  .case-panel {
    border: 2px solid #E2E8F0;
    border-radius: 14px;
    overflow: hidden;
    background: #FFFFFF;
  }
  .case-panel-head {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 11px;
    background: #F1F5F9;
    border-bottom: 1.5px solid #E2E8F0;
  }
  .case-num {
    background: #0F172A;
    color: #FFFFFF;
    font-size: 9.5px;
    font-weight: 900;
    padding: 2px 7px;
    border-radius: 99px;
    flex-shrink: 0;
  }
  .case-panel-head h3 {
    font-size: 12px;
    font-weight: 900;
    margin: 0;
    color: #0F172A;
  }
  .case-panel-body {
    padding: 8px 10px;
  }
  .case-desc {
    font-size: 10.6px;
    line-height: 1.35;
    color: #334155;
    margin: 0 0 7px;
    font-weight: 600;
  }

  .move-strip {
    display: grid;
    gap: 7px;
  }
  .move-tile {
    border: 1.5px solid #CBD5E1;
    border-radius: 11px;
    padding: 5px 5px 6px;
    background: #F8FAFC;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
  }
  .move-tile-done {
    background: #F0FDF4;
    border-color: #4ADE80;
  }
  .move-tile-top {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 2px;
  }
  .move-badge {
    background: #0284C7;
    color: #FFFFFF;
    font-size: 9px;
    font-weight: 900;
    padding: 1px 6px;
    border-radius: 99px;
  }
  .move-badge-done { background: #16A34A; }
  .move-code {
    font-family: ui-monospace, "SF Mono", Menlo, monospace;
    font-size: 10.5px;
    font-weight: 900;
    color: #0F172A;
    background: #E2E8F0;
    padding: 0.5px 5px;
    border-radius: 5px;
    line-height: 1.3;
  }
  .move-tile-cube {
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .move-tile-label {
    font-size: 10px;
    font-weight: 900;
    color: #0F172A;
    line-height: 1.18;
    margin-top: 2px;
  }
  .move-tile-sub {
    font-size: 8.8px;
    font-weight: 700;
    color: #475569;
    line-height: 1.15;
  }

  .checklist-card, .chant-card {
    border: 2px solid #E2E8F0;
    border-radius: 14px;
    padding: 11px 13px;
    background: #F8FAFC;
  }
  .checklist-card h3 { font-size: 12.5px; font-weight: 900; margin: 0 0 6px; }
  .check-ul {
    margin: 0;
    padding-left: 16px;
    font-size: 10.8px;
    line-height: 1.42;
    color: #334155;
    font-weight: 600;
  }
  .check-ul li { margin-bottom: 4px; }
  .chant-kicker { font-size: 9.5px; font-weight: 900; letter-spacing: 0.06em; }
  .chant-big { font-size: 18px; font-weight: 900; line-height: 1.2; margin: 4px 0 6px; }
  .chant-note { font-size: 10.4px; line-height: 1.35; color: #334155; margin: 0; font-weight: 600; }

  .mini-rescue-card {
    border: 2px solid #CBD5E1;
    border-radius: 13px;
    padding: 8px 10px;
    background: #FFFBEB;
  }
  .mini-rescue-head { font-size: 11.2px; font-weight: 900; color: #92400E; margin-bottom: 5px; }
  .mini-rescue-row { display: flex; align-items: center; gap: 8px; }
  .mini-rescue-row p { font-size: 9.8px; line-height: 1.32; color: #334155; margin: 0 0 4px; font-weight: 600; }
  .move-pill-inline {
    background: #FFFFFF;
    border: 1.5px solid #FCD34D;
    border-radius: 8px;
    padding: 4px 7px;
    font-size: 9.8px;
    font-weight: 800;
    color: #0F172A;
    margin-bottom: 4px;
  }
  .small-note { font-size: 9.2px !important; color: #64748B !important; margin: 0 !important; }

  .setup-row-2 {
    display: grid;
    grid-template-columns: 1.15fr 1fr;
    gap: 10px;
    margin-bottom: 9px;
  }
  .setup-card {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 13px;
    border: 2px solid #BAE6FD;
    background: #F0F9FF;
  }
  .setup-card-alt {
    border-color: #FED7AA;
    background: #FFF7ED;
  }
  .setup-card h3 { font-size: 11.5px; font-weight: 900; margin: 0 0 3px; color: #0F172A; }
  .setup-card p { font-size: 9.8px; line-height: 1.32; color: #334155; margin: 0; font-weight: 600; }

  .mirror-bar {
    margin-top: 7px;
    padding: 6px 9px;
    border-radius: 9px;
    background: #FEF3C7;
    border: 1.5px solid #FDE68A;
    font-size: 9.8px;
    line-height: 1.32;
    color: #78350F;
    font-weight: 700;
  }

  .chant-hero {
    border: 2.5px solid #F59E0B;
    border-radius: 14px;
    padding: 9px 14px;
    text-align: center;
    margin-bottom: 10px;
  }
  .chant-hero-line {
    font-size: 17px;
    font-weight: 900;
    color: #0F172A;
    margin: 3px 0;
  }
  .chant-hero-sub {
    font-size: 10.5px;
    font-weight: 700;
    color: #475569;
  }

  .progression-card {
    border: 2px solid #E2E8F0;
    border-radius: 14px;
    padding: 9px 12px;
    background: #F8FAFC;
    margin-bottom: 10px;
  }
  .progression-card h3 { font-size: 12px; font-weight: 900; margin: 0 0 8px; text-align: center; }
  .progression-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .prog-step {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    padding: 7px 6px;
    border-radius: 11px;
    background: #FFFFFF;
    border: 1.5px solid #CBD5E1;
  }
  .prog-step-done { background: #F0FDF4; border-color: #4ADE80; }
  .prog-step strong { font-size: 10.4px; font-weight: 900; margin-top: 4px; }
  .prog-step span { font-size: 9px; line-height: 1.25; color: #475569; font-weight: 600; margin-top: 2px; }
  .prog-arrow { font-size: 18px; font-weight: 900; color: #F59E0B; }

  .three-col-cases {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
    margin-bottom: 10px;
  }
  .ocean-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
    margin-bottom: 9px;
  }
  .mini-shape-card {
    display: flex;
    align-items: center;
    gap: 8px;
    border: 2px solid #E2E8F0;
    border-radius: 13px;
    padding: 8px 9px;
    background: #F8FAFC;
  }
  .mini-shape-star {
    border-color: #14B8A6;
    background: #F0FDFA;
  }
  .mini-shape-card .shape-title { font-size: 10.6px; font-weight: 900; color: #0F172A; margin-bottom: 3px; }
  .mini-shape-card p { font-size: 9.4px; line-height: 1.32; color: #334155; margin: 0; font-weight: 600; }

  svg { flex-shrink: 0; }

  .practice-routine-box {
    border: 2px solid #BAE6FD;
    border-radius: 15px;
    padding: 11px 14px;
    background: #F0F9FF;
    margin-bottom: 11px;
  }
  .practice-routine-box h2 {
    font-size: 13.5px;
    font-weight: 900;
    margin: 0 0 8px;
    color: #0369A1;
  }
  .routine-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
  }
  .routine-item {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    background: #FFFFFF;
    border: 1.5px solid #E0F2FE;
    border-radius: 11px;
    padding: 8px 9px;
  }
  .routine-num {
    width: 22px;
    height: 22px;
    border-radius: 99px;
    background: #0284C7;
    color: #FFFFFF;
    font-size: 11px;
    font-weight: 900;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .routine-title { font-size: 10.6px; font-weight: 900; color: #0F172A; margin-bottom: 2px; }
  .routine-desc { font-size: 9.5px; line-height: 1.32; color: #334155; font-weight: 600; }

  .oops-card {
    padding: 9px 13px;
    border-radius: 12px;
    background: #FFF7ED;
    border: 1.5px solid #FDBA74;
    font-size: 10.4px;
    line-height: 1.38;
    color: #7C2D12;
    font-weight: 600;
  }

  .cert-card {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 11px 15px;
    border-radius: 14px;
    background: linear-gradient(135deg, #FEFCE8 0%, #FFF7ED 100%);
    border: 2.5px dashed #F59E0B;
  }
  .cert-badge {
    background: #F59E0B;
    color: #FFFFFF;
    font-size: 11px;
    font-weight: 900;
    padding: 8px 12px;
    border-radius: 11px;
    white-space: nowrap;
    flex-shrink: 0;
  }
  .cert-body { flex: 1; }
  .cert-title { font-size: 12.5px; font-weight: 900; color: #0F172A; margin-bottom: 8px; }
  .cert-fields {
    display: flex;
    align-items: baseline;
    flex-wrap: nowrap;
    gap: 12px;
    font-size: 10px;
    font-weight: 800;
    color: #334155;
  }
  .cert-fields > span { white-space: nowrap; }
  .cert-line {
    display: inline-block;
    width: 68px;
    border-bottom: 1.8px solid #64748B;
    margin-left: 4px;
  }
  .cert-line-lg { width: 122px; }
  .cert-line-sm { width: 54px; }

  /* Page 10 Cheat Sheet */
  .cheat-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 13px;
    border-radius: 13px;
    background: linear-gradient(135deg, #F0F9FF 0%, #FEFCE8 100%);
    border: 2px solid #38BDF8;
    margin-bottom: 8px;
  }
  .cheat-trophy {
    font-size: 13.5px;
    font-weight: 900;
    background: #FFFFFF;
    border: 2px solid #FACC15;
    padding: 5px 11px;
    border-radius: 10px;
    color: #854D0E;
  }
  .cheat-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 7px;
    flex: 1;
  }
  .cheat-card {
    border: 1.5px solid #CBD5E1;
    border-top-width: 4px;
    border-radius: 11px;
    padding: 7px 10px;
    background: #F8FAFC;
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    gap: 4px;
  }
  .cheat-card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .cheat-card h2 { font-size: 13px; font-weight: 900; margin: 0 0 1px; }
  .cheat-hold { font-size: 9.5px; font-weight: 800; color: #475569; }
  .cheat-ul {
    margin: 0;
    padding-left: 14px;
    font-size: 9.6px;
    line-height: 1.32;
    color: #1E293B;
    font-weight: 600;
  }
  .cheat-ul li { margin-bottom: 2px; }
  .cheat-chant {
    margin-top: auto;
    padding: 4px 7px;
    border-radius: 7px;
    background: #FFFFFF;
    border: 1.5px solid #CBD5E1;
    font-size: 9.1px;
    font-weight: 900;
    color: #0F172A;
    text-align: center;
  }

  .tip-strip {
    padding: 8px 12px;
    border-radius: 11px;
    background: #FEF9E7;
    border: 1.5px solid #FDE68A;
    font-size: 10.2px;
    line-height: 1.35;
    color: #78350F;
    font-weight: 600;
  }

  .page-footer {
    margin-top: auto;
    padding-top: 8px;
    border-top: 1.5px solid #E2E8F0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 9.5px;
    color: #64748B;
    font-weight: 700;
  }
</style>
</head>
<body>
${page1}
${page2}
${page3}
${page4}
${page5}
${page6}
${page7}
${page8}
${page9}
${page10}
</body>
</html>`
}

function main(): void {
  mkdirSync(dirname(OUT_PDF), { recursive: true })
  mkdirSync(SCRATCH_DIR, { recursive: true })

  const html = buildHtml()
  writeFileSync(OUT_HTML, html, 'utf8')

  // Render US Letter PDF + inspect exact per-page overflow & render PNG previews via Playwright Chromium!
  const pyScript = `
import json, os, sys
from playwright.sync_api import sync_playwright

html_path = sys.argv[1]
pdf_path = sys.argv[2]
preview_dir = sys.argv[3]
os.makedirs(preview_dir, exist_ok=True)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 816, "height": 1056}, device_scale_factor=2)
    page.goto("file://" + html_path, wait_until="networkidle")
    page.emulate_media(media="print")

    # Verify EVERY .sheet fits cleanly inside its 8.5x11in frame with zero overflow!
    sheets = page.locator("section.sheet")
    count = sheets.count()
    overflows = []
    for i in range(count):
        el = sheets.nth(i)
        metrics = el.evaluate("e => ({ sh: e.scrollHeight, ch: e.clientHeight, sw: e.scrollWidth, cw: e.clientWidth })")
        if metrics["sh"] > metrics["ch"] + 3 or metrics["sw"] > metrics["cw"] + 3:
            overflows.append({"page": i + 1, **metrics})
        el.screenshot(path=os.path.join(preview_dir, f"page-{i+1:02d}.png"))

    page.pdf(
        path=pdf_path,
        format="Letter",
        print_background=True,
        margin={"top": "0in", "right": "0in", "bottom": "0in", "left": "0in"},
        prefer_css_page_size=True,
    )
    browser.close()
    print(json.dumps({"sheets": count, "overflows": overflows}))
`

  const out = execFileSync('python3', ['-c', pyScript, OUT_HTML, OUT_PDF, SCRATCH_DIR], {
    encoding: 'utf8',
  })
  const report = JSON.parse(out.trim()) as { sheets: number; overflows: unknown[] }
  const pdfBytes = statSync(OUT_PDF).size
  console.log(`Generated ${OUT_PDF} (${(pdfBytes / 1024).toFixed(1)} KB), sheets=${report.sheets}`)
  if (report.overflows.length > 0) {
    console.error('OVERFLOW DETECTED:', JSON.stringify(report.overflows, null, 2))
    process.exitCode = 1
  }
}

main()
