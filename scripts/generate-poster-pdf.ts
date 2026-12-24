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
import { CURRICULUM_STAGES, getStageLesson } from '../src/data/curriculum'

const __dirname = dirname(fileURLToPath(import.meta.url))
const candidateRoot = resolve(__dirname, '..')
const ROOT =
  process.env.GUIDE_REPO_ROOT ||
  (existsSync(join(candidateRoot, 'package.json')) ? candidateRoot : process.cwd())
const OUT_PDF = join(ROOT, 'public', 'guides', 'cube-buddy-8-step-poster-18x24.pdf')
const SCRATCH_DIR = process.env.POSTER_SCRATCH_DIR || join(ROOT, '.poster-build-tmp')
const OUT_HTML = join(SCRATCH_DIR, 'cube-buddy-8-step-poster-18x24.html')

// Bright, vivid print-safe Rubik's sticker colors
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
 * Pure vector orthographic 3D isometric Rubik's Cube SVG generator (infinite resolution for large-format posters!).
 */
function renderIsoCubeSvg(opts: {
  state: CubeState
  size?: number
  stageMask?: BeginnerStageId | null
  highlightCubies?: readonly string[]
  moveArrow?: Move | null
  camera?: CameraPreset
  darkShadow?: boolean
}): string {
  const size = opts.size ?? 128
  const camPreset = opts.camera ?? 'front-right'

  let az = 0.54
  let el = 0.44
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

  layers.push(
    `<ellipse cx="100" cy="181" rx="54" ry="10" fill="${opts.darkShadow ? 'rgba(0,0,0,0.34)' : 'rgba(15,23,42,0.11)'}" />`,
  )

  for (const face of visibleFaces) {
    const { n, r, d } = FACE_BASIS[face]
    const base = FACE_OFFSET[face]

    const bodyHalf = 1.53
    const faceQuad: Vec3[] = [
      {
        x: n.x * 1.5 + -bodyHalf * r.x + -bodyHalf * d.x,
        y: n.y * 1.5 + -bodyHalf * r.y + -bodyHalf * d.y,
        z: n.z * 1.5 + -bodyHalf * r.z + -bodyHalf * d.z,
      },
      {
        x: n.x * 1.5 + bodyHalf * r.x + -bodyHalf * d.x,
        y: n.y * 1.5 + bodyHalf * r.y + -bodyHalf * d.y,
        z: n.z * 1.5 + bodyHalf * r.z + -bodyHalf * d.z,
      },
      {
        x: n.x * 1.5 + bodyHalf * r.x + bodyHalf * d.x,
        y: n.y * 1.5 + bodyHalf * r.y + bodyHalf * d.y,
        z: n.z * 1.5 + bodyHalf * r.z + bodyHalf * d.z,
      },
      {
        x: n.x * 1.5 + -bodyHalf * r.x + bodyHalf * d.x,
        y: n.y * 1.5 + -bodyHalf * r.y + bodyHalf * d.y,
        z: n.z * 1.5 + -bodyHalf * r.z + bodyHalf * d.z,
      },
    ]
    layers.push(
      `<polygon points="${ptsStr(faceQuad.map(proj))}" fill="#1E293B" stroke="#0F172A" stroke-width="2.4" stroke-linejoin="round" />`,
    )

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
          {
            x: center.x - inset * r.x - inset * d.x,
            y: center.y - inset * r.y - inset * d.y,
            z: center.z - inset * r.z - inset * d.z,
          },
          {
            x: center.x + inset * r.x - inset * d.x,
            y: center.y + inset * r.y - inset * d.y,
            z: center.z + inset * r.z - inset * d.z,
          },
          {
            x: center.x + inset * r.x + inset * d.x,
            y: center.y + inset * r.y + inset * d.y,
            z: center.z + inset * r.z + inset * d.z,
          },
          {
            x: center.x - inset * r.x + inset * d.x,
            y: center.y - inset * r.y + inset * d.y,
            z: center.z - inset * r.z + inset * d.z,
          },
        ]

        const stroke = isHighlighted
          ? '#F59E0B'
          : opts.state[idx] === 'W' && isVisible
            ? '#CBD5E1'
            : '#0F172A'
        const strokeWidth = isHighlighted ? '2.8' : '1.1'
        layers.push(
          `<polygon points="${ptsStr(corners.map(proj))}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" />`,
        )
      }
    }
  }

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
        x:
          axisVec.x * layerOffset +
          uVec.x * Math.cos(theta) * radius +
          vVec.x * Math.sin(theta) * radius,
        y:
          axisVec.y * layerOffset +
          uVec.y * Math.cos(theta) * radius +
          vVec.y * Math.sin(theta) * radius,
        z:
          axisVec.z * layerOffset +
          uVec.z * Math.cos(theta) * radius +
          vVec.z * Math.sin(theta) * radius,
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

    layers.push(
      `<path d="${pathD}" fill="none" stroke="#FFFFFF" stroke-width="11.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.94" />`,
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
 * Pure vector 2D top-down grid SVG (Yellow Plus shapes, 4 Ocean Friends, Headlights, Final Battle setup).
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
  const size = opts.size ?? 84
  const em = opts.edgeMarkers
  const cm = opts.cornerMarkers
  const parts: string[] = []
  const stroke = '#334155'

  if (em?.top)
    parts.push(`<rect x="28" y="2" width="20" height="6.5" rx="3" fill="${em.top}" stroke="${stroke}" stroke-width="1.3" />`)
  if (em?.bottom)
    parts.push(`<rect x="28" y="67.5" width="20" height="6.5" rx="3" fill="${em.bottom}" stroke="${stroke}" stroke-width="1.3" />`)
  if (em?.left)
    parts.push(`<rect x="2" y="28" width="6.5" height="20" rx="3" fill="${em.left}" stroke="${stroke}" stroke-width="1.3" />`)
  if (em?.right)
    parts.push(`<rect x="67.5" y="28" width="6.5" height="20" rx="3" fill="${em.right}" stroke="${stroke}" stroke-width="1.3" />`)

  if (cm?.tlTop)
    parts.push(`<rect x="13" y="2" width="13" height="6.5" rx="2.5" fill="${cm.tlTop}" stroke="${stroke}" stroke-width="1.2" />`)
  if (cm?.trTop)
    parts.push(`<rect x="50" y="2" width="13" height="6.5" rx="2.5" fill="${cm.trTop}" stroke="${stroke}" stroke-width="1.2" />`)
  if (cm?.blBottom)
    parts.push(`<rect x="13" y="67.5" width="13" height="6.5" rx="2.5" fill="${cm.blBottom}" stroke="${stroke}" stroke-width="1.2" />`)
  if (cm?.brBottom)
    parts.push(`<rect x="50" y="67.5" width="13" height="6.5" rx="2.5" fill="${cm.brBottom}" stroke="${stroke}" stroke-width="1.2" />`)
  if (cm?.tlLeft)
    parts.push(`<rect x="2" y="13" width="6.5" height="13" rx="2.5" fill="${cm.tlLeft}" stroke="${stroke}" stroke-width="1.2" />`)
  if (cm?.blLeft)
    parts.push(`<rect x="2" y="50" width="6.5" height="13" rx="2.5" fill="${cm.blLeft}" stroke="${stroke}" stroke-width="1.2" />`)
  if (cm?.trRight)
    parts.push(`<rect x="67.5" y="13" width="6.5" height="13" rx="2.5" fill="${cm.trRight}" stroke="${stroke}" stroke-width="1.2" />`)
  if (cm?.brRight)
    parts.push(`<rect x="67.5" y="50" width="6.5" height="13" rx="2.5" fill="${cm.brRight}" stroke="${stroke}" stroke-width="1.2" />`)

  parts.push(`<rect x="11" y="11" width="54" height="54" rx="8" fill="#1E293B" />`)
  opts.cells.forEach((fill, idx) => {
    const r = Math.floor(idx / 3)
    const c = idx % 3
    parts.push(
      `<rect x="${14 + c * 17}" y="${14 + r * 17}" width="14" height="14" rx="3" fill="${fill}" />`,
    )
  })

  return `<svg viewBox="0 0 76 76" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`
}

function algChips(moves: readonly string[]): string {
  return moves
    .map((m) =>
      m === '·'
        ? `<span class="alg-dot">·</span>`
        : `<span class="alg-chip">${escapeHtml(m)}</span>`,
    )
    .join('')
}

function buildPosterHtml(): string {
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
  const whitePlusTop = generatePracticeCubeForStage(3, 3001)
  const whiteLayerTop = (() => {
    const s4 = generatePracticeCubeForStage(4, 3001)
    return applyMoves(s4, findMovesToWhiteOnTop(s4))
  })()

  const s1 = getStageLesson(1)
  const s2 = getStageLesson(2)
  const s3 = getStageLesson(3)
  const s4 = getStageLesson(4)
  const s5 = getStageLesson(5)
  const s7 = getStageLesson(7)

  const daisyRoad = s1.cases[0]
  const daisyTeleport = s1.cases[1]
  const daisyMedian = s1.cases[2]
  const plusOne = s2.cases[1]
  const dogRight = s3.cases[0]
  const dogLeft = s3.cases[1]
  const abcLeft = s4.cases[0]
  const ypBoom = s5.cases[0]
  const thumbsOne = s7.cases[0]

  const abcLeftAtD = applyMoves(abcLeft.setupState, abcLeft.demoMoves.slice(0, 3))
  const abcLeft8WhitesOnTop = applyMoves(abcLeft.setupState, abcLeft.demoMoves.slice(0, 8))
  const abcLeftAtM = applyMove(abcLeft8WhitesOnTop, 'D')
  const f2lDone = applyMoves(abcLeft.setupState, abcLeft.demoMoves)

  const stepCardHead = (
    num: BeginnerStageId,
    accent: string,
    softBg: string,
    title: string,
    hold: string,
  ) => `
    <div class="card-head" style="background: ${softBg}; border-bottom-color: ${accent};">
      <div class="card-head-left">
        <span class="step-num-circle" style="background: ${accent};">${num}</span>
        <h2>${escapeHtml(title)}</h2>
      </div>
      <div class="hold-pill"><strong>HOLD:</strong> ${escapeHtml(hold)}</div>
    </div>
  `

  // ---------------- STEP 1: THE DAISY ----------------
  const card1 = `
    <article class="poster-card" style="border-color: #EAB308;">
      ${stepCardHead(1, '#CA8A04', '#FEFCE8', 'The Daisy — Park 4 White Cars!', 'Yellow House on TOP')}
      <div class="card-body">
        <p class="card-lead">
          Put <strong>4 White edge &ldquo;Cars&rdquo;</strong> around the Yellow center (ignore White corners!).
          <strong>Golden Rule — No Car Crashes:</strong> Spin Top (<code>U</code>) to open an empty spot above the car before driving it up!
        </p>
        <div class="mini-grid-4">
          <div class="mini-box">
            <div class="mini-tag">A · ON THE ROAD</div>
            ${renderIsoCubeSvg({ state: daisyRoad.setupState, size: 122, stageMask: 1, highlightCubies: ['1,0,1'], moveArrow: 'R' })}
            <div class="mini-label">Drive Straight UP!</div>
            <div class="mini-code"><code>R</code> or <code>L'</code></div>
          </div>
          <div class="mini-box">
            <div class="mini-tag">B · ON BOTTOM</div>
            ${renderIsoCubeSvg({ state: daisyTeleport.setupState, size: 122, stageMask: 1, highlightCubies: ['0,-1,1'], moveArrow: 'F2' })}
            <div class="mini-label">Teleport Flip 180°!</div>
            <div class="mini-code"><code>F2</code> (Twice!)</div>
          </div>
          <div class="mini-box">
            <div class="mini-tag">C · IN MEDIAN</div>
            ${renderIsoCubeSvg({ state: daisyMedian.setupState, size: 122, stageMask: 1, highlightCubies: ['0,1,1'], moveArrow: 'F' })}
            <div class="mini-label">Road → Open → Up</div>
            <div class="mini-code"><code>F</code> → <code>U</code> → <code>R</code></div>
          </div>
          <div class="mini-box mini-box-goal">
            <div class="mini-tag mini-tag-goal">GOAL ✓</div>
            ${renderIsoCubeSvg({ state: daisyDone, size: 122, stageMask: 1, highlightCubies: ['0,1,0', '0,1,1', '1,1,0', '0,1,-1', '-1,1,0'] })}
            <div class="mini-label">4-Petal Daisy!</div>
            <div class="mini-code">Ready for Step 2</div>
          </div>
        </div>
        <div class="chant-bar" style="background: #FEF9C3; border-color: #EAB308; color: #713F12;">
          <span class="chant-tag" style="background: #CA8A04;">RULE</span>
          <span class="chant-copy">No Car Crashes! Open an empty parking spot on TOP first, then park each White Car!</span>
        </div>
      </div>
    </article>
  `

  // ---------------- STEP 2: THE WHITE PLUS ----------------
  const card2 = `
    <article class="poster-card" style="border-color: #0284C7;">
      ${stepCardHead(2, '#0284C7', '#F0F9FF', 'The White Plus — Match & Flip!', '4-Petal Daisy on TOP')}
      <div class="card-body">
        <p class="card-lead">
          Look at the side color (<strong>petal tip</strong>) under each White petal. Spin <strong>ONLY Top</strong> until the tip matches the center underneath it, then flip that front side <strong>TWICE (180°)</strong>! Repeat for all 4 petals.
        </p>
        <div class="mini-grid-4">
          <div class="mini-box">
            <div class="mini-tag">1 · SPIN TOP ONLY</div>
            ${renderIsoCubeSvg({ state: plusOne.setupState, size: 122, stageMask: 2, highlightCubies: ['-1,1,0', '0,0,1'], moveArrow: "U'" })}
            <div class="mini-label">Match Tip to Center</div>
            <div class="mini-code"><code>U</code> / <code>U'</code></div>
          </div>
          <div class="mini-box">
            <div class="mini-tag">2 · DOUBLE FLIP</div>
            ${renderIsoCubeSvg({ state: applyMove(plusOne.setupState, "U'"), size: 122, stageMask: 2, highlightCubies: ['0,1,1', '0,0,1'], moveArrow: 'F2' })}
            <div class="mini-label">Send Petal Down!</div>
            <div class="mini-code"><code>F2</code> (180°)</div>
          </div>
          <div class="mini-box">
            <div class="mini-tag">3 · REPEAT × 4</div>
            ${renderIsoCubeSvg({ state: applyMoves(plusOne.setupState, plusOne.demoMoves), size: 122, stageMask: 2, highlightCubies: ['0,-1,1', '0,0,1'], camera: 'bottom-peek' })}
            <div class="mini-label">All 4 Petals Down</div>
            <div class="mini-code">Match every side!</div>
          </div>
          <div class="mini-box mini-box-goal">
            <div class="mini-tag mini-tag-goal">4 · FLIP OVER ✓</div>
            ${renderIsoCubeSvg({ state: whitePlusTop, size: 122, stageMask: 2, highlightCubies: ['0,1,0', '0,1,1', '1,1,0', '0,1,-1', '-1,1,0'] })}
            <div class="mini-label">White Plus on TOP!</div>
            <div class="mini-code">2-color side matches</div>
          </div>
        </div>
        <div class="chant-bar" style="background: #E0F2FE; border-color: #0284C7; color: #0C4A6E;">
          <span class="chant-tag" style="background: #0284C7;">CHANT</span>
          <span class="chant-copy">&ldquo;Match the Tip, Then Double Flip!&rdquo;</span>
          <div class="alg-row">${algChips(['F2', '·', '×4', '·', 'Flip White TOP!'])}</div>
        </div>
      </div>
    </article>
  `

  // ---------------- STEP 3: FIND THE LOST DOGS ----------------
  const card3 = `
    <article class="poster-card" style="border-color: #16A34A;">
      ${stepCardHead(3, '#16A34A', '#F0FDF4', 'Find the Lost Dogs (White Top)', 'White Plus on TOP')}
      <div class="card-body">
        <p class="card-lead">
          Find a White corner (<strong>Lost Dog</strong>) on the bottom row. Spin Bottom so its side color (<strong>tail</strong>) sits under its matching <strong>farmer</strong> (center), then see if White points <strong>RIGHT</strong> or <strong>LEFT</strong>!
        </p>
        <div class="dogs-layout">
          <div class="dog-case-box">
            <div class="mini-tag" style="background: #15803D;">WHITE POINTS RIGHT</div>
            <div class="dog-case-inner">
              ${renderIsoCubeSvg({ state: dogRight.setupState, size: 114, stageMask: 3, highlightCubies: ['1,-1,1'], moveArrow: 'D' })}
              <div class="dog-steps">
                <div><strong>1. Hide Right</strong> <code>D</code></div>
                <div><strong>2. Farmer Down</strong> <code>F</code></div>
                <div><strong>3. Dog Smells</strong> <code>D'</code></div>
                <div><strong>4. Go Home!</strong> <code>F'</code></div>
              </div>
            </div>
          </div>
          <div class="dog-case-box">
            <div class="mini-tag" style="background: #0369A1;">WHITE POINTS LEFT (MIRROR)</div>
            <div class="dog-case-inner">
              ${renderIsoCubeSvg({ state: dogLeft.setupState, size: 114, stageMask: 3, highlightCubies: ['-1,-1,1'], camera: 'front-left', moveArrow: "D'" })}
              <div class="dog-steps">
                <div><strong>1. Hide Left</strong> <code>D'</code></div>
                <div><strong>2. Farmer Down</strong> <code>F'</code></div>
                <div><strong>3. Dog Smells</strong> <code>D</code></div>
                <div><strong>4. Go Home!</strong> <code>F</code></div>
              </div>
            </div>
          </div>
          <div class="dog-goal-col">
            ${renderIsoCubeSvg({ state: whiteLayerTop, size: 106, stageMask: 3 })}
            <div class="mini-label" style="margin-top: 2px;">All 9 White + T-Sides!</div>
          </div>
        </div>
        <div class="tricky-strip">
          <strong>On Bottom?</strong> Under empty top-right → <code>R' D2 R</code>
          &nbsp;·&nbsp;
          <strong>Twisted on Top?</strong> Hold front-right → <code>R' D' R</code>
        </div>
        <div class="chant-bar" style="background: #DCFCE7; border-color: #16A34A; color: #14532D;">
          <span class="chant-tag" style="background: #16A34A;">MOVES</span>
          <span class="chant-copy"><strong>RIGHT:</strong></span>
          <div class="alg-row">${algChips(['D', 'F', "D'", "F'"])}</div>
          <span class="chant-copy" style="margin-left: 10px;"><strong>LEFT:</strong></span>
          <div class="alg-row">${algChips(["D'", "F'", 'D', 'F'])}</div>
        </div>
      </div>
    </article>
  `

  // ---------------- STEP 4: ABC'S — DELICIOUS SANDWICH ----------------
  const card4 = `
    <article class="poster-card" style="border-color: #EA580C;">
      ${stepCardHead(4, '#EA580C', '#FFF7ED', "ABC's — Delicious Sandwich!", 'Yellow FRONT · White BACK')}
      <div class="card-body">
        <p class="card-lead">
          Find a front edge with <strong>NO Yellow</strong>. Spin Front to make a big <strong>&ldquo;T&rdquo;</strong> on top → its front tip color picks your <strong>Keyword (LEFT or RIGHT)</strong>! <em>(All front edges Yellow? Run RIGHT once to pop out a stuck edge!)</em>
        </p>
        <div class="abc-visual-row">
          <div class="abc-cubes-col">
            <div class="mini-box-compact">
              <div class="mini-tag" style="background: #EA580C;">D · SANDWICH!</div>
              ${renderIsoCubeSvg({ state: abcLeftAtD, size: 94, stageMask: 4, moveArrow: "E'" })}
              <div class="mini-sub">Middle Row (<code>E'</code>/<code>E</code>)</div>
            </div>
            <div class="mini-box-compact">
              <div class="mini-tag" style="background: #047857;">F · FIX WHITES</div>
              ${renderIsoCubeSvg({ state: abcLeftAtM, size: 94, stageMask: 4, moveArrow: 'M' })}
              <div class="mini-sub">Middle Down (<code>M</code>)</div>
            </div>
            <div class="mini-box-compact mini-box-goal">
              <div class="mini-tag mini-tag-goal">2 LAYERS ✓</div>
              ${renderIsoCubeSvg({ state: f2lDone, size: 94, stageMask: 4 })}
              <div class="mini-sub">Flip Yellow TOP!</div>
            </div>
          </div>
          <div class="abc-table-col">
            <div class="abc-row-box abc-left-box">
              <div class="abc-dir-title">KEYWORD = LEFT</div>
              <div class="abc-line"><strong>A</strong> Away <code>F</code> · <strong>B</strong> Bottom L <code>D'</code> · <strong>C</strong> Left Dn <code>L</code> · <strong>D</strong> Sandwich <code>E'</code> · <strong>E</strong> Left Up <code>L'</code></div>
              <div class="abc-line"><strong>F Fix Whites:</strong> Merge <code>U</code> → 8 Whites TOP (gap front) → <code>D</code> <code>M</code> <code>D'</code> <code>M'</code></div>
            </div>
            <div class="abc-row-box abc-right-box">
              <div class="abc-dir-title">KEYWORD = RIGHT (EXACT MIRROR)</div>
              <div class="abc-line"><strong>A</strong> Away <code>F'</code> · <strong>B</strong> Bottom R <code>D</code> · <strong>C</strong> Right Dn <code>R'</code> · <strong>D</strong> Sandwich <code>E</code> · <strong>E</strong> Right Up <code>R</code></div>
              <div class="abc-line"><strong>F Fix Whites:</strong> Merge <code>U'</code> → 8 Whites TOP (gap front) → <code>D'</code> <code>M</code> <code>D</code> <code>M'</code></div>
            </div>
          </div>
        </div>
        <div class="chant-bar" style="background: #FFEDD5; border-color: #EA580C; color: #7C2D12;">
          <span class="chant-tag" style="background: #EA580C;">ABC'S</span>
          <span class="chant-copy"><strong>A</strong>-Away · <strong>B</strong>-Bottom · <strong>C</strong>-Column Down · <strong>D</strong>-Delicious Sandwich · <strong>E</strong>-Up · <strong>F</strong>-Fix Whites!</span>
        </div>
      </div>
    </article>
  `

  // ---------------- STEP 5: FURRY YELLOW PLUS ----------------
  const card5 = `
    <article class="poster-card" style="border-color: #D97706;">
      ${stepCardHead(5, '#D97706', '#FFFBEB', 'Furry Yellow Plus — "FUR-URF"!', 'Yellow on TOP (Ignore Corners)')}
      <div class="card-body">
        <p class="card-lead">
          Look <strong>ONLY</strong> at the Yellow center &amp; 4 edges (ignore corners!). Match your shape below, then chant <strong>FUR-URF</strong> — your bottom 2 layers stay 100% safe every time!
        </p>
        <div class="fur-row">
          <div class="prog-card">
            ${renderTopGridSvg({ size: 86, cells: [C.N, C.N, C.N, C.N, C.Y, C.N, C.N, C.N, C.N] })}
            <strong>1. Yellow Dot</strong>
            <span>Hold any side</span>
          </div>
          <span class="big-arrow">→</span>
          <div class="prog-card">
            ${renderTopGridSvg({ size: 86, cells: [C.N, C.N, C.N, C.Y, C.Y, C.Y, C.N, C.N, C.N] })}
            <strong>2. Flat Bar (—)</strong>
            <span>Left-to-Right!</span>
          </div>
          <span class="big-arrow">→</span>
          <div class="prog-card">
            ${renderTopGridSvg({ size: 86, cells: [C.N, C.Y, C.N, C.Y, C.Y, C.N, C.N, C.N, C.N] })}
            <strong>3. Boomerang</strong>
            <span>9 o&apos;clock (B &amp; L)</span>
          </div>
          <span class="big-arrow">→</span>
          <div class="prog-card prog-card-done">
            ${renderTopGridSvg({ size: 86, cells: [C.N, C.Y, C.N, C.Y, C.Y, C.Y, C.N, C.Y, C.N] })}
            <strong>4. Yellow Plus ✓</strong>
            <span>Step 5 Done!</span>
          </div>
          <div class="fur-cube-wrap">
            ${renderIsoCubeSvg({ state: ypBoom.setupState, size: 112, stageMask: 5, moveArrow: 'F' })}
            <span class="mini-sub">Start with <code>F</code>!</span>
          </div>
        </div>
        <div class="tricky-strip" style="background: #FFFBEB; border-color: #FCD34D;">
          <strong>Magic Shortcut:</strong> Hold the <strong>Flat Bar (—)</strong> left-to-right (NEVER vertical!) and run FUR-URF <strong>twice in a row</strong> → lands right on the Yellow Plus!
        </div>
        <div class="chant-bar" style="background: #FEF3C7; border-color: #D97706; color: #78350F;">
          <span class="chant-tag" style="background: #D97706;">FUR-URF</span>
          <span class="chant-copy">&ldquo;F-U-R Clockwise, U-R-F Counter!&rdquo;</span>
          <div class="alg-row">${algChips(['F', 'U', 'R', "U'", "R'", "F'"])}</div>
        </div>
      </div>
    </article>
  `

  // ---------------- STEP 6: THE YELLOW FISH (4 OCEAN FRIENDS!) ----------------
  const card6 = `
    <article class="poster-card" style="border-color: #0D9488;">
      ${stepCardHead(6, '#0D9488', '#F0FDFA', 'The Yellow Fish (4 Ocean Friends)', 'Yellow on TOP · Spin Top to Match')}
      <div class="card-body">
        <div class="ocean-poster-grid">
          <div class="ocean-card ocean-card-star">
            ${renderTopGridSvg({ size: 80, cells: [C.N, C.Y, C.N, C.Y, C.Y, C.Y, C.Y, C.Y, C.N], cornerMarkers: { brBottom: C.Y } })}
            <div>
              <div class="ocean-title">1. 🐟 The Fish (1 Corner)</div>
              <p>Point nose <strong>BOTTOM-LEFT</strong>! See Yellow <strong>Fish Food</strong> on front-right? <strong>1× solves Yellow!</strong> (No food yet? Do it 2×!)</p>
            </div>
          </div>
          <div class="ocean-card">
            ${renderTopGridSvg({ size: 80, cells: [C.Y, C.Y, C.Y, C.Y, C.Y, C.Y, C.N, C.Y, C.N] })}
            <div>
              <div class="ocean-title">2. 🐢 The Turtle (2 Side-by-Side)</div>
              <p>Put <strong>BOTH</strong> Yellow corners in the <strong>BACK</strong> so the Turtle&apos;s head points straight at <strong>YOU</strong>, then run the 7 moves!</p>
            </div>
          </div>
          <div class="ocean-card">
            ${renderTopGridSvg({ size: 80, cells: [C.Y, C.Y, C.N, C.Y, C.Y, C.Y, C.N, C.Y, C.Y], cornerMarkers: { blBottom: C.Y } })}
            <div>
              <div class="ocean-title">3. 🦀 The Crab (2 Diagonal)</div>
              <p>Claws at <strong>BACK-LEFT &amp; FRONT-RIGHT</strong> with a Yellow sticker facing <strong>YOU</strong> on front-left, then run the 7 moves!</p>
            </div>
          </div>
          <div class="ocean-card">
            ${renderTopGridSvg({ size: 80, cells: [C.N, C.Y, C.N, C.Y, C.Y, C.Y, C.N, C.Y, C.N], cornerMarkers: { tlLeft: C.Y, blLeft: C.Y } })}
            <div>
              <div class="ocean-title">4. ⭐ The Starfish (0 Corners)</div>
              <p>Clean Yellow Plus? Put <strong>BOTH</strong> Yellow side stickers on the <strong>LEFT</strong> side (not Front!) → jumps straight to a winning Fish!</p>
            </div>
          </div>
        </div>
        <div class="chant-bar chant-bar-compact" style="background: #CCFBF1; border-color: #0D9488; color: #134E4A;">
          <span class="chant-tag" style="background: #0D9488;">R · U</span>
          <span class="chant-copy">&ldquo;Clock, Clock, Counter — Clock, Clock, FLIP, Counter!&rdquo;</span>
          <div class="alg-row">${algChips(['R', 'U', "R'", 'U', 'R', 'U2', "R'"])}</div>
        </div>
      </div>
    </article>
  `

  // ---------------- STEP 7: MARIO'S PIPE ----------------
  const card7 = `
    <article class="poster-card" style="border-color: #2563EB;">
      ${stepCardHead(7, '#2563EB', '#EFF6FF', "Mario's Pipe (Match Corners)", 'Yellow TOP · Pair BACK · Left Thumb TL')}
      <div class="card-body">
        <div class="story-split">
          <div class="story-setup-col">
            ${renderTopGridSvg({
              size: 86,
              cells: Array(9).fill(C.Y),
              cornerMarkers: { tlTop: C.B, trTop: C.B, blBottom: C.G, brBottom: C.O, blLeft: C.R, brRight: C.G },
            })}
            <div class="setup-caption">
              <strong>Matching Pair in BACK!</strong><br/>
              <em>0 pairs yet? Run once from anywhere to make 1 pair!</em>
            </div>
            <div class="story-cube-mini">
              ${renderIsoCubeSvg({ state: thumbsOne.setupState, size: 96, moveArrow: "R'" })}
            </div>
          </div>
          <div class="story-beats-col">
            <div class="beat-group-label">PART 1 — INTO THE WARP PIPE:</div>
            <div class="beats-grid-4">
              <div class="beat-pill"><span class="beat-n">1</span><strong>Mario ↓</strong><code>R'</code></div>
              <div class="beat-pill"><span class="beat-n">2</span><strong>Luigi ↓</strong><code>F</code></div>
              <div class="beat-pill"><span class="beat-n">3</span><strong>Toad ↓</strong><code>R'</code></div>
              <div class="beat-pill beat-pill-boom"><span class="beat-n">4</span><strong>Bob-omb!</strong><code>B2</code></div>
            </div>
            <div class="beat-group-label" style="margin-top: 9px;">PART 2 — RESCUE TOAD &amp; FIX THE PIPE:</div>
            <div class="beats-grid-5">
              <div class="beat-pill"><span class="beat-n">5</span><strong>Mario ↑</strong><code>R</code></div>
              <div class="beat-pill"><span class="beat-n">6</span><strong>Luigi ↑</strong><code>F'</code></div>
              <div class="beat-pill beat-pill-warn"><span class="beat-n">7</span><strong>Save Toad!</strong><code>R'</code></div>
              <div class="beat-pill beat-pill-boom"><span class="beat-n">8</span><strong>Fix Boom</strong><code>B2</code></div>
              <div class="beat-pill beat-pill-win"><span class="beat-n">9</span><strong>Flip Pipe!</strong><code>R2</code></div>
            </div>
            <div class="tricky-strip" style="margin-top: 9px; background: #EFF6FF; border-color: #93C5FD; color: #1E3A8A;">
              <strong>Luigi Tip:</strong> Watch the <strong>RIGHT side</strong> of Front! <code>F</code> drops it <strong>DOWN</strong>, <code>F'</code> lifts it <strong>UP</strong>. Spin Top when done to match all 4 corner pairs!
            </div>
          </div>
        </div>
        <div class="chant-bar" style="background: #DBEAFE; border-color: #2563EB; color: #1E3A8A;">
          <span class="chant-tag" style="background: #2563EB;">9 MOVES</span>
          <div class="alg-row">${algChips(["R'", 'F', "R'", 'B2', 'R', "F'", "R'", 'B2', 'R2'])}</div>
          <span class="chant-copy" style="margin-left: auto;">→ All 4 Corner Pairs!</span>
        </div>
      </div>
    </article>
  `

  // ---------------- STEP 8: OLIVER'S FINAL BATTLE (NI NO KUNI — SPOILER FREE!) ----------------
  const card8 = `
    <article class="poster-card" style="border-color: #DC2626;">
      ${stepCardHead(8, '#DC2626', '#FEF2F2', "Oliver's Final Battle 🏆", 'Yellow TOP · Solved Side in BACK')}
      <div class="card-body">
        <div class="story-split">
          <div class="story-setup-col">
            ${renderTopGridSvg({
              size: 86,
              cells: Array(9).fill(C.Y),
              edgeMarkers: { top: C.B, right: C.G, bottom: C.R, left: C.O },
              cornerMarkers: {
                tlTop: C.B, trTop: C.B, blBottom: C.G, brBottom: C.G,
                tlLeft: C.R, blLeft: C.R, trRight: C.O, brRight: C.O,
              },
            })}
            <div class="setup-caption">
              <strong>Ding Dong Dell in BACK!</strong><br/>
              <em>0 solved? Cast 1× first! Boss Phase 2? Cast again!</em>
            </div>
            <div class="story-cube-mini">
              ${renderIsoCubeSvg({ state: solved, size: 96 })}
            </div>
          </div>
          <div class="story-beats-col">
            <div class="battle-grid-4">
              <div class="battle-box battle-gate">
                <div class="battle-head"><span class="beat-n" style="background: #B91C1C;">1</span> <strong>Gateway FLIP!</strong></div>
                <div class="battle-moves">${algChips(['R2'])}</div>
                <div class="battle-sub">Right side 180° — open the portal!</div>
              </div>
              <div class="battle-box battle-glim">
                <div class="battle-head"><span class="beat-n" style="background: #D97706;">2</span> <strong>3 Golden Glims</strong></div>
                <div class="battle-moves">${algChips(['U', 'R', 'U'])}</div>
                <div class="battle-sub">3 Clockwise turns: Top, Right, Top!</div>
              </div>
              <div class="battle-box battle-mite">
                <div class="battle-head"><span class="beat-n" style="background: #2563EB;">3</span> <strong>Mitey&apos;s 5-Hit Counter!</strong></div>
                <div class="battle-moves">${algChips(["R'", "U'", "R'", "U'", "R'"])}</div>
                <div class="battle-sub">5 Counter-Clockwise hits (starts &amp; ends R&apos;!)</div>
              </div>
              <div class="battle-box battle-fire">
                <div class="battle-head"><span class="beat-n" style="background: #16A34A;">4</span> <strong>Fireball &amp; Close Gate!</strong></div>
                <div class="battle-moves">${algChips(['U', "R'"])}</div>
                <div class="battle-sub">Top Clockwise, Right Down → 🏆 SOLVED!</div>
              </div>
            </div>
            <div class="tricky-strip" style="margin-top: 9px; background: #FEF2F2; border-color: #FCA5A5; color: #7F1D1D;">
              <strong>Easy Rhythm:</strong> ONLY alternate <strong>Right · Top · Right · Top…</strong> (Flip · 3 Clocks · 5 Counters · Clock, Counter!)
            </div>
          </div>
        </div>
        <div class="chant-bar" style="background: #FEE2E2; border-color: #DC2626; color: #7F1D1D;">
          <span class="chant-tag" style="background: #DC2626;">11 MOVES</span>
          <div class="alg-row">${algChips(['R2', '·', 'U', 'R', 'U', '·', "R'", "U'", "R'", "U'", "R'", '·', 'U', "R'"])}</div>
        </div>
      </div>
    </article>
  `

  const shortBadgeNames: Record<BeginnerStageId, string> = {
    1: 'Daisy',
    2: 'White +',
    3: 'Dogs',
    4: "ABC's",
    5: 'Yellow +',
    6: 'Fish',
    7: 'Mario',
    8: 'Battle 🏆',
  }

  const starChecklist = CURRICULUM_STAGES.map(
    (st) => `
      <div class="star-badge" style="border-color: ${st.accentHex};">
        <span class="star-circle" style="border-color: ${st.accentHex};">★</span>
        <span><strong>${st.id}.</strong> ${escapeHtml(shortBadgeNames[st.id])}</span>
      </div>
    `,
  ).join('')

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Cube Buddy — 8-Step Rubik's Cube Wall Poster (18×24)</title>
<style>
  @page {
    size: 18in 24in;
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
    width: 18in;
    height: 24in;
    background: #FAF8F2;
    color: #0F172A;
    font-family: "SF Pro Rounded", "Avenir Next", "Segoe UI", system-ui, -apple-system, sans-serif;
  }
  code {
    font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
    background: #F1F5F9;
    border: 1px solid #CBD5E1;
    padding: 1px 5px;
    border-radius: 5px;
    font-weight: 900;
    color: #0F172A;
    font-size: 0.96em;
  }
  svg { flex-shrink: 0; display: block; }

  .poster-sheet {
    width: 18in;
    height: 24in;
    padding: 0.46in;
    display: flex;
    flex-direction: column;
    background: #FAF8F2;
    position: relative;
    overflow: hidden;
  }

  .poster-inner {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 14px;
    height: 100%;
    min-height: 0;
  }

  /* HERO HEADER */
  .poster-hero {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 22px;
    padding: 16px 24px;
    border-radius: 26px;
    background: linear-gradient(135deg, #0F172A 0%, #1E293B 62%, #1E3A8A 100%);
    color: #FFFFFF;
    border: 4px solid #FACC15;
    box-shadow: 0 8px 20px rgba(15, 23, 42, 0.14);
    flex-shrink: 0;
  }
  .hero-cube {
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(255, 255, 255, 0.08);
    border-radius: 20px;
    padding: 6px 10px;
    border: 2px solid rgba(255, 255, 255, 0.16);
  }
  .hero-kicker {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 4px 12px;
    border-radius: 99px;
    background: rgba(250, 204, 21, 0.18);
    border: 1.5px solid #FACC15;
    color: #FDE047;
    font-size: 13px;
    font-weight: 900;
    letter-spacing: 0.08em;
    margin-bottom: 7px;
  }
  .hero-title {
    margin: 0 0 6px;
    font-size: 44px;
    line-height: 1.03;
    font-weight: 900;
    letter-spacing: -0.015em;
    color: #FFFFFF;
  }
  .hero-sub {
    margin: 0;
    font-size: 17px;
    line-height: 1.3;
    font-weight: 700;
    color: #CBD5E1;
  }
  .hero-legend {
    background: rgba(255, 255, 255, 0.1);
    border: 2px solid rgba(255, 255, 255, 0.22);
    border-radius: 18px;
    padding: 11px 16px;
    width: 448px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 13px;
    line-height: 1.28;
    font-weight: 700;
    color: #F1F5F9;
  }
  .hero-legend-title {
    font-size: 11.5px;
    font-weight: 900;
    letter-spacing: 0.08em;
    color: #FDE047;
    text-transform: uppercase;
    margin-bottom: 1px;
  }
  .hero-legend code {
    background: rgba(255, 255, 255, 0.18);
    border-color: rgba(255, 255, 255, 0.3);
    color: #FFFFFF;
    padding: 0.5px 4.5px;
  }
  .dot {
    display: inline-block;
    width: 11px;
    height: 11px;
    border-radius: 99px;
    margin-right: 6px;
    vertical-align: -1px;
  }
  .dot-amber { background: #F59E0B; }
  .dot-emerald { background: #10B981; }
  .badge-180 {
    display: inline-block;
    background: #FDE047;
    color: #0F172A;
    font-size: 10.5px;
    font-weight: 900;
    padding: 1px 6px;
    border-radius: 6px;
    margin-right: 5px;
  }

  /* 8-CARD MAIN GRID (2 COLS × 4 ROWS) */
  .poster-grid {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: repeat(4, minmax(0, 1fr));
    gap: 14px;
  }

  .poster-card {
    background: #FFFFFF;
    border: 3.5px solid #CBD5E1;
    border-radius: 22px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.06);
    min-height: 0;
  }
  .card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 9px 15px;
    border-bottom: 3px solid #CBD5E1;
    flex-shrink: 0;
  }
  .card-head-left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .step-num-circle {
    width: 36px;
    height: 36px;
    border-radius: 999px;
    color: #FFFFFF;
    font-size: 21px;
    font-weight: 900;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    box-shadow: 0 2px 6px rgba(15, 23, 42, 0.22);
  }
  .card-head h2 {
    margin: 0;
    font-size: 20.5px;
    font-weight: 900;
    color: #0F172A;
    line-height: 1.1;
    white-space: nowrap;
  }
  .hold-pill {
    background: #FFFFFF;
    border: 2px solid #94A3B8;
    border-radius: 10px;
    padding: 3.5px 9px;
    font-size: 12px;
    font-weight: 800;
    color: #1E293B;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .card-body {
    flex: 1;
    min-height: 0;
    padding: 10px 14px 11px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 8px;
  }
  .card-lead {
    margin: 0;
    font-size: 13.8px;
    line-height: 1.32;
    font-weight: 600;
    color: #334155;
  }

  /* 4-tile visual rows (Steps 1 & 2) */
  .mini-grid-4 {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
    flex: 1;
    align-items: stretch;
  }
  .mini-box {
    border: 2px solid #E2E8F0;
    border-radius: 14px;
    background: #F8FAFC;
    padding: 7px 6px 8px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    text-align: center;
  }
  .mini-box-goal {
    background: #F0FDF4;
    border-color: #4ADE80;
  }
  .mini-tag {
    background: #0F172A;
    color: #FFFFFF;
    font-size: 10.5px;
    font-weight: 900;
    letter-spacing: 0.04em;
    padding: 2px 8px;
    border-radius: 99px;
  }
  .mini-tag-goal { background: #16A34A; }
  .mini-label {
    font-size: 13px;
    font-weight: 900;
    color: #0F172A;
    line-height: 1.15;
  }
  .mini-code {
    font-size: 12px;
    font-weight: 800;
    color: #475569;
    margin-top: 2px;
  }
  .mini-sub {
    font-size: 11.5px;
    font-weight: 800;
    color: #334155;
    margin-top: 2px;
  }

  /* Step 3: Lost Dogs */
  .dogs-layout {
    display: grid;
    grid-template-columns: 1fr 1fr auto;
    gap: 10px;
    align-items: stretch;
  }
  .dog-case-box {
    border: 2px solid #CBD5E1;
    border-radius: 14px;
    background: #F8FAFC;
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 5px;
  }
  .dog-case-inner {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
  }
  .dog-steps {
    display: flex;
    flex-direction: column;
    gap: 5px;
    font-size: 13px;
    font-weight: 700;
    color: #0F172A;
    line-height: 1.22;
  }
  .dog-goal-col {
    border: 2px solid #4ADE80;
    border-radius: 14px;
    background: #F0FDF4;
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    width: 134px;
  }

  /* Step 4: ABC's */
  .abc-visual-row {
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex: 1;
  }
  .abc-cubes-col {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
  }
  .mini-box-compact {
    border: 2px solid #E2E8F0;
    border-radius: 13px;
    background: #F8FAFC;
    padding: 5px 8px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
  }
  .abc-table-col {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .abc-row-box {
    border-radius: 11px;
    padding: 6px 10px;
    border: 2px solid #FED7AA;
    background: #FFF7ED;
  }
  .abc-right-box {
    border-color: #BAE6FD;
    background: #F0F9FF;
  }
  .abc-dir-title {
    font-size: 11.5px;
    font-weight: 900;
    letter-spacing: 0.05em;
    color: #9A3412;
    margin-bottom: 2px;
  }
  .abc-right-box .abc-dir-title { color: #0369A1; }
  .abc-line {
    font-size: 12.6px;
    line-height: 1.38;
    font-weight: 700;
    color: #0F172A;
  }

  /* Step 5: FUR-URF */
  .fur-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex: 1;
  }
  .prog-card {
    flex: 1;
    border: 2px solid #CBD5E1;
    border-radius: 14px;
    background: #F8FAFC;
    padding: 9px 6px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 4px;
  }
  .prog-card-done {
    background: #F0FDF4;
    border-color: #4ADE80;
  }
  .prog-card strong { font-size: 13px; font-weight: 900; color: #0F172A; }
  .prog-card span { font-size: 11.5px; font-weight: 700; color: #475569; }
  .big-arrow {
    font-size: 24px;
    font-weight: 900;
    color: #D97706;
    flex-shrink: 0;
  }
  .fur-cube-wrap {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 4px 6px;
    border-radius: 14px;
    background: #FFFBEB;
    border: 2px solid #FCD34D;
  }

  /* Step 6: 4 Ocean Friends */
  .ocean-poster-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: repeat(2, minmax(0, 1fr));
    gap: 10px;
    flex: 1;
  }
  .ocean-card {
    display: flex;
    align-items: center;
    gap: 10px;
    border: 2px solid #CBD5E1;
    border-radius: 14px;
    background: #F8FAFC;
    padding: 9px 11px;
  }
  .ocean-card-star {
    border-color: #14B8A6;
    background: #F0FDFA;
  }
  .ocean-title {
    font-size: 14.5px;
    font-weight: 900;
    color: #0F172A;
    margin-bottom: 3px;
  }
  .ocean-card p {
    margin: 0;
    font-size: 12.6px;
    line-height: 1.32;
    font-weight: 600;
    color: #334155;
  }

  /* Steps 7 & 8: Story Split Layout */
  .story-split {
    display: grid;
    grid-template-columns: 162px 1fr;
    gap: 12px;
    flex: 1;
    align-items: stretch;
  }
  .story-setup-col {
    border: 2px solid #CBD5E1;
    border-radius: 14px;
    background: #F8FAFC;
    padding: 8px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    text-align: center;
    gap: 4px;
  }
  .setup-caption {
    font-size: 11.8px;
    line-height: 1.25;
    font-weight: 700;
    color: #1E293B;
  }
  .story-cube-mini {
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .story-beats-col {
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .beat-group-label {
    font-size: 11.5px;
    font-weight: 900;
    letter-spacing: 0.05em;
    color: #1D4ED8;
    margin-bottom: 5px;
  }
  .beats-grid-4 {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 7px;
  }
  .beats-grid-5 {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 7px;
  }
  .beat-pill {
    border: 2px solid #BFDBFE;
    border-radius: 12px;
    background: #F8FAFC;
    padding: 7px 5px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 3px;
    font-size: 12.5px;
    color: #0F172A;
  }
  .beat-pill code { font-size: 14px; padding: 1px 7px; }
  .beat-pill-boom { background: #FEF3C7; border-color: #F59E0B; }
  .beat-pill-warn { background: #FFF7ED; border-color: #FB923C; }
  .beat-pill-win { background: #DCFCE7; border-color: #22C55E; }
  .beat-n {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    border-radius: 99px;
    background: #2563EB;
    color: #FFFFFF;
    font-size: 12px;
    font-weight: 900;
  }

  /* Step 8 Battle Grid */
  .battle-grid-4 {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 9px;
    flex: 1;
  }
  .battle-box {
    border: 2px solid #E2E8F0;
    border-radius: 13px;
    background: #F8FAFC;
    padding: 9px 11px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 5px;
  }
  .battle-gate { background: #FEF2F2; border-color: #FCA5A5; }
  .battle-glim { background: #FFFBEB; border-color: #FCD34D; }
  .battle-mite { background: #EFF6FF; border-color: #93C5FD; }
  .battle-fire { background: #F0FDF4; border-color: #86EFAC; }
  .battle-head {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 14px;
    color: #0F172A;
  }
  .battle-moves {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
  }
  .battle-sub {
    font-size: 11.8px;
    font-weight: 700;
    color: #334155;
    line-height: 1.25;
  }

  .tricky-strip {
    display: block;
    padding: 6px 11px;
    border-radius: 10px;
    background: #FFFBEB;
    border: 1.5px solid #FDE68A;
    font-size: 12.5px;
    line-height: 1.38;
    font-weight: 700;
    color: #78350F;
    text-align: center;
  }

  .tricky-strip code {
    white-space: nowrap;
  }

  /* Bottom Chant & Notation Strip on Every Card */
  .chant-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 11px;
    border-radius: 13px;
    border: 2.5px solid #CBD5E1;
    flex-wrap: nowrap;
    flex-shrink: 0;
  }
  .chant-tag {
    color: #FFFFFF;
    font-size: 11.5px;
    font-weight: 900;
    letter-spacing: 0.05em;
    padding: 3px 8px;
    border-radius: 8px;
    white-space: nowrap;
    flex-shrink: 0;
  }
  .chant-copy {
    font-size: 13.8px;
    font-weight: 900;
    line-height: 1.2;
    white-space: nowrap;
  }
  .chant-bar-compact {
    gap: 6px;
    padding: 7px 9px;
  }
  .chant-bar-compact .chant-copy {
    font-size: 12.6px;
  }
  .chant-bar-compact .alg-chip {
    font-size: 14px;
    padding: 1px 5.5px;
  }
  .alg-row {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-wrap: nowrap;
  }
  .alg-chip {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
    font-size: 15px;
    font-weight: 900;
    color: #0F172A;
    background: #FFFFFF;
    border: 2px solid #0F172A;
    border-radius: 7px;
    padding: 1px 6.5px;
    line-height: 1.24;
    box-shadow: 0 2px 0 rgba(15, 23, 42, 0.22);
  }
  .alg-dot {
    font-weight: 900;
    font-size: 16px;
    color: #64748B;
    padding: 0 2px;
  }

  /* BOTTOM WALL CHECKLIST & FOOTER RIBBON */
  .poster-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 10px 16px;
    border-radius: 18px;
    background: #FFFFFF;
    border: 3px solid #0F172A;
    flex-shrink: 0;
  }
  .footer-stars-wrap {
    display: flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
  }
  .footer-stars-title {
    font-size: 12.5px;
    font-weight: 900;
    color: #0F172A;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    white-space: nowrap;
  }
  .stars-row {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: nowrap;
  }
  .star-badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3.5px 8px;
    border-radius: 99px;
    border: 2px solid #CBD5E1;
    background: #F8FAFC;
    font-size: 11.8px;
    font-weight: 800;
    color: #0F172A;
    white-space: nowrap;
  }
  .star-circle {
    width: 18px;
    height: 18px;
    border-radius: 99px;
    border: 2px solid #94A3B8;
    background: #FFFFFF;
    color: #CBD5E1;
    font-size: 11px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
  }
  .footer-meta {
    text-align: right;
    font-size: 11.5px;
    font-weight: 800;
    color: #475569;
    white-space: nowrap;
    line-height: 1.35;
    flex-shrink: 0;
  }
  .footer-meta strong { color: #0F172A; }
</style>
</head>
<body>
  <main class="poster-sheet">
    <div class="poster-inner">
      <header class="poster-hero">
        <div class="hero-cube">
          ${renderIsoCubeSvg({ state: solved, size: 146, darkShadow: true })}
        </div>
        <div>
          <div class="hero-kicker">🏆 CUBE BUDDY · 8-STEP EASIESTSOLVE WALL POSTER</div>
          <h1 class="hero-title">SOLVE THE 3×3 RUBIK&apos;S CUBE!</h1>
          <p class="hero-sub">
            Park the White Cars · Rescue the Lost Dogs · Make a Delicious Sandwich · Feed the Yellow Fish · Win the Final Battle!
          </p>
        </div>
        <div class="hero-legend">
          <div class="hero-legend-title">Quick Move &amp; Arrow Key</div>
          <div><span class="dot dot-amber"></span><strong>Orange Arrow:</strong> Outer face (<code>R</code> <code>L</code> <code>U</code> <code>D</code> <code>F</code> <code>B</code>)</div>
          <div><span class="dot dot-emerald"></span><strong>Green Arrow:</strong> Middle slice (<code>E</code> row · <code>M</code> col)</div>
          <div><span class="badge-180">180°</span><strong>Double Turn (<code>2</code>):</strong> Flip twice (either way!)</div>
          <div><code>R</code> = Clockwise · <code>R'</code> = Counter · <strong>Centers NEVER move!</strong></div>
        </div>
      </header>

      <section class="poster-grid">
        ${card1}
        ${card2}
        ${card3}
        ${card4}
        ${card5}
        ${card6}
        ${card7}
        ${card8}
      </section>

      <footer class="poster-footer">
        <div class="footer-stars-wrap">
          <span class="footer-stars-title">🏆 Master Tracker:</span>
          <div class="stars-row">${starChecklist}</div>
        </div>
        <div class="footer-meta">
          <div><strong>Cube Buddy iPad Coach:</strong> yoyocode007.github.io/rubiks-cube-coach</div>
          <div>Method: easiestsolve.com · 18&quot; × 24&quot; Print-Ready Vector Poster</div>
        </div>
      </footer>
    </div>
  </main>
</body>
</html>`
}

function main(): void {
  mkdirSync(dirname(OUT_PDF), { recursive: true })
  mkdirSync(SCRATCH_DIR, { recursive: true })

  const html = buildPosterHtml()
  writeFileSync(OUT_HTML, html, 'utf8')

  const pyScript = `
import json, os, sys
from playwright.sync_api import sync_playwright

html_path = sys.argv[1]
pdf_path = sys.argv[2]
preview_dir = sys.argv[3]
os.makedirs(preview_dir, exist_ok=True)

with sync_playwright() as p:
    browser = p.chromium.launch(args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 1728, "height": 2304}, device_scale_factor=1.5)
    page.goto("file://" + html_path, wait_until="networkidle")
    page.emulate_media(media="print")

    sheet = page.locator("main.poster-sheet")
    metrics = sheet.evaluate("e => ({ sh: e.scrollHeight, ch: e.clientHeight, sw: e.scrollWidth, cw: e.clientWidth })")

    # Also check every card for internal overflow!
    card_overflows = page.evaluate("""() => {
      const out = [];
      document.querySelectorAll('.poster-card').forEach((el, idx) => {
        if (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2) {
          out.push({ card: idx + 1, sh: el.scrollHeight, ch: el.clientHeight, sw: el.scrollWidth, cw: el.clientWidth });
        }
      });
      return out;
    }""")

    # Full poster preview + 4 quadrant closeups for visual QA
    sheet.screenshot(path=os.path.join(preview_dir, "poster-full.png"))
    page.screenshot(path=os.path.join(preview_dir, "poster-top-left.png"), clip={"x": 0, "y": 0, "width": 864, "height": 1152})
    page.screenshot(path=os.path.join(preview_dir, "poster-top-right.png"), clip={"x": 864, "y": 0, "width": 864, "height": 1152})
    page.screenshot(path=os.path.join(preview_dir, "poster-bot-left.png"), clip={"x": 0, "y": 1152, "width": 864, "height": 1152})
    page.screenshot(path=os.path.join(preview_dir, "poster-bot-right.png"), clip={"x": 864, "y": 1152, "width": 864, "height": 1152})

    page.pdf(
        path=pdf_path,
        width="18in",
        height="24in",
        print_background=True,
        margin={"top": "0in", "right": "0in", "bottom": "0in", "left": "0in"},
        prefer_css_page_size=True,
    )
    browser.close()
    print(json.dumps({"sheet": metrics, "card_overflows": card_overflows}))
`

  const out = execFileSync('python3', ['-c', pyScript, OUT_HTML, OUT_PDF, SCRATCH_DIR], {
    encoding: 'utf8',
  })
  const report = JSON.parse(out.trim()) as {
    sheet: { sh: number; ch: number; sw: number; cw: number }
    card_overflows: unknown[]
  }
  const pdfBytes = statSync(OUT_PDF).size
  console.log(
    `Generated ${OUT_PDF} (${(pdfBytes / 1024).toFixed(1)} KB) sheet=${JSON.stringify(report.sheet)} card_overflows=${report.card_overflows.length}`,
  )
  if (
    report.sheet.sh > report.sheet.ch + 2 ||
    report.sheet.sw > report.sheet.cw + 2 ||
    report.card_overflows.length > 0
  ) {
    console.error('OVERFLOW DETECTED:', JSON.stringify(report, null, 2))
    process.exitCode = 1
  }
}

main()
