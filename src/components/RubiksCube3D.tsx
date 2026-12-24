import React, { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { Eye, RotateCcw } from 'lucide-react'
import { applyMove, FACELET_GEOMETRY, MOVE_INFO } from '../cube/cubeModel'
import { getVisibleFaceletsForStage } from '../cube/stageMask'
import { COLOR_INFO, type BeginnerStageId, type Color, type CubeState, type Move } from '../cube/types'
import type { PlaybackSpeed } from '../utils/storage'

export interface RubiksCube3DProps {
  state: CubeState
  /** Move currently being animated (starts from `state`, ends after applying `activeMove`) */
  activeMove?: Move | null
  /** Increment this counter to trigger a fresh animation of `activeMove` */
  animationNonce?: number
  /** Optional static directional arrow showing the upcoming move before pressing Next */
  previewMove?: Move | null
  speed?: PlaybackSpeed
  /** Cubie coordinate keys ("x,y,z") to highlight brightly */
  highlightCubies?: string[]
  /** Optional Beginner stage focus mask (grays out future-step pieces so kids focus on the current step!) */
  stageMask?: BeginnerStageId | null
  /** Show a 1-tap "Peek Bottom" button to view the bottom White Cross / White Layer */
  showPeekBottom?: boolean
  /** Called right when the activeMove animation finishes */
  onAnimationComplete?: () => void
  /** Optional compact mode for smaller cards */
  compact?: boolean
  /** Optional accessible label */
  ariaLabel?: string
}

const STICKER_HEX: Record<Color, number> = {
  W: 0xf8fafc,
  Y: 0xfacc15,
  G: 0x22c55e,
  B: 0x2563eb,
  R: 0xef4444,
  O: 0xf97316,
}

const MASKED_STICKER_HEX = 0x5b677a
const DEFAULT_AZIMUTH = 0.56 // ~32 deg right of front
const DEFAULT_ELEVATION = 0.44 // ~25 deg above front
const PEEK_BOTTOM_ELEVATION = -0.82 // ~47 deg below front (clear view of bottom White Cross!)
const CAMERA_RADIUS = 8.1

function createRoundedSquareShape(size: number, radius: number): THREE.Shape {
  const half = size / 2
  const r = Math.min(radius, half * 0.45)
  const shape = new THREE.Shape()
  shape.moveTo(-half + r, -half)
  shape.lineTo(half - r, -half)
  shape.quadraticCurveTo(half, -half, half, -half + r)
  shape.lineTo(half, half - r)
  shape.quadraticCurveTo(half, half, half - r, half)
  shape.lineTo(-half + r, half)
  shape.quadraticCurveTo(-half, half, -half, half - r)
  shape.lineTo(-half, -half + r)
  shape.quadraticCurveTo(-half, -half, -half + r, -half)
  return shape
}

function createBeveledCubieGeometry(): THREE.ExtrudeGeometry {
  const shape = createRoundedSquareShape(0.84, 0.1)
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.84,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.055,
    bevelThickness: 0.055,
  })
  geo.center()
  return geo
}

function createStickerGeometry(): THREE.ShapeGeometry {
  const shape = createRoundedSquareShape(0.79, 0.11)
  return new THREE.ShapeGeometry(shape, 5)
}

function buildDirectionalArrowGroup(move: Move): THREE.Group {
  const info = MOVE_INFO[move]
  const group = new THREE.Group()

  // Basis vectors u, v such that u x v = +axis (right-hand rule)
  let axisVec: THREE.Vector3
  let uVec: THREE.Vector3
  let vVec: THREE.Vector3
  let startAngle = 0

  if (info.axis === 'x') {
    axisVec = new THREE.Vector3(1, 0, 0)
    uVec = new THREE.Vector3(0, 1, 0)
    vVec = new THREE.Vector3(0, 0, 1)
    // Put arc on front-top side (+y, +z)
    startAngle = info.angleRad > 0 ? 0.35 : 1.25
  } else if (info.axis === 'y') {
    axisVec = new THREE.Vector3(0, 1, 0)
    uVec = new THREE.Vector3(0, 0, 1)
    vVec = new THREE.Vector3(1, 0, 0)
    // Put arc on front-right side (+z, +x)
    startAngle = info.angleRad > 0 ? -0.15 : 1.05
  } else {
    axisVec = new THREE.Vector3(0, 0, 1)
    uVec = new THREE.Vector3(1, 0, 0)
    vVec = new THREE.Vector3(0, 1, 0)
    // Put arc on top-right side (+x, +y)
    startAngle = info.angleRad > 0 ? 0.35 : 1.35
  }

  const isDouble = Math.abs(Math.abs(info.angleRad) - Math.PI) < 0.05
  const isMiddleSlice = info.layer === 0
  const sign = info.angleRad >= 0 ? 1 : -1
  const arcSpan = isDouble ? 1.48 : 1.05
  const radius = info.isWholeCube ? 2.52 : isMiddleSlice ? 2.38 : 2.28
  const layerOffset = info.layer === null ? 0 : info.layer * 1.02

  const curvePoints: THREE.Vector3[] = []
  const segments = 24
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    const theta = startAngle + sign * arcSpan * t
    const pt = new THREE.Vector3()
      .addScaledVector(axisVec, layerOffset)
      .addScaledVector(uVec, Math.cos(theta) * radius)
      .addScaledVector(vVec, Math.sin(theta) * radius)
    curvePoints.push(pt)
  }

  const curve = new THREE.CatmullRomCurve3(curvePoints)
  const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.085, 10, false)
  const arrowColor = info.isWholeCube ? 0x0ea5e9 : isMiddleSlice ? 0x10b981 : 0xf59e0b
  const arrowMat = new THREE.MeshStandardMaterial({
    color: arrowColor,
    emissive: arrowColor,
    emissiveIntensity: 0.42,
    roughness: 0.25,
    metalness: 0.1,
  })
  const tubeMesh = new THREE.Mesh(tubeGeo, arrowMat)
  group.add(tubeMesh)

  // Arrowhead cone aligned exactly to end tangent
  const endPt = curvePoints[curvePoints.length - 1]
  const prevPt = curvePoints[curvePoints.length - 2]
  const tangent = new THREE.Vector3().subVectors(endPt, prevPt).normalize()
  const coneGeo = new THREE.ConeGeometry(0.21, 0.42, 14)
  const coneMesh = new THREE.Mesh(coneGeo, arrowMat)
  coneMesh.position.copy(endPt).addScaledVector(tangent, 0.12)
  coneMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent)
  group.add(coneMesh)

  return group
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

interface CubieEntry {
  key: string
  pos: { x: number; y: number; z: number }
  group: THREE.Group
  bodyMat: THREE.MeshStandardMaterial
  stickers: { faceletIndex: number; mat: THREE.MeshStandardMaterial }[]
}

/**
 * Fallback crisp isometric SVG cube rendered only if WebGL is unavailable in an environment.
 */
function FallbackIsoCube({ state }: { state: CubeState }) {
  const cell = (idx: number) => COLOR_INFO[state[idx]].hex
  return (
    <svg viewBox="0 0 240 240" className="cube-svg-fallback" role="img" aria-label="3D Cube Preview">
      <g transform="translate(120, 122)">
        {/* Top face (U: 0..8) */}
        {[0, 1, 2].map((r) =>
          [0, 1, 2].map((c) => {
            const x = (c - r) * 26
            const y = (c + r - 3) * 15 - 24
            const pts = `${x},${y - 13} ${x + 24},${y} ${x},${y + 13} ${x - 24},${y}`
            return (
              <polygon
                key={`u-${r}-${c}`}
                points={pts}
                fill={cell(r * 3 + c)}
                stroke="#1E293B"
                strokeWidth="3"
                strokeLinejoin="round"
              />
            )
          }),
        )}
        {/* Front face (F: 18..26) */}
        {[0, 1, 2].map((r) =>
          [0, 1, 2].map((c) => {
            const x = (c - 3) * 26 + 26
            const y = r * 28 + c * 15 - 8
            const pts = `${x - 24},${y - 13} ${x},${y} ${x},${y + 26} ${x - 24},${y + 13}`
            return (
              <polygon
                key={`f-${r}-${c}`}
                points={pts}
                fill={cell(18 + r * 3 + c)}
                stroke="#1E293B"
                strokeWidth="3"
                strokeLinejoin="round"
              />
            )
          }),
        )}
        {/* Right face (R: 9..17) */}
        {[0, 1, 2].map((r) =>
          [0, 1, 2].map((c) => {
            const x = c * 26
            const y = r * 28 + (2 - c) * 15 - 8
            const pts = `${x},${y} ${x + 24},${y - 13} ${x + 24},${y + 13} ${x},${y + 26}`
            return (
              <polygon
                key={`r-${r}-${c}`}
                points={pts}
                fill={cell(9 + r * 3 + c)}
                stroke="#1E293B"
                strokeWidth="3"
                strokeLinejoin="round"
              />
            )
          }),
        )}
      </g>
    </svg>
  )
}

export const RubiksCube3D: React.FC<RubiksCube3DProps> = ({
  state,
  activeMove = null,
  animationNonce = 0,
  previewMove = null,
  speed = 'normal',
  highlightCubies,
  stageMask = null,
  showPeekBottom = false,
  onAnimationComplete,
  compact = false,
  ariaLabel = 'Interactive 3D Rubik\'s Cube',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [webglFailed, setWebglFailed] = useState(false)
  const [orbitMoved, setOrbitMoved] = useState(false)
  const [peekingBottom, setPeekingBottom] = useState(false)

  // Stable refs for Three.js scene objects
  const cubiesRef = useRef<CubieEntry[]>([])
  const cubeRootRef = useRef<THREE.Group | null>(null)
  const pivotRef = useRef<THREE.Group | null>(null)
  const arrowContainerRef = useRef<THREE.Group | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const onCompleteRef = useRef(onAnimationComplete)
  const stateRef = useRef(state)
  const highlightRef = useRef(highlightCubies)
  const stageMaskRef = useRef(stageMask)
  const speedRef = useRef(speed)

  useEffect(() => {
    onCompleteRef.current = onAnimationComplete
  }, [onAnimationComplete])

  useEffect(() => {
    stateRef.current = state
    highlightRef.current = highlightCubies
    stageMaskRef.current = stageMask
  }, [state, highlightCubies, stageMask])

  useEffect(() => {
    speedRef.current = speed
  }, [speed])

  const orbitRef = useRef({
    azimuth: DEFAULT_AZIMUTH,
    elevation: DEFAULT_ELEVATION,
    targetAzimuth: DEFAULT_AZIMUTH,
    targetElevation: DEFAULT_ELEVATION,
    dragging: false,
    pointerId: -1,
    lastX: 0,
    lastY: 0,
  })

  const animRef = useRef<{
    move: Move | null
    startTime: number
    duration: number
    cubiesInPivot: CubieEntry[]
  }>({
    move: null,
    startTime: 0,
    duration: 500,
    cubiesInPivot: [],
  })

  const applyVisualsToEntries = (
    entries: CubieEntry[],
    cubeState: CubeState,
    hl?: string[],
    maskStage?: BeginnerStageId | null,
  ) => {
    const hlSet = hl && hl.length > 0 ? new Set(hl) : null
    const visibleMask = maskStage ? getVisibleFaceletsForStage(cubeState, maskStage) : null

    for (const entry of entries) {
      const isHighlighted = hlSet ? hlSet.has(entry.key) : false
      const dimFactor = hlSet && !isHighlighted ? 0.72 : 1.0

      entry.bodyMat.color.setHex(isHighlighted ? 0x1e293b : 0x111827)
      entry.bodyMat.emissive.setHex(isHighlighted ? 0xf59e0b : 0x000000)
      entry.bodyMat.emissiveIntensity = isHighlighted ? 0.28 : 0

      for (const st of entry.stickers) {
        const isVisible = visibleMask ? visibleMask[st.faceletIndex] : true
        if (!isVisible) {
          st.mat.color.setHex(MASKED_STICKER_HEX)
          st.mat.emissive.setHex(0x000000)
          st.mat.emissiveIntensity = 0
          continue
        }
        const col = cubeState[st.faceletIndex]
        const baseColor = new THREE.Color(STICKER_HEX[col])
        if (dimFactor < 1) {
          baseColor.lerp(new THREE.Color(0x334155), 1 - dimFactor)
        }
        st.mat.color.copy(baseColor)
        st.mat.emissive.copy(baseColor)
        st.mat.emissiveIntensity = isHighlighted ? 0.16 : 0.03
      }
    }
  }

  const updateArrowHolder = (holder: THREE.Group | null, move: Move | null) => {
    if (!holder) return
    while (holder.children.length > 0) {
      const child = holder.children[0]
      holder.remove(child)
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose()
        const mat = (obj as THREE.Mesh).material
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
        else if (mat) mat.dispose()
      })
    }
    if (move) {
      holder.add(buildDirectionalArrowGroup(move))
    }
  }

  // Initialize Three.js Scene ONCE
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    } catch {
      queueMicrotask(() => setWebglFailed(true))
      return
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    const width = Math.max(container.clientWidth, 240)
    const height = Math.max(container.clientHeight, 240)
    renderer.setSize(width, height)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 50)
    cameraRef.current = camera

    // Warm, bright, playful studio 3-point lighting
    const hemi = new THREE.HemisphereLight(0xffffff, 0xe2e8f0, 1.35)
    scene.add(hemi)

    const keyLight = new THREE.DirectionalLight(0xfffdf7, 1.05)
    keyLight.position.set(5, 8, 7)
    scene.add(keyLight)

    const fillLight = new THREE.DirectionalLight(0xe0f2fe, 0.72)
    fillLight.position.set(-6, -3, 5)
    scene.add(fillLight)

    const bottomFillLight = new THREE.DirectionalLight(0xffffff, 0.92)
    bottomFillLight.position.set(2, -9, 4)
    scene.add(bottomFillLight)

    const rimLight = new THREE.DirectionalLight(0xfef9c3, 0.45)
    rimLight.position.set(-4, 6, -7)
    scene.add(rimLight)

    const cubeRoot = new THREE.Group()
    scene.add(cubeRoot)
    cubeRootRef.current = cubeRoot

    const pivot = new THREE.Group()
    cubeRoot.add(pivot)
    pivotRef.current = pivot

    const arrowContainer = new THREE.Group()
    cubeRoot.add(arrowContainer)
    arrowContainerRef.current = arrowContainer

    // Build 27 cubies with rounded bodies and rounded glossy stickers
    const bodyGeo = createBeveledCubieGeometry()
    const stickerGeo = createStickerGeometry()

    const faceletsByCubie = new Map<string, typeof FACELET_GEOMETRY[number][]>()
    for (const fg of FACELET_GEOMETRY) {
      const k = `${fg.pos.x},${fg.pos.y},${fg.pos.z}`
      const arr = faceletsByCubie.get(k)
      if (arr) arr.push(fg)
      else faceletsByCubie.set(k, [fg])
    }

    const entries: CubieEntry[] = []
    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (let z = -1; z <= 1; z++) {
          const key = `${x},${y},${z}`
          const group = new THREE.Group()
          group.position.set(x, y, z)

          const bodyMat = new THREE.MeshStandardMaterial({
            color: 0x111827,
            roughness: 0.4,
            metalness: 0.06,
          })
          const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat)
          group.add(bodyMesh)

          const stickers: { faceletIndex: number; mat: THREE.MeshStandardMaterial }[] = []
          const cubieFacelets = faceletsByCubie.get(key) ?? []
          for (const fg of cubieFacelets) {
            const mat = new THREE.MeshStandardMaterial({
              color: 0xffffff,
              roughness: 0.38,
              metalness: 0.02,
            })
            const stickerMesh = new THREE.Mesh(stickerGeo, mat)
            const n = new THREE.Vector3(fg.normal.x, fg.normal.y, fg.normal.z)
            stickerMesh.position.copy(n).multiplyScalar(0.492)
            stickerMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n)
            group.add(stickerMesh)
            stickers.push({ faceletIndex: fg.index, mat })
          }

          cubeRoot.add(group)
          entries.push({ key, pos: { x, y, z }, group, bodyMat, stickers })
        }
      }
    }
    cubiesRef.current = entries
    applyVisualsToEntries(entries, state, highlightCubies, stageMask)

    // ResizeObserver for crisp responsive landscape <-> portrait rotation on iPad
    const ro = new ResizeObserver((obsEntries) => {
      for (const e of obsEntries) {
        const w = Math.max(Math.floor(e.contentRect.width), 200)
        const h = Math.max(Math.floor(e.contentRect.height), 200)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        renderer.setSize(w, h)
      }
    })
    ro.observe(container)

    let rafId = 0
    const renderLoop = (now: number) => {
      rafId = window.requestAnimationFrame(renderLoop)

      // Smoothly damp orbit camera with aspect-ratio-safe framing so narrow viewports never clip edges
      const orb = orbitRef.current
      orb.azimuth += (orb.targetAzimuth - orb.azimuth) * 0.16
      orb.elevation += (orb.targetElevation - orb.elevation) * 0.16
      const cosEl = Math.cos(orb.elevation)
      const radius =
        camera.aspect < 1.05
          ? CAMERA_RADIUS * Math.min(1.48, 1.05 / Math.max(camera.aspect, 0.58))
          : CAMERA_RADIUS
      camera.position.set(
        radius * cosEl * Math.sin(orb.azimuth),
        radius * Math.sin(orb.elevation),
        radius * cosEl * Math.cos(orb.azimuth),
      )
      camera.lookAt(0, 0, 0)

      // Gentle breathing pulse on directional arrow
      if (arrowContainer.children.length > 0) {
        const pulse = 1 + Math.sin(now * 0.006) * 0.035
        arrowContainer.scale.setScalar(pulse)
      }

      // Layer turn animation
      const anim = animRef.current
      if (anim.move) {
        const finishedMove = anim.move
        const info = MOVE_INFO[finishedMove]
        const rawT = (now - anim.startTime) / anim.duration
        if (rawT >= 1) {
          // Detach cubies back to canonical integer positions and immediately paint post-move
          // stickers so the current frame renders seamlessly without a 1-frame snap-back flash!
          pivot.rotation.set(0, 0, 0)
          for (const entry of anim.cubiesInPivot) {
            cubeRoot.add(entry.group)
            entry.group.position.set(entry.pos.x, entry.pos.y, entry.pos.z)
            entry.group.rotation.set(0, 0, 0)
          }
          anim.move = null
          anim.cubiesInPivot = []
          applyVisualsToEntries(
            cubiesRef.current,
            applyMove(stateRef.current, finishedMove),
            highlightRef.current,
            stageMaskRef.current,
          )
          onCompleteRef.current?.()
        } else {
          const eased = easeInOutCubic(Math.max(0, rawT))
          pivot.rotation.set(0, 0, 0)
          pivot.rotation[info.axis] = info.angleRad * eased
        }
      }

      renderer.render(scene, camera)
    }
    rafId = window.requestAnimationFrame(renderLoop)

    return () => {
      window.cancelAnimationFrame(rafId)
      ro.disconnect()
      bodyGeo.dispose()
      stickerGeo.dispose()
      for (const entry of entries) {
        entry.bodyMat.dispose()
        for (const st of entry.stickers) st.mat.dispose()
      }
      updateArrowHolder(arrowContainer, null)
      renderer.dispose()
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Sync sticker colors, focus mask & highlights whenever state, highlights, or stageMask change
  useEffect(() => {
    applyVisualsToEntries(cubiesRef.current, state, highlightCubies, stageMask)
  }, [state, highlightCubies, stageMask])

  // Keep directional arrow in sync without interrupting an in-flight turn animation
  useEffect(() => {
    updateArrowHolder(arrowContainerRef.current, activeMove ?? previewMove ?? null)
  }, [activeMove, previewMove])

  // Trigger layer turn animation ONLY when activeMove / animationNonce changes
  useEffect(() => {
    const cubeRoot = cubeRootRef.current
    const pivot = pivotRef.current
    if (!cubeRoot || !pivot) return

    // Reset any in-flight animation cleanly
    const anim = animRef.current
    if (anim.cubiesInPivot.length > 0) {
      pivot.rotation.set(0, 0, 0)
      for (const entry of anim.cubiesInPivot) {
        cubeRoot.add(entry.group)
        entry.group.position.set(entry.pos.x, entry.pos.y, entry.pos.z)
        entry.group.rotation.set(0, 0, 0)
      }
      anim.cubiesInPivot = []
      anim.move = null
    }

    if (!activeMove) {
      return
    }

    const info = MOVE_INFO[activeMove]
    const movingCubies = cubiesRef.current.filter(
      (entry) => info.layer === null || entry.pos[info.axis] === info.layer,
    )
    pivot.rotation.set(0, 0, 0)
    for (const entry of movingCubies) {
      pivot.add(entry.group)
    }

    const isDouble = Math.abs(Math.abs(info.angleRad) - Math.PI) < 0.05
    const baseMs = speedRef.current === 'slow' ? (isDouble ? 1280 : 960) : (isDouble ? 600 : 450)
    anim.move = activeMove
    anim.startTime = performance.now()
    anim.duration = baseMs
    anim.cubiesInPivot = movingCubies
  }, [activeMove, animationNonce])

  // Pointer drag orbit handlers (touch + mouse friendly on iPad Safari)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const orb = orbitRef.current
    orb.dragging = true
    orb.pointerId = e.pointerId
    orb.lastX = e.clientX
    orb.lastY = e.clientY
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const orb = orbitRef.current
    if (!orb.dragging || orb.pointerId !== e.pointerId) return
    const dx = e.clientX - orb.lastX
    const dy = e.clientY - orb.lastY
    orb.lastX = e.clientX
    orb.lastY = e.clientY

    orb.targetAzimuth -= dx * 0.011
    orb.targetElevation = Math.max(-1.15, Math.min(1.22, orb.targetElevation + dy * 0.011))
    setPeekingBottom(orb.targetElevation < -0.35)
    if (!orbitMoved && (Math.abs(orb.targetAzimuth - DEFAULT_AZIMUTH) > 0.12 || Math.abs(orb.targetElevation - DEFAULT_ELEVATION) > 0.12)) {
      setOrbitMoved(true)
    }
  }

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const orb = orbitRef.current
    if (orb.pointerId === e.pointerId) {
      orb.dragging = false
      orb.pointerId = -1
    }
  }

  const resetCameraView = () => {
    const orb = orbitRef.current
    orb.targetAzimuth = DEFAULT_AZIMUTH
    orb.targetElevation = DEFAULT_ELEVATION
    setOrbitMoved(false)
    setPeekingBottom(false)
  }

  const togglePeekBottom = () => {
    const orb = orbitRef.current
    if (peekingBottom) {
      resetCameraView()
    } else {
      orb.targetAzimuth = DEFAULT_AZIMUTH
      orb.targetElevation = PEEK_BOTTOM_ELEVATION
      setPeekingBottom(true)
      setOrbitMoved(true)
    }
  }

  return (
    <div
      className={`cube-stage ${compact ? 'cube-stage-compact' : ''}`}
      aria-label={ariaLabel}
    >
      {webglFailed ? (
        <FallbackIsoCube state={state} />
      ) : (
        <div
          ref={containerRef}
          className="cube-canvas-host"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onDoubleClick={resetCameraView}
        />
      )}

      <div className="cube-stage-hint">
        <span>Drag to spin view</span>
        <div className="cube-hint-actions">
          {showPeekBottom && (
            <button
              type="button"
              id="btn-peek-bottom"
              className={`btn-reset-view ${peekingBottom ? 'btn-peek-active' : ''}`}
              onClick={togglePeekBottom}
              aria-pressed={peekingBottom}
            >
              <Eye size={16} />
              <span>{peekingBottom ? 'Back to Top' : 'Peek Bottom'}</span>
            </button>
          )}
          {orbitMoved && !peekingBottom && (
            <button
              type="button"
              className="btn-reset-view"
              onClick={resetCameraView}
              aria-label="Reset 3D cube view"
            >
              <RotateCcw size={16} />
              <span>Reset View</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
