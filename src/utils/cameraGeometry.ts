/**
 * Exact DOM-to-video pixel coordinate mapping for `<video style="object-fit: cover">`.
 *
 * Prevents reticle misalignment and sampling outside/next to the Rubik's Cube across
 * iPad Portrait (often 9:16 portrait video streams), iPad Landscape (4:3 or 16:9),
 * split-screen, and Rear/Front cameras.
 */

export interface BoxRect {
  left: number
  top: number
  width: number
  height: number
}

export interface VideoSamplePoint {
  /** Center X in native `<video>` pixel coordinates (0..videoWidth) */
  vx: number
  /** Center Y in native `<video>` pixel coordinates (0..videoHeight) */
  vy: number
  /** Tight inner patch radius in native `<video>` pixels (stays away from black borders) */
  radius: number
}

export interface MappedReticleResult {
  /** Native video crop bounding box covering all 9 sampling patches (for high-res drawImage) */
  cropX: number
  cropY: number
  cropW: number
  cropH: number
  /** Exact 9 cell sample centers in native video coordinates (screen row-major 0..8) */
  points: VideoSamplePoint[]
}

/**
 * Maps the 9 rendered `.reticle-cell` DOM bounding boxes onto exact native `<video>`
 * pixel coordinates accounting for `object-fit: cover` scaling and centering.
 *
 * When `mirrored` is true (e.g. front camera preview rendered with `transform: scaleX(-1)`),
 * screen X coordinates are inverted across the video box so each visual reticle cell samples
 * the exact pixel displayed directly underneath it on screen.
 */
export function mapReticleCellsToVideoPixels(params: {
  videoRect: BoxRect
  cellRects: readonly BoxRect[]
  videoWidth: number
  videoHeight: number
  mirrored?: boolean
  /** Fraction of cell shorter side used as sampling radius (default 0.16 = tight center core) */
  radiusFraction?: number
}): MappedReticleResult | null {
  const { videoRect, cellRects, videoWidth, videoHeight, mirrored = false, radiusFraction = 0.16 } = params

  if (
    cellRects.length !== 9 ||
    videoWidth < 60 ||
    videoHeight < 60 ||
    videoRect.width < 40 ||
    videoRect.height < 40
  ) {
    return null
  }

  // Exact CSS `object-fit: cover` + `object-position: 50% 50%` forward transform:
  // renderedVideoSize = (videoWidth * scale, videoHeight * scale)
  // screenX = videoRect.left + offsetX + vx * scale
  // screenY = videoRect.top + offsetY + vy * scale
  const scale = Math.max(videoRect.width / videoWidth, videoRect.height / videoHeight)
  const renderedW = videoWidth * scale
  const renderedH = videoHeight * scale
  const offsetX = (videoRect.width - renderedW) / 2
  const offsetY = (videoRect.height - renderedH) / 2

  const points: VideoSamplePoint[] = []
  let minX = videoWidth
  let minY = videoHeight
  let maxX = 0
  let maxY = 0

  for (const cell of cellRects) {
    const screenCx = cell.left + cell.width / 2
    const screenCy = cell.top + cell.height / 2

    const relX = screenCx - videoRect.left
    const relY = screenCy - videoRect.top

    // If the <video> element is visually mirrored via scaleX(-1), invert relX inside videoRect
    const unmirroredRelX = mirrored ? videoRect.width - relX : relX

    const vx = Math.max(0, Math.min(videoWidth - 1, (unmirroredRelX - offsetX) / scale))
    const vy = Math.max(0, Math.min(videoHeight - 1, (relY - offsetY) / scale))

    const cellVideoW = cell.width / scale
    const cellVideoH = cell.height / scale
    const radius = Math.max(3, Math.round(Math.min(cellVideoW, cellVideoH) * radiusFraction))

    points.push({ vx, vy, radius })
    minX = Math.min(minX, vx - radius - 2)
    minY = Math.min(minY, vy - radius - 2)
    maxX = Math.max(maxX, vx + radius + 2)
    maxY = Math.max(maxY, vy + radius + 2)
  }

  const cropX = Math.max(0, Math.floor(minX))
  const cropY = Math.max(0, Math.floor(minY))
  const cropRight = Math.min(videoWidth, Math.ceil(maxX))
  const cropBottom = Math.min(videoHeight, Math.ceil(maxY))
  const cropW = Math.max(16, cropRight - cropX)
  const cropH = Math.max(16, cropBottom - cropY)

  return { cropX, cropY, cropW, cropH, points }
}

/**
 * Reorders a 9-element row-major face array horizontally (col 0 <-> col 2) so a face
 * viewed in a mirrored front-camera preview maps back to true physical WCA cube face order.
 */
export function unmirrorFaceGrid<T>(grid9: readonly T[]): T[] {
  if (grid9.length !== 9) return [...grid9]
  const out: T[] = new Array(9)
  for (let r = 0; r < 3; r++) {
    out[r * 3 + 0] = grid9[r * 3 + 2]
    out[r * 3 + 1] = grid9[r * 3 + 1]
    out[r * 3 + 2] = grid9[r * 3 + 0]
  }
  return out
}
