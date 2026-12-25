import { MOVE_INFO } from '../../src/cube/cubeModel'
import type { Color, Move } from '../../src/cube/types'
import { FastCube3DCanvas } from './cubeCanvas3d'
import type {
  CameraPose,
  ResolvedBeat,
  ResolvedTimeline,
  SidebarCard,
  StageCallout,
  TopPatternSpec,
  VisualBurstKind,
} from './types'

const CSS_COLOR: Record<Color, string> = {
  W: '#FFFFFF',
  Y: '#FDE047',
  G: '#22C55E',
  B: '#2563EB',
  R: '#EF4444',
  O: '#FB923C',
}

const DEFAULT_CAM: Required<CameraPose> = { azimuth: 0.56, elevation: 0.44, radius: 8.9 }

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t))
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2
}

function escapeHtml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function formatRichText(s: string): string {
  const esc = escapeHtml(s)
  return esc
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code class="inline-chip">$1</code>')
}

function renderTopPatternSvg(p: TopPatternSpec, size = 84): string {
  const cell = 18
  const gap = 3
  const pad = 12
  const gridPx = cell * 3 + gap * 2
  const vb = gridPx + pad * 2
  const barLen = 14
  const barTh = 4.5
  let parts = `<rect x="${pad - 4}" y="${pad - 4}" width="${gridPx + 8}" height="${gridPx + 8}" rx="8" fill="#1E293B"/>`

  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const col = p.cells[r * 3 + c]
      const fill = col ? CSS_COLOR[col] : '#64748B'
      const x = pad + c * (cell + gap)
      const y = pad + r * (cell + gap)
      parts += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3.5" fill="${fill}" stroke="#0F172A" stroke-width="1.3"/>`
    }
  }

  const drawHBar = (arr: (Color | null)[] | undefined, y: number) => {
    if (!arr) return
    arr.forEach((col, i) => {
      if (!col) return
      const x = pad + i * (cell + gap) + (cell - barLen) / 2
      parts += `<rect x="${x}" y="${y}" width="${barLen}" height="${barTh}" rx="2.2" fill="${CSS_COLOR[col]}" stroke="#0F172A" stroke-width="1.1"/>`
    })
  }
  const drawVBar = (arr: (Color | null)[] | undefined, x: number) => {
    if (!arr) return
    arr.forEach((col, i) => {
      if (!col) return
      const y = pad + i * (cell + gap) + (cell - barLen) / 2
      parts += `<rect x="${x}" y="${y}" width="${barTh}" height="${barLen}" rx="2.2" fill="${CSS_COLOR[col]}" stroke="#0F172A" stroke-width="1.1"/>`
    })
  }

  drawHBar(p.topBars, 2)
  drawHBar(p.bottomBars, vb - barTh - 2)
  drawVBar(p.leftBars, 2)
  drawVBar(p.rightBars, vb - barTh - 2)

  return `<svg width="${size}" height="${size}" viewBox="0 0 ${vb} ${vb}" style="flex-shrink:0">${parts}</svg>`
}

function renderSidebarHtml(card: SidebarCard, activeMoveTrackIdx: number | null): string {
  const parts: string[] = []
  parts.push(`<div class="sidebar-heading">${escapeHtml(card.heading)}</div>`)

  if (card.topPatterns && card.topPatterns.length > 0) {
    const cols = card.topPatterns.length > 2 ? 'cols-2' : 'cols-1'
    const sz = card.topPatterns.length > 2 ? 70 : 88
    parts.push(`<div class="patterns-grid ${cols}">`)
    for (const pat of card.topPatterns) {
      const feat = pat.badge ? ' featured' : ''
      parts.push(`
        <div class="pattern-card${feat}">
          ${renderTopPatternSvg(pat, sz)}
          <div class="pattern-info">
            <div class="pattern-title">${escapeHtml(pat.title)}</div>
            <div class="pattern-cap">${escapeHtml(pat.caption)}</div>
          </div>
        </div>
      `)
    }
    parts.push('</div>')
  }

  if (card.bullets && card.bullets.length > 0) {
    parts.push('<div class="bullet-list">')
    for (const b of card.bullets) {
      parts.push(`
        <div class="bullet-item${b.highlight ? ' highlight' : ''}">
          <span class="bullet-icon">${escapeHtml(b.icon)}</span>
          <div class="bullet-text">
            <div class="bullet-title">${escapeHtml(b.title)}</div>
            <div class="bullet-desc">${formatRichText(b.desc)}</div>
          </div>
        </div>
      `)
    }
    parts.push('</div>')
  }

  if (card.moveTrack) {
    const mt = card.moveTrack
    const activeIdx = activeMoveTrackIdx !== null ? activeMoveTrackIdx : mt.activeIndex
    const doneUntil = activeMoveTrackIdx !== null ? activeMoveTrackIdx : mt.completedCount
    parts.push('<div class="move-track-box">')
    if (mt.title) {
      parts.push(`<div class="move-track-title">${escapeHtml(mt.title)}</div>`)
    }
    parts.push('<div class="move-chips">')
    mt.moves.forEach((mv, idx) => {
      const cls = idx === activeIdx ? ' active' : idx < doneUntil ? ' done' : ''
      const sub = mt.labels?.[idx] ? `<span class="move-chip-sub">${escapeHtml(mt.labels[idx])}</span>` : ''
      parts.push(`<div class="move-chip${cls}"><span class="move-chip-code">${escapeHtml(mv)}</span>${sub}</div>`)
    })
    parts.push('</div></div>')
  }

  if (card.tipBox) {
    parts.push(`<div class="tip-box">${formatRichText(card.tipBox)}</div>`)
  }
  if (card.chantBox) {
    parts.push(`<div class="chant-box">${formatRichText(card.chantBox)}</div>`)
  }
  return parts.join('')
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

const CALLOUT_STYLES: Record<string, { bg: string; fg: string; border: string }> = {
  gold: { bg: '#FACC15', fg: '#422006', border: '#FEF08A' },
  blue: { bg: '#0284C7', fg: '#FFFFFF', border: '#BAE6FD' },
  green: { bg: '#16A34A', fg: '#FFFFFF', border: '#BBF7D0' },
  red: { bg: '#DC2626', fg: '#FFFFFF', border: '#FECACA' },
  purple: { bg: '#7C3AED', fg: '#FFFFFF', border: '#DDD6FE' },
  orange: { bg: '#EA580C', fg: '#FFFFFF', border: '#FED7AA' },
  dark: { bg: '#0F172A', fg: '#FDE047', border: '#FACC15' },
}

function drawCalloutsOnCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  callouts: StageCallout[] | undefined,
  beatElapsed: number,
): void {
  if (!callouts || callouts.length === 0) return
  for (let idx = 0; idx < callouts.length; idx++) {
    const c = callouts[idx]
    const appear = Math.min(1, Math.max(0, (beatElapsed - idx * 0.14) / 0.25))
    if (appear <= 0.01) continue
    const pulse = c.pulse ? 1 + Math.sin(beatElapsed * 6 + idx) * 0.035 : 1
    const sc = (0.78 + 0.22 * easeInOutCubic(appear)) * pulse
    const st = CALLOUT_STYLES[c.color ?? 'dark'] ?? CALLOUT_STYLES.dark
    const label = c.emoji ? `${c.emoji} ${c.text}` : c.text

    ctx.save()
    ctx.globalAlpha = appear
    ctx.translate((c.xPct / 100) * w, (c.yPct / 100) * h)
    ctx.scale(sc, sc)
    ctx.font = '900 16px "Nunito", "Segoe UI", system-ui, sans-serif'
    const tw = ctx.measureText(label).width
    const pw = tw + 30
    const ph = 38

    ctx.shadowColor = 'rgba(15, 23, 42, 0.30)'
    ctx.shadowBlur = 14
    ctx.shadowOffsetY = 5
    drawRoundedRect(ctx, -pw / 2, -ph / 2, pw, ph, 999)
    ctx.fillStyle = st.bg
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.lineWidth = 2.5
    ctx.strokeStyle = st.border
    ctx.stroke()

    ctx.fillStyle = st.fg
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, 0, 1)
    ctx.restore()
  }
}

function drawActiveMoveBadgeOnCanvas(ctx: CanvasRenderingContext2D, move: Move | null): void {
  if (!move) return
  const cue = MOVE_INFO[move].kidCue
  ctx.save()
  ctx.font = '900 22px ui-monospace, "SFMono-Regular", Menlo, monospace'
  const codeW = Math.max(36, ctx.measureText(move).width + 20)
  ctx.font = '800 16px "Nunito", "Segoe UI", system-ui, sans-serif'
  const cueW = ctx.measureText(cue).width
  const totalW = codeW + cueW + 38
  const totalH = 48
  const x = 14
  const y = 14

  ctx.shadowColor = 'rgba(15, 23, 42, 0.35)'
  ctx.shadowBlur = 16
  ctx.shadowOffsetY = 6
  drawRoundedRect(ctx, x, y, totalW, totalH, 16)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.93)'
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.lineWidth = 2.5
  ctx.strokeStyle = '#FACC15'
  ctx.stroke()

  drawRoundedRect(ctx, x + 10, y + 8, codeW, totalH - 16, 10)
  ctx.fillStyle = 'rgba(250, 204, 21, 0.18)'
  ctx.fill()
  ctx.lineWidth = 1.5
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)'
  ctx.stroke()

  ctx.fillStyle = '#FDE047'
  ctx.font = '900 22px ui-monospace, "SFMono-Regular", Menlo, monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(move, x + 10 + codeW / 2, y + totalH / 2 + 1)

  ctx.fillStyle = '#F8FAFC'
  ctx.font = '800 16px "Nunito", "Segoe UI", system-ui, sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(cue, x + 10 + codeW + 12, y + totalH / 2 + 1)
  ctx.restore()
}

function drawStageFx(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  bursts: { kind: VisualBurstKind; progress: number }[],
): void {
  const cx = w * 0.5
  const cy = h * 0.5

  for (const b of bursts) {
    const p = Math.max(0, Math.min(1, b.progress))
    const fade = 1 - p
    ctx.save()

    if (b.kind === 'sparkle' || b.kind === 'one_up' || b.kind === 'golden_glim') {
      const count = b.kind === 'golden_glim' ? 16 : 12
      const col = b.kind === 'one_up' ? '#4ADE80' : '#FACC15'
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + p * 0.9
        const rad = 75 + p * 185 + (i % 3) * 20
        const x = cx + Math.cos(ang) * rad
        const y = cy + Math.sin(ang) * rad - (b.kind === 'golden_glim' ? p * 70 : 0)
        const sz = (1 - p * 0.5) * (i % 2 === 0 ? 11 : 7)
        ctx.globalAlpha = fade
        ctx.fillStyle = i % 3 === 0 ? '#FFFFFF' : col
        ctx.beginPath()
        ctx.arc(x, y, sz, 0, Math.PI * 2)
        ctx.fill()
      }
      if (b.kind === 'one_up') {
        ctx.globalAlpha = fade
        ctx.font = '900 34px system-ui, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillStyle = '#22C55E'
        ctx.strokeStyle = '#FFFFFF'
        ctx.lineWidth = 6
        ctx.strokeText('1-UP! ★', cx, cy - 110 - p * 55)
        ctx.fillText('1-UP! ★', cx, cy - 110 - p * 55)
      }
    } else if (b.kind === 'bobomb_boom') {
      const rOuter = 90 + easeInOutCubic(Math.min(1, p * 1.6)) * 180
      const rInner = rOuter * 0.54
      ctx.globalAlpha = fade * 0.92
      ctx.beginPath()
      const spikes = 14
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? rOuter : rInner
        const a = (i / (spikes * 2)) * Math.PI * 2 + 0.15
        const x = cx + Math.cos(a) * r
        const y = cy + Math.sin(a) * r
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.closePath()
      ctx.fillStyle = '#F97316'
      ctx.fill()
      ctx.lineWidth = 5
      ctx.strokeStyle = '#FEF08A'
      ctx.stroke()

      ctx.font = '900 44px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillStyle = '#FEF08A'
      ctx.strokeStyle = '#7F1D1D'
      ctx.lineWidth = 8
      ctx.strokeText('KABOOM!! 💥', cx, cy - 125 - p * 25)
      ctx.fillText('KABOOM!! 💥', cx, cy - 125 - p * 25)
    } else if (b.kind === 'pipe_down' || b.kind === 'pipe_up') {
      const dir = b.kind === 'pipe_down' ? 1 : -1
      ctx.globalAlpha = fade * 0.9
      ctx.strokeStyle = '#22C55E'
      ctx.lineWidth = 5
      for (let i = 0; i < 3; i++) {
        const yOff = (p * 110 + i * 28) * dir
        ctx.beginPath()
        ctx.ellipse(cx + 120, cy + yOff, 36 + p * 16, 12, 0, 0, Math.PI * 2)
        ctx.stroke()
      }
    } else if (b.kind === 'dizzy_toad') {
      ctx.globalAlpha = fade
      for (let i = 0; i < 5; i++) {
        const a = p * 8 + (i / 5) * Math.PI * 2
        const x = cx + Math.cos(a) * 95
        const y = cy - 120 + Math.sin(a) * 26
        ctx.font = '24px system-ui'
        ctx.fillText('⭐', x - 12, y)
      }
    } else if (b.kind === 'gateway_portal') {
      ctx.globalAlpha = fade * 0.85
      for (let i = 0; i < 4; i++) {
        ctx.strokeStyle = i % 2 === 0 ? '#A855F7' : '#FACC15'
        ctx.lineWidth = 6 - i
        ctx.beginPath()
        ctx.arc(cx, cy, 80 + p * 155 + i * 18, p * 4 + i, p * 4 + i + Math.PI * 1.4)
        ctx.stroke()
      }
    } else if (b.kind === 'mitey_slash') {
      ctx.globalAlpha = fade * 0.95
      ctx.strokeStyle = '#38BDF8'
      ctx.lineWidth = 10 * fade + 3
      ctx.lineCap = 'round'
      ctx.beginPath()
      const sx = cx - 150 + p * 60
      const sy = cy - 120 + p * 40
      const ex = cx + 160
      const ey = cy + 120
      ctx.moveTo(sx, sy)
      ctx.quadraticCurveTo(cx + 30, cy - 40, ex, ey)
      ctx.stroke()
      ctx.strokeStyle = '#FFFFFF'
      ctx.lineWidth = 4 * fade + 1
      ctx.stroke()
    } else if (b.kind === 'fireball') {
      const grad = ctx.createRadialGradient(cx, cy, 20, cx, cy, 90 + p * 190)
      grad.addColorStop(0, `rgba(254, 240, 138, ${fade * 0.9})`)
      grad.addColorStop(0.45, `rgba(249, 115, 22, ${fade * 0.78})`)
      grad.addColorStop(1, 'rgba(239, 68, 68, 0)')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(cx, cy, 90 + p * 190, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = fade
      ctx.font = '900 40px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillStyle = '#FEF08A'
      ctx.strokeStyle = '#991B1B'
      ctx.lineWidth = 7
      ctx.strokeText('FIREBALL!! 🔥', cx, cy - 135 - p * 20)
      ctx.fillText('FIREBALL!! 🔥', cx, cy - 135 - p * 20)
    } else if (b.kind === 'teleport' || b.kind === 'water_splash' || b.kind === 'sandwich') {
      const ringCol =
        b.kind === 'teleport' ? '#38BDF8' : b.kind === 'water_splash' ? '#14B8A6' : '#FB923C'
      ctx.globalAlpha = fade * 0.85
      ctx.strokeStyle = ringCol
      ctx.lineWidth = 6
      ctx.beginPath()
      ctx.arc(cx, cy, 65 + p * 165, 0, Math.PI * 2)
      ctx.stroke()
    } else if (b.kind === 'honk') {
      ctx.globalAlpha = fade
      ctx.font = '900 32px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillStyle = '#EF4444'
      ctx.strokeStyle = '#FFFFFF'
      ctx.lineWidth = 6
      ctx.strokeText('BEEP BEEP! 🚗', cx, cy - 130 - p * 25)
      ctx.fillText('BEEP BEEP! 🚗', cx, cy - 130 - p * 25)
    }

    ctx.restore()
  }
}

function drawGlobalConfetti(ctx: CanvasRenderingContext2D, w: number, h: number, elapsed: number): void {
  if (elapsed < 0) return
  const colors = ['#FACC15', '#EF4444', '#22C55E', '#3B82F6', '#F97316', '#A855F7', '#EC4899']
  const count = 95
  for (let i = 0; i < count; i++) {
    const seed = (i * 2654435761) >>> 0
    const xBase = (seed % 1000) / 1000
    const speed = 120 + ((seed >> 8) % 180)
    const sway = 22 + ((seed >> 16) % 40)
    const y = ((elapsed * speed + ((seed >> 4) % 720)) % (h + 60)) - 30
    const x = xBase * w + Math.sin(elapsed * 3.2 + i) * sway
    const rot = elapsed * 4.5 + i
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(rot)
    ctx.fillStyle = colors[i % colors.length]
    ctx.fillRect(-6, -4, 12, 8)
    ctx.restore()
  }
}

// DOM Elements
const rootEl = document.getElementById('studio-root')!
const stepPillEl = document.getElementById('step-pill')!
const stepTitleEl = document.getElementById('step-title')!
const holdPillEl = document.getElementById('hold-pill')!
const sidebarEl = document.getElementById('sidebar-panel')!
const subtitleEl = document.getElementById('subtitle-text')!
const chapterOverlayEl = document.getElementById('chapter-overlay')!
const splashBadgeEl = document.getElementById('splash-badge')!
const splashTitleEl = document.getElementById('splash-title')!
const splashSubEl = document.getElementById('splash-sub')!
const splashHoldEl = document.getElementById('splash-hold')!

const stageLeftEl = document.querySelector('.stage-left') as HTMLElement
const splashSlotEl = document.getElementById('splash-cube-slot') as HTMLElement
const webglHost = document.getElementById('webgl-host')!
const fxCanvas = document.getElementById('fx-canvas') as HTMLCanvasElement
const globalFxCanvas = document.getElementById('global-fx-canvas') as HTMLCanvasElement
const calloutsEl = document.getElementById('callouts-layer')!
const activeMoveBadgeEl = document.getElementById('active-move-badge')!

// Keep DOM overlays hidden during backdrop capture (we paint 3D cube + FX + callouts directly on composite canvas!)
webglHost.style.display = 'none'
fxCanvas.style.display = 'none'
globalFxCanvas.style.display = 'none'
calloutsEl.style.display = 'none'
activeMoveBadgeEl.style.display = 'none'

const mainCube = new FastCube3DCanvas(700, 536)
const splashCube = new FastCube3DCanvas(440, 440)

// Full 1280x720 offscreen composite canvas (zero DOM repaint, native 60-120fps Skia Canvas 2D!)
const compCanvas = document.createElement('canvas')
compCanvas.width = 1280
compCanvas.height = 720
const compCtx = compCanvas.getContext('2d')!

let timeline: ResolvedTimeline | null = null
const backdropMap = new Map<string, HTMLImageElement>()

interface FrameSnapshot {
  beat: ResolvedBeat
  beatElapsed: number
  beatFrac: number
  domKey: string
  activeMoveTrackIdx: number | null
  renderCubeState: ResolvedBeat['cubeState']
  animMove: Move | null
  animProgress: number
  arrowMove: Move | null
  activeHighlights?: string[]
  badgeMove: Move | null
  completedMoves: number
  activeBursts: { kind: VisualBurstKind; progress: number }[]
  shakeX: number
  shakeY: number
  confettiElapsed: number
  cam: Required<CameraPose>
  camMoving: boolean
}

function findBeatAt(tSec: number): ResolvedBeat {
  const tl = timeline!
  for (let i = 0; i < tl.beats.length; i++) {
    const b = tl.beats[i]
    if (tSec < b.endSec || i === tl.beats.length - 1) return b
  }
  return tl.beats[tl.beats.length - 1]
}

function evaluateFrame(tSec: number): FrameSnapshot {
  const beat = findBeatAt(tSec)
  const beatElapsed = Math.max(0, tSec - beat.startSec)
  const beatFrac = beat.durationSec > 0 ? Math.min(1, beatElapsed / beat.durationSec) : 0

  let renderCubeState = beat.cubeState
  let animMove: Move | null = null
  let animProgress = 0
  let arrowMove: Move | null = beat.previewMove ?? null
  let activeHighlights = beat.highlightCubies
  let activeMoveTrackIdx: number | null = null
  let badgeMove: Move | null = null
  let completedMoves = 0

  const activeBursts: { kind: VisualBurstKind; progress: number }[] = []
  let shakeX = 0
  let shakeY = 0
  let confettiElapsed = -1

  for (const bc of beat.burstCues ?? []) {
    const dt = beatElapsed - bc.delaySec
    if (bc.kind === 'confetti' && dt >= 0) {
      confettiElapsed = dt
    } else if (dt >= 0 && dt <= bc.durationSec) {
      activeBursts.push({ kind: bc.kind, progress: dt / bc.durationSec })
      if (bc.kind === 'bobomb_boom' && dt < 0.45) {
        const amp = (1 - dt / 0.45) * 0.24
        shakeX = Math.sin(dt * 95) * amp
        shakeY = Math.cos(dt * 115) * amp
      }
    }
  }

  for (let i = 0; i < beat.moves.length; i++) {
    const m = beat.moves[i]
    if (tSec < m.startSec) {
      if (m.startSec - tSec <= 0.65 && arrowMove === null) {
        arrowMove = m.move
      }
      if (m.highlightBefore && i === 0) {
        activeHighlights = m.highlightBefore
      }
      break
    } else if (tSec >= m.startSec && tSec < m.endSec) {
      renderCubeState = m.stateBefore
      animMove = m.move
      animProgress = (tSec - m.startSec) / Math.max(0.001, m.endSec - m.startSec)
      arrowMove = m.move
      badgeMove = m.move
      if (m.highlightBefore) activeHighlights = m.highlightBefore
      if (m.moveTrackIndex !== undefined) activeMoveTrackIdx = m.moveTrackIndex
      if (m.burst && m.burst !== 'none') {
        const bDur = m.burst === 'bobomb_boom' ? 1.1 : 0.85
        const bdt = tSec - m.startSec
        if (bdt <= bDur) {
          activeBursts.push({ kind: m.burst, progress: bdt / bDur })
          if (m.burst === 'bobomb_boom' && bdt < 0.45) {
            const amp = (1 - bdt / 0.45) * 0.25
            shakeX = Math.sin(bdt * 95) * amp
            shakeY = Math.cos(bdt * 115) * amp
          }
        }
      }
      break
    } else {
      completedMoves = i + 1
      renderCubeState = m.stateAfter
      arrowMove = null
      if (m.highlightAfter) activeHighlights = m.highlightAfter
      if (m.moveTrackIndex !== undefined) activeMoveTrackIdx = m.moveTrackIndex + 1
      if (m.burst && m.burst !== 'none') {
        const bDur = m.burst === 'bobomb_boom' ? 1.15 : 0.9
        const bdt = tSec - m.startSec
        if (bdt >= 0 && bdt <= bDur) {
          if (m.burst === 'confetti') {
            confettiElapsed = bdt
          } else {
            activeBursts.push({ kind: m.burst, progress: bdt / bDur })
          }
        }
      }
    }
  }

  const camFrom: Required<CameraPose> = {
    azimuth: beat.cameraFrom?.azimuth ?? DEFAULT_CAM.azimuth,
    elevation: beat.cameraFrom?.elevation ?? DEFAULT_CAM.elevation,
    radius: beat.cameraFrom?.radius ? beat.cameraFrom.radius + 1.35 : DEFAULT_CAM.radius,
  }
  const camTo: Required<CameraPose> = {
    azimuth: beat.cameraTo?.azimuth ?? camFrom.azimuth,
    elevation: beat.cameraTo?.elevation ?? camFrom.elevation,
    radius: beat.cameraTo?.radius ? beat.cameraTo.radius + 1.35 : camFrom.radius,
  }
  const camMoving =
    Math.abs(camTo.azimuth - camFrom.azimuth) > 0.005 ||
    Math.abs(camTo.elevation - camFrom.elevation) > 0.005 ||
    Math.abs(camTo.radius - camFrom.radius) > 0.01 ||
    Boolean(beat.orbitSpinSpeed)

  const camEase = easeInOutCubic(beatFrac)
  const spinExtra = (beat.orbitSpinSpeed ?? 0) * beatElapsed
  const cam: Required<CameraPose> = {
    azimuth: camFrom.azimuth + (camTo.azimuth - camFrom.azimuth) * camEase + spinExtra,
    elevation: camFrom.elevation + (camTo.elevation - camFrom.elevation) * camEase,
    radius: camFrom.radius + (camTo.radius - camFrom.radius) * camEase,
  }

  const domKey = beat.isChapterCard
    ? `splash:${beat.id}`
    : `${beat.id}:${activeMoveTrackIdx ?? 'base'}`

  return {
    beat,
    beatElapsed,
    beatFrac,
    domKey,
    activeMoveTrackIdx,
    renderCubeState,
    animMove,
    animProgress,
    arrowMove,
    activeHighlights,
    badgeMove,
    completedMoves,
    activeBursts,
    shakeX,
    shakeY,
    confettiElapsed,
    cam,
    camMoving,
  }
}

function applyDomForSnapshot(snap: FrameSnapshot): void {
  const beat = snap.beat
  rootEl.className = `theme-${beat.theme}`
  if (beat.isChapterCard) {
    chapterOverlayEl.classList.add('visible')
    splashBadgeEl.textContent = `${beat.chapterEmoji ? beat.chapterEmoji + ' ' : ''}${beat.chapterBadge}`
    splashTitleEl.textContent = beat.chapterTitle
    splashSubEl.textContent = beat.chapterSubtitle ?? ''
    splashHoldEl.textContent = beat.holdCue
  } else {
    chapterOverlayEl.classList.remove('visible')
    stepPillEl.textContent = beat.chapterBadge
    stepTitleEl.textContent = beat.chapterTitle
    holdPillEl.textContent = beat.holdCue
    sidebarEl.innerHTML = renderSidebarHtml(beat.sidebar, snap.activeMoveTrackIdx)
    subtitleEl.innerHTML = formatRichText(beat.subtitleText)
  }
}

function canvasToJpegBlob(cvs: HTMLCanvasElement, quality = 0.9): Promise<Blob> {
  return new Promise((resolve, reject) => {
    cvs.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('toBlob failed'))
    }, 'image/jpeg', quality)
  })
}

declare global {
  interface Window {
    __STUDIO: {
      ready: boolean
      loadTimeline: (tl: ResolvedTimeline) => void
      collectBackdropsForRange: (startFrame: number, endFrame: number) => { domKey: string; tSec: number }[]
      prepareDomAt: (tSec: number) => string
      registerBackdrop: (domKey: string, dataUrl: string) => Promise<void>
      streamFrames: (
        startFrame: number,
        endFrame: number,
        postUrl: string,
        qaFrame: number,
        qaUrl: string,
      ) => Promise<{ total: number; rendered: number }>
    }
  }
}

window.__STUDIO = {
  ready: true,
  loadTimeline(tl: ResolvedTimeline) {
    timeline = tl
    backdropMap.clear()
  },
  collectBackdropsForRange(startFrame: number, endFrame: number) {
    const fps = timeline!.fps
    const seen = new Set<string>()
    const out: { domKey: string; tSec: number }[] = []
    for (let f = startFrame; f < endFrame; f++) {
      const t = f / fps
      const snap = evaluateFrame(t)
      if (!seen.has(snap.domKey)) {
        seen.add(snap.domKey)
        out.push({ domKey: snap.domKey, tSec: t })
      }
    }
    return out
  },
  prepareDomAt(tSec: number): string {
    const snap = evaluateFrame(tSec)
    applyDomForSnapshot(snap)
    return snap.domKey
  },
  async registerBackdrop(domKey: string, dataUrl: string): Promise<void> {
    const img = new Image()
    img.src = dataUrl
    await img.decode()
    backdropMap.set(domKey, img)
  },
  async streamFrames(
    startFrame: number,
    endFrame: number,
    postUrl: string,
    qaFrame: number,
    qaUrl: string,
  ): Promise<{ total: number; rendered: number }> {
    const fps = timeline!.fps
    // Measure exact canvas placement rects once (for both normal stage and chapter splash)
    chapterOverlayEl.classList.remove('visible')
    const stRect = stageLeftEl.getBoundingClientRect()
    chapterOverlayEl.classList.add('visible')
    const spRect = splashSlotEl.getBoundingClientRect()
    chapterOverlayEl.classList.remove('visible')

    const stageX = Math.round(stRect.left)
    const stageY = Math.round(stRect.top)
    const stageW = Math.round(stRect.width)
    const stageH = Math.round(stRect.height)
    const splashX = Math.round(spRect.left)
    const splashY = Math.round(spRect.top)
    const splashW = Math.round(spRect.width)
    const splashH = Math.round(spRect.height)

    let lastStaticSig = ''
    let lastBlob: Blob | null = null
    let rendered = 0

    for (let f = startFrame; f < endFrame; f++) {
      const tSec = f / fps
      const snap = evaluateFrame(tSec)
      const calloutIntro = (snap.beat.callouts?.length ?? 0) > 0 && snap.beatElapsed < 0.65
      const hasDynamic =
        snap.animMove !== null ||
        snap.activeBursts.length > 0 ||
        snap.confettiElapsed >= 0 ||
        calloutIntro ||
        snap.camMoving ||
        Boolean(snap.beat.isChapterCard)

      const staticSig = `${snap.domKey}|${snap.completedMoves}|${snap.arrowMove ?? ''}|${snap.badgeMove ?? ''}`

      let blob: Blob
      if (!hasDynamic && lastBlob !== null && staticSig === lastStaticSig) {
        blob = lastBlob
      } else {
        const bg = backdropMap.get(snap.domKey)
        if (bg) {
          compCtx.drawImage(bg, 0, 0, 1280, 720)
        } else {
          compCtx.fillStyle = '#0f172a'
          compCtx.fillRect(0, 0, 1280, 720)
        }

        if (snap.beat.isChapterCard) {
          splashCube.renderState({
            state: snap.renderCubeState,
            animMove: null,
            animProgress: 0,
            arrowMove: null,
            stageMask: snap.beat.stageMask ?? null,
            highlightCubies: snap.activeHighlights,
            cam: { azimuth: 0.56 + snap.beatElapsed * 0.72, elevation: 0.44, radius: 8.5 },
            tSec,
          })
          compCtx.drawImage(splashCube.canvas, splashX, splashY, splashW, splashH)
        } else {
          mainCube.renderState({
            state: snap.renderCubeState,
            animMove: snap.animMove,
            animProgress: snap.animProgress,
            arrowMove: snap.arrowMove,
            stageMask: snap.beat.stageMask ?? null,
            highlightCubies: snap.activeHighlights,
            cam: snap.cam,
            tSec,
            shakeOffset: { x: snap.shakeX, y: snap.shakeY },
          })
          compCtx.save()
          drawRoundedRect(compCtx, stageX + 3, stageY + 3, stageW - 6, stageH - 6, 23)
          compCtx.clip()
          compCtx.drawImage(mainCube.canvas, stageX, stageY, stageW, stageH)
          compCtx.translate(stageX, stageY)
          drawStageFx(compCtx, stageW, stageH, snap.activeBursts)
          drawCalloutsOnCanvas(compCtx, stageW, stageH, snap.beat.callouts, snap.beatElapsed)
          drawActiveMoveBadgeOnCanvas(compCtx, snap.badgeMove)
          compCtx.restore()
        }

        if (snap.confettiElapsed >= 0) {
          drawGlobalConfetti(compCtx, 1280, 720, snap.confettiElapsed)
        }

        blob = await canvasToJpegBlob(compCanvas, 0.9)
        lastBlob = blob
        lastStaticSig = hasDynamic ? '' : staticSig
        rendered++
      }

      const res = await fetch(postUrl, { method: 'POST', body: blob })
      if (!res.ok) throw new Error(`POST frame failed: ${res.status}`)
      if (f === qaFrame) {
        await fetch(qaUrl, { method: 'POST', body: blob })
      }
    }

    return { total: endFrame - startFrame, rendered }
  },
}
