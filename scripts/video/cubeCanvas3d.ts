import { FACELET_GEOMETRY, MOVE_INFO } from '../../src/cube/cubeModel'
import { getVisibleFaceletsForStage } from '../../src/cube/stageMask'
import type { BeginnerStageId, Color, CubeState, Move } from '../../src/cube/types'
import type { CameraPose } from './types'

interface Vec3 {
  x: number
  y: number
  z: number
}

const STICKER_RGB: Record<Color, [number, number, number]> = {
  W: [248, 250, 252],
  Y: [250, 204, 21],
  G: [34, 197, 94],
  B: [37, 99, 235],
  R: [239, 68, 68],
  O: [249, 115, 22],
}

const MASKED_RGB: [number, number, number] = [100, 116, 139]

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t))
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }
}
function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }
}
function scale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s }
}
function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z
}
function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  }
}
function norm(a: Vec3): Vec3 {
  const len = Math.hypot(a.x, a.y, a.z) || 1
  return { x: a.x / len, y: a.y / len, z: a.z / len }
}

function rotateAxis(v: Vec3, axis: 'x' | 'y' | 'z', rad: number): Vec3 {
  if (rad === 0) return v
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  if (axis === 'x') {
    return { x: v.x, y: v.y * c - v.z * s, z: v.y * s + v.z * c }
  }
  if (axis === 'y') {
    return { x: v.x * c + v.z * s, y: v.y, z: -v.x * s + v.z * c }
  }
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c, z: v.z }
}

interface FaceTemplate {
  normal: Vec3
  u: Vec3
  v: Vec3
  key: string
}

const CUBE_FACES: readonly FaceTemplate[] = [
  { normal: { x: 0, y: 1, z: 0 }, u: { x: 1, y: 0, z: 0 }, v: { x: 0, y: 0, z: 1 }, key: '0,1,0' },
  { normal: { x: 0, y: -1, z: 0 }, u: { x: 1, y: 0, z: 0 }, v: { x: 0, y: 0, z: -1 }, key: '0,-1,0' },
  { normal: { x: 0, y: 0, z: 1 }, u: { x: 1, y: 0, z: 0 }, v: { x: 0, y: -1, z: 0 }, key: '0,0,1' },
  { normal: { x: 0, y: 0, z: -1 }, u: { x: -1, y: 0, z: 0 }, v: { x: 0, y: -1, z: 0 }, key: '0,0,-1' },
  { normal: { x: 1, y: 0, z: 0 }, u: { x: 0, y: 0, z: -1 }, v: { x: 0, y: -1, z: 0 }, key: '1,0,0' },
  { normal: { x: -1, y: 0, z: 0 }, u: { x: 0, y: 0, z: 1 }, v: { x: 0, y: -1, z: 0 }, key: '-1,0,0' },
]

// Map "x,y,z|nx,ny,nz" -> facelet index (0..53)
const FACELET_INDEX_MAP = new Map<string, number>()
for (const fg of FACELET_GEOMETRY) {
  FACELET_INDEX_MAP.set(
    `${fg.pos.x},${fg.pos.y},${fg.pos.z}|${fg.normal.x},${fg.normal.y},${fg.normal.z}`,
    fg.index,
  )
}

interface CubieDesc {
  key: string
  pos: Vec3
}
const ALL_CUBIES: CubieDesc[] = []
for (let x = -1; x <= 1; x++) {
  for (let y = -1; y <= 1; y++) {
    for (let z = -1; z <= 1; z++) {
      ALL_CUBIES.push({ key: `${x},${y},${z}`, pos: { x, y, z } })
    }
  }
}

const KEY_LIGHT = norm({ x: 0.45, y: 0.78, z: 0.62 })
const FILL_LIGHT = norm({ x: -0.65, y: -0.25, z: 0.55 })
const BOTTOM_LIGHT = norm({ x: 0.2, y: -0.9, z: 0.35 })
const REAR_LIGHT = norm({ x: -0.25, y: 0.45, z: -0.85 })

function shadeRgb(
  base: [number, number, number],
  normal: Vec3,
  isHighlighted: boolean,
  dimToSlate: number,
): string {
  const ndl1 = Math.max(0, dot(normal, KEY_LIGHT))
  const ndl2 = Math.max(0, dot(normal, FILL_LIGHT))
  const ndl3 = Math.max(0, dot(normal, BOTTOM_LIGHT))
  const ndl4 = Math.max(0, dot(normal, REAR_LIGHT))
  const light = Math.min(
    1.18,
    0.58 + ndl1 * 0.44 + ndl2 * 0.16 + ndl3 * 0.18 + ndl4 * 0.34 + (isHighlighted ? 0.12 : 0),
  )
  let r = base[0]
  let g = base[1]
  let b = base[2]
  if (dimToSlate > 0) {
    r = r * (1 - dimToSlate) + 51 * dimToSlate
    g = g * (1 - dimToSlate) + 65 * dimToSlate
    b = b * (1 - dimToSlate) + 85 * dimToSlate
  }
  const rr = Math.max(0, Math.min(255, Math.round(r * light)))
  const gg = Math.max(0, Math.min(255, Math.round(g * light)))
  const bb = Math.max(0, Math.min(255, Math.round(b * light)))
  return `rgb(${rr},${gg},${bb})`
}

function drawRoundedQuad(
  ctx: CanvasRenderingContext2D,
  pts: [number, number][],
  cornerFrac: number,
): void {
  ctx.beginPath()
  for (let i = 0; i < 4; i++) {
    const prev = pts[(i + 3) % 4]
    const curr = pts[i]
    const next = pts[(i + 1) % 4]
    const p1x = curr[0] + (prev[0] - curr[0]) * cornerFrac
    const p1y = curr[1] + (prev[1] - curr[1]) * cornerFrac
    const p2x = curr[0] + (next[0] - curr[0]) * cornerFrac
    const p2y = curr[1] + (next[1] - curr[1]) * cornerFrac
    if (i === 0) ctx.moveTo(p1x, p1y)
    else ctx.lineTo(p1x, p1y)
    ctx.quadraticCurveTo(curr[0], curr[1], p2x, p2y)
  }
  ctx.closePath()
}

export class FastCube3DCanvas {
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
  width: number
  height: number

  constructor(width: number, height: number) {
    this.width = width
    this.height = height
    this.canvas = document.createElement('canvas')
    this.canvas.width = width
    this.canvas.height = height
    this.ctx = this.canvas.getContext('2d')!
  }

  renderState(params: {
    state: CubeState
    animMove: Move | null
    animProgress: number
    arrowMove: Move | null
    stageMask: BeginnerStageId | null
    highlightCubies?: string[]
    cam: Required<CameraPose>
    tSec: number
    shakeOffset?: { x: number; y: number }
  }): void {
    const ctx = this.ctx
    const w = this.width
    const h = this.height
    ctx.clearRect(0, 0, w, h)

    // Camera basis
    const cosEl = Math.cos(params.cam.elevation)
    const r = params.cam.radius
    const sx = params.shakeOffset?.x ?? 0
    const sy = params.shakeOffset?.y ?? 0
    const camPos: Vec3 = {
      x: r * cosEl * Math.sin(params.cam.azimuth) + sx,
      y: r * Math.sin(params.cam.elevation) + sy,
      z: r * cosEl * Math.cos(params.cam.azimuth),
    }
    const target: Vec3 = { x: sx * 0.25, y: sy * 0.25, z: 0 }
    const forward = norm(sub(target, camPos))
    const worldUp: Vec3 = { x: 0, y: 1, z: 0 }
    const right = norm(cross(forward, worldUp))
    const up = cross(right, forward)

    const fovRad = (34 * Math.PI) / 180
    const focal = (h * 0.5) / Math.tan(fovRad * 0.5)

    const project = (pt: Vec3): { x: number; y: number; depth: number } => {
      const rel = sub(pt, camPos)
      const z = dot(rel, forward)
      const x = dot(rel, right)
      const y = dot(rel, up)
      const invZ = focal / Math.max(0.2, z)
      return {
        x: w * 0.5 + x * invZ,
        y: h * 0.5 - y * invZ,
        depth: z,
      }
    }

    // Soft studio ambient ground shadow underneath cube
    const shadowGrad = ctx.createRadialGradient(w * 0.5, h * 0.86, 12, w * 0.5, h * 0.86, w * 0.28)
    shadowGrad.addColorStop(0, 'rgba(15, 23, 42, 0.22)')
    shadowGrad.addColorStop(1, 'rgba(15, 23, 42, 0)')
    ctx.fillStyle = shadowGrad
    ctx.beginPath()
    ctx.ellipse(w * 0.5, h * 0.86, w * 0.28, h * 0.065, 0, 0, Math.PI * 2)
    ctx.fill()

    const hlSet =
      params.highlightCubies && params.highlightCubies.length > 0
        ? new Set(params.highlightCubies)
        : null
    const visibleMask = params.stageMask
      ? getVisibleFaceletsForStage(params.state, params.stageMask)
      : null

    const hasAnim = params.animMove !== null && params.animProgress > 0 && params.animProgress < 1
    const moveInfo = hasAnim ? MOVE_INFO[params.animMove!] : null
    const moveRad = hasAnim && moveInfo ? moveInfo.angleRad * easeInOutCubic(params.animProgress) : 0

    interface DrawQuad {
      sortDepth: number
      bodyPts: [number, number][]
      stickerPts: [number, number][] | null
      bodyFill: string
      bodyStroke: string
      stickerFill: string | null
      isHl: boolean
    }

    const quads: DrawQuad[] = []
    const halfBody = 0.478
    const halfSticker = 0.402
    const stickerLift = 0.483
    const bodyLift = 0.478

    for (const cubie of ALL_CUBIES) {
      const inMove =
        hasAnim &&
        moveInfo !== null &&
        (moveInfo.layer === null || cubie.pos[moveInfo.axis] === moveInfo.layer)
      const cPos = inMove && moveInfo ? rotateAxis(cubie.pos, moveInfo.axis, moveRad) : cubie.pos
      const isHl = hlSet ? hlSet.has(cubie.key) : false
      const dimAmt = hlSet && !isHl ? 0.36 : 0

      for (const face of CUBE_FACES) {
        const n = inMove && moveInfo ? rotateAxis(face.normal, moveInfo.axis, moveRad) : face.normal
        const faceCenter = add(cPos, scale(n, bodyLift))
        const toCam = sub(camPos, faceCenter)
        if (dot(n, toCam) <= 0.02) continue

        const u = inMove && moveInfo ? rotateAxis(face.u, moveInfo.axis, moveRad) : face.u
        const v = inMove && moveInfo ? rotateAxis(face.v, moveInfo.axis, moveRad) : face.v

        const bCorners: [number, number][] = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([su, sv]) => {
          const p = add(faceCenter, add(scale(u, su * halfBody), scale(v, sv * halfBody)))
          const pr = project(p)
          return [pr.x, pr.y]
        })

        const faceletIdx = FACELET_INDEX_MAP.get(`${cubie.key}|${face.key}`)
        let stickerPts: [number, number][] | null = null
        let stickerFill: string | null = null

        if (faceletIdx !== undefined) {
          const sCenter = add(cPos, scale(n, stickerLift))
          stickerPts = [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ].map(([su, sv]) => {
            const p = add(sCenter, add(scale(u, su * halfSticker), scale(v, sv * halfSticker)))
            const pr = project(p)
            return [pr.x, pr.y]
          })
          const vis = visibleMask ? visibleMask[faceletIdx] : true
          if (!vis) {
            stickerFill = shadeRgb(MASKED_RGB, n, false, 0)
          } else {
            const col = params.state[faceletIdx]
            stickerFill = shadeRgb(STICKER_RGB[col], n, isHl, dimAmt)
          }
        }

        const prFace = project(faceCenter)
        const prCubie = project(cPos)
        // Sort primarily by cubie depth (plus subtle face offset) for artifact-free painter's ordering!
        const sortDepth = prCubie.depth * 0.72 + prFace.depth * 0.28

        const bodyBase: [number, number, number] = isHl ? [78, 56, 22] : [20, 28, 42]
        quads.push({
          sortDepth,
          bodyPts: bCorners,
          stickerPts,
          bodyFill: shadeRgb(bodyBase, n, isHl, 0),
          bodyStroke: isHl ? '#F59E0B' : '#0F172A',
          stickerFill,
          isHl,
        })
      }
    }

    // Back-to-front painter's sort
    quads.sort((a, b) => b.sortDepth - a.sortDepth)

    ctx.lineJoin = 'round'
    for (const q of quads) {
      drawRoundedQuad(ctx, q.bodyPts, 0.14)
      ctx.fillStyle = q.bodyFill
      ctx.fill()
      ctx.lineWidth = q.isHl ? 2.4 : 1.4
      ctx.strokeStyle = q.bodyStroke
      ctx.stroke()

      if (q.stickerPts && q.stickerFill) {
        drawRoundedQuad(ctx, q.stickerPts, 0.19)
        ctx.fillStyle = q.stickerFill
        ctx.fill()
        ctx.lineWidth = 1.0
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.24)'
        ctx.stroke()
      }
    }

    // Draw glowing 3D projected curved directional arrow on top!
    if (params.arrowMove) {
      this.drawArrow3D(ctx, params.arrowMove, project, params.tSec)
    }
  }

  private drawArrow3D(
    ctx: CanvasRenderingContext2D,
    move: Move,
    project: (pt: Vec3) => { x: number; y: number; depth: number },
    tSec: number,
  ): void {
    const info = MOVE_INFO[move]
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
      startAngle = info.angleRad > 0 ? -0.15 : 1.05
    } else {
      axisVec = { x: 0, y: 0, z: 1 }
      uVec = { x: 1, y: 0, z: 0 }
      vVec = { x: 0, y: 1, z: 0 }
      startAngle = info.angleRad > 0 ? 0.35 : 1.35
    }

    const isDouble = Math.abs(Math.abs(info.angleRad) - Math.PI) < 0.05
    const isMiddleSlice = info.layer === 0
    const sign = info.angleRad >= 0 ? 1 : -1
    const arcSpan = isDouble ? 1.52 : 1.08
    const pulse = 1 + Math.sin(tSec * 6.5) * 0.025
    const radius = (info.isWholeCube ? 2.48 : isMiddleSlice ? 2.34 : 2.24) * pulse
    const layerOffset = info.layer === null ? 0 : info.layer * 1.02

    const pts2d: { x: number; y: number }[] = []
    const segs = 22
    for (let i = 0; i <= segs; i++) {
      const t = i / segs
      const theta = startAngle + sign * arcSpan * t
      const pt = add(
        scale(axisVec, layerOffset),
        add(scale(uVec, Math.cos(theta) * radius), scale(vVec, Math.sin(theta) * radius)),
      )
      const pr = project(pt)
      pts2d.push({ x: pr.x, y: pr.y })
    }

    const mainCol = info.isWholeCube ? '#0EA5E9' : isMiddleSlice ? '#10B981' : '#F59E0B'
    const hiCol = info.isWholeCube ? '#BAE6FD' : isMiddleSlice ? '#A7F3D0' : '#FEF08A'

    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    // Outer contrast outline
    ctx.beginPath()
    pts2d.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
    ctx.lineWidth = 17
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)'
    ctx.stroke()

    // Vivid colored body
    ctx.lineWidth = 11.5
    ctx.strokeStyle = mainCol
    ctx.stroke()

    // Inner bright sheen
    ctx.lineWidth = 3.5
    ctx.strokeStyle = hiCol
    ctx.stroke()

    // Crisp arrowhead at end tangent
    const end = pts2d[pts2d.length - 1]
    const prev = pts2d[pts2d.length - 3]
    const ang = Math.atan2(end.y - prev.y, end.x - prev.x)
    const tipX = end.x + Math.cos(ang) * 16
    const tipY = end.y + Math.sin(ang) * 16
    const baseL = {
      x: end.x + Math.cos(ang + 2.35) * 18,
      y: end.y + Math.sin(ang + 2.35) * 18,
    }
    const baseR = {
      x: end.x + Math.cos(ang - 2.35) * 18,
      y: end.y + Math.sin(ang - 2.35) * 18,
    }

    ctx.beginPath()
    ctx.moveTo(tipX, tipY)
    ctx.lineTo(baseL.x, baseL.y)
    ctx.lineTo(baseR.x, baseR.y)
    ctx.closePath()
    ctx.fillStyle = mainCol
    ctx.fill()
    ctx.lineWidth = 3.5
    ctx.strokeStyle = '#0F172A'
    ctx.stroke()
    ctx.restore()
  }
}
