import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { applyMove } from '../../src/cube/cubeModel'
import { buildStoryboard } from './storyboard'

const outPath = resolve(process.argv[2] || '.video-build-tmp/raw-storyboard.json')
mkdirSync(dirname(outPath), { recursive: true })

const beats = buildStoryboard()
let moveCount = 0
const enriched = beats.map((beat) => {
  if (beat.cubeState.length !== 54) {
    throw new Error(`Invalid cubeState length on beat ${beat.id}`)
  }
  let cur = beat.cubeState
  const moves = (beat.moves ?? []).map((m) => {
    const stateBefore = cur
    const stateAfter = applyMove(cur, m.move)
    cur = stateAfter
    moveCount++
    return { ...m, stateBefore, stateAfter }
  })
  return { ...beat, moves }
})

writeFileSync(outPath, JSON.stringify({ beats: enriched }, null, 2), 'utf8')
console.log(`Exported ${enriched.length} beats (${moveCount} animated 3D moves) -> ${outPath}`)
