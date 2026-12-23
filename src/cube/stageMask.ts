import { FACELET_GEOMETRY } from './cubeModel'
import type { BeginnerStageId, Color, CubeState } from './types'

/**
 * Group the 54 facelet indices by their physical 3D cubie coordinate ("x,y,z")
 * once at module load.
 */
const CUBIE_FACELETS: readonly (readonly number[])[] = (() => {
  const byCoord = new Map<string, number[]>()
  for (const fg of FACELET_GEOMETRY) {
    const k = `${fg.pos.x},${fg.pos.y},${fg.pos.z}`
    const arr = byCoord.get(k)
    if (arr) arr.push(fg.index)
    else byCoord.set(k, [fg.index])
  }
  return Array.from(byCoord.values())
})()

/**
 * Returns a boolean array of length 54 indicating which facelets are relevant
 * for teaching the 8-step EasiestSolve stage `stageId` (future-stage pieces
 * return `false` so the 3D tutorial cube can render them as clean neutral-gray
 * "ignore for now" tiles).
 *
 * Because visibility is determined by each physical piece's colors on `state`,
 * the focus mask automatically moves with every piece across all turns, slices & flips.
 */
export function getVisibleFaceletsForStage(
  state: CubeState,
  stageId: BeginnerStageId,
): boolean[] {
  const visible = new Array<boolean>(54).fill(false)

  // Step 7 (Thumbs Up Final Corners) & Step 8 (Finish Him!) need all 54 stickers visible
  // so kids can easily spot matching corner "headlights" and the solved side!
  if (stageId === 7 || stageId === 8) {
    visible.fill(true)
    return visible
  }

  for (const faceletIndices of CUBIE_FACELETS) {
    const pieceLen = faceletIndices.length // 1 = center, 2 = edge, 3 = corner
    const colors: Color[] = faceletIndices.map((idx) => state[idx])

    // Always show all 6 centers
    if (pieceLen === 1) {
      visible[faceletIndices[0]] = true
      continue
    }

    const hasWhite = colors.includes('W')
    const hasYellow = colors.includes('Y')

    if (stageId === 1 || stageId === 2) {
      // Step 1 (The Daisy) & Step 2 (The White Plus): ONLY the 4 White Cars (White edges)!
      if (pieceLen === 2 && hasWhite) {
        for (const idx of faceletIndices) visible[idx] = true
      }
    } else if (stageId === 3) {
      // Step 3 (Find the Lost Dogs): White Plus edges + all 4 White corners ("Lost Dogs")!
      if (hasWhite) {
        for (const idx of faceletIndices) visible[idx] = true
      }
    } else if (stageId === 4) {
      // Step 4 (ABC's): Solved White layer + all 4 Middle Edges (every piece with NO Yellow!)
      if (!hasYellow) {
        for (const idx of faceletIndices) visible[idx] = true
      }
    } else if (stageId === 5) {
      // Step 5 (Furry Yellow Plus): Bottom 2 layers + ONLY the Yellow sticker on the 4 Yellow edges!
      if (!hasYellow) {
        for (const idx of faceletIndices) visible[idx] = true
      } else if (pieceLen === 2 && hasYellow) {
        for (const idx of faceletIndices) {
          if (state[idx] === 'Y') visible[idx] = true
        }
      }
    } else if (stageId === 6) {
      // Step 6 (Yellow Fish): Bottom 2 layers + ONLY the Yellow stickers on all 8 Yellow top pieces
      // so the Yellow Fish silhouette & Yellow corner hints stand out cleanly!
      if (!hasYellow) {
        for (const idx of faceletIndices) visible[idx] = true
      } else if (hasYellow) {
        for (const idx of faceletIndices) {
          if (state[idx] === 'Y') visible[idx] = true
        }
      }
    }
  }

  return visible
}
