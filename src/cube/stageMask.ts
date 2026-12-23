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
 * for teaching Beginner's Method stage `stageId` (future-stage pieces return
 * `false` so the 3D tutorial cube can render them as clean neutral-gray
 * "ignore for now" tiles — just like official Rubik's coaching diagrams).
 *
 * Because visibility is determined by each physical piece's colors on `state`,
 * the focus mask automatically moves with every piece across all turns & flips.
 */
export function getVisibleFaceletsForStage(
  state: CubeState,
  stageId: BeginnerStageId,
): boolean[] {
  const visible = new Array<boolean>(54).fill(false)

  if (stageId === 7) {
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
      // Daisy & White Cross: ONLY the 4 White edge pieces matter!
      if (pieceLen === 2 && hasWhite) {
        for (const idx of faceletIndices) visible[idx] = true
      }
    } else if (stageId === 3) {
      // White Corners: White Cross edges + all 4 White corners
      if (hasWhite) {
        for (const idx of faceletIndices) visible[idx] = true
      }
    } else if (stageId === 4) {
      // Middle Layer Edges: Entire White bottom layer + 4 Middle edges (everything with NO Yellow!)
      if (!hasYellow) {
        for (const idx of faceletIndices) visible[idx] = true
      }
    } else if (stageId === 5) {
      // Yellow Cross: Bottom 2 layers + ONLY the Yellow sticker on the 4 Yellow edges
      if (!hasYellow) {
        for (const idx of faceletIndices) visible[idx] = true
      } else if (pieceLen === 2 && hasYellow) {
        for (const idx of faceletIndices) {
          if (state[idx] === 'Y') visible[idx] = true
        }
      }
    } else if (stageId === 6) {
      // Yellow Edges: Bottom 2 layers + both stickers of the 4 Yellow edges (hide only the 4 Yellow corners)
      if (!(pieceLen === 3 && hasYellow)) {
        for (const idx of faceletIndices) visible[idx] = true
      }
    }
  }

  return visible
}
