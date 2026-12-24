import React from 'react'
import type { MiniDiagramKind } from '../data/curriculum'

interface Props {
  kind: MiniDiagramKind
}

const C = {
  Y: '#FACC15',
  W: '#F8FAFC',
  G: '#22C55E',
  O: '#F97316',
  R: '#EF4444',
  B: '#2563EB',
  N: '#CBD5E1', // neutral / ignore for now
  S: '#334155', // stroke
}

function TopGrid({
  cells,
  edgeMarkers,
  cornerMarkers,
}: {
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
}) {
  return (
    <svg viewBox="0 0 76 76" className="mini-diagram-svg" aria-hidden="true">
      {/* Side edge bars */}
      {edgeMarkers?.top && (
        <rect x="28" y="2" width="20" height="6" rx="3" fill={edgeMarkers.top} stroke={C.S} strokeWidth="1.4" />
      )}
      {edgeMarkers?.bottom && (
        <rect x="28" y="68" width="20" height="6" rx="3" fill={edgeMarkers.bottom} stroke={C.S} strokeWidth="1.4" />
      )}
      {edgeMarkers?.left && (
        <rect x="2" y="28" width="6" height="20" rx="3" fill={edgeMarkers.left} stroke={C.S} strokeWidth="1.4" />
      )}
      {edgeMarkers?.right && (
        <rect x="68" y="28" width="6" height="20" rx="3" fill={edgeMarkers.right} stroke={C.S} strokeWidth="1.4" />
      )}

      {/* Side corner bars (great for Yellow Fish, Headlights / Thumbs Up, Finish Him!) */}
      {cornerMarkers?.tlTop && (
        <rect x="13" y="2" width="13" height="6" rx="2.5" fill={cornerMarkers.tlTop} stroke={C.S} strokeWidth="1.3" />
      )}
      {cornerMarkers?.trTop && (
        <rect x="50" y="2" width="13" height="6" rx="2.5" fill={cornerMarkers.trTop} stroke={C.S} strokeWidth="1.3" />
      )}
      {cornerMarkers?.blBottom && (
        <rect x="13" y="68" width="13" height="6" rx="2.5" fill={cornerMarkers.blBottom} stroke={C.S} strokeWidth="1.3" />
      )}
      {cornerMarkers?.brBottom && (
        <rect x="50" y="68" width="13" height="6" rx="2.5" fill={cornerMarkers.brBottom} stroke={C.S} strokeWidth="1.3" />
      )}
      {cornerMarkers?.tlLeft && (
        <rect x="2" y="13" width="6" height="13" rx="2.5" fill={cornerMarkers.tlLeft} stroke={C.S} strokeWidth="1.3" />
      )}
      {cornerMarkers?.blLeft && (
        <rect x="2" y="50" width="6" height="13" rx="2.5" fill={cornerMarkers.blLeft} stroke={C.S} strokeWidth="1.3" />
      )}
      {cornerMarkers?.trRight && (
        <rect x="68" y="13" width="6" height="13" rx="2.5" fill={cornerMarkers.trRight} stroke={C.S} strokeWidth="1.3" />
      )}
      {cornerMarkers?.brRight && (
        <rect x="68" y="50" width="6" height="13" rx="2.5" fill={cornerMarkers.brRight} stroke={C.S} strokeWidth="1.3" />
      )}

      <rect x="11" y="11" width="54" height="54" rx="8" fill="#1E293B" />
      {cells.map((fill, idx) => {
        const r = Math.floor(idx / 3)
        const c = idx % 3
        return (
          <rect
            key={idx}
            x={14 + c * 17}
            y={14 + r * 17}
            width="14"
            height="14"
            rx="3"
            fill={fill}
          />
        )
      })}
    </svg>
  )
}

export const MiniCaseDiagram: React.FC<Props> = ({ kind }) => {
  switch (kind) {
    // Step 1: The Daisy (White Cars)
    case 'daisy-full':
      return <TopGrid cells={[C.N, C.W, C.N, C.W, C.Y, C.W, C.N, C.W, C.N]} />
    case 'daisy-middle':
      return <TopGrid cells={[C.N, C.W, C.N, C.W, C.Y, C.N, C.N, C.W, C.N]} edgeMarkers={{ right: C.W }} />
    case 'daisy-bottom':
      return <TopGrid cells={[C.N, C.W, C.N, C.W, C.Y, C.W, C.N, C.N, C.N]} edgeMarkers={{ bottom: C.W }} />
    case 'daisy-flipped':
      return <TopGrid cells={[C.N, C.W, C.N, C.W, C.Y, C.W, C.N, C.G, C.N]} edgeMarkers={{ bottom: C.W }} />

    // Step 2: The White Plus
    case 'cross-full':
      return (
        <TopGrid
          cells={[C.N, C.W, C.N, C.W, C.Y, C.W, C.N, C.W, C.N]}
          edgeMarkers={{ top: C.B, right: C.O, bottom: C.G, left: C.R }}
        />
      )
    case 'cross-match':
      return <TopGrid cells={[C.N, C.W, C.N, C.W, C.Y, C.W, C.N, C.W, C.N]} edgeMarkers={{ left: C.G }} />
    case 'cross-ready':
      return <TopGrid cells={[C.N, C.W, C.N, C.W, C.Y, C.W, C.N, C.W, C.N]} edgeMarkers={{ bottom: C.G }} />

    // Step 3: Find the Lost Dogs (White Plus on TOP!)
    case 'dog-right':
      return (
        <TopGrid
          cells={[C.W, C.W, C.W, C.W, C.W, C.W, C.W, C.W, C.N]}
          cornerMarkers={{ brRight: C.W, brBottom: C.G }}
        />
      )
    case 'dog-left':
      return (
        <TopGrid
          cells={[C.W, C.W, C.W, C.W, C.W, C.W, C.N, C.W, C.W]}
          cornerMarkers={{ blLeft: C.W, blBottom: C.G }}
        />
      )
    case 'dog-bottom':
      return (
        <TopGrid
          cells={[C.W, C.W, C.W, C.W, C.W, C.W, C.W, C.W, C.N]}
          cornerMarkers={{ brBottom: C.W, brRight: C.R }}
        />
      )
    case 'dog-stuck':
      return (
        <TopGrid
          cells={[C.W, C.W, C.W, C.W, C.W, C.W, C.W, C.W, C.G]}
          cornerMarkers={{ brRight: C.W }}
        />
      )

    // Step 4: ABC's (Yellow in FRONT, big T on top!)
    case 'abc-left':
      return (
        <TopGrid
          cells={[C.N, C.R, C.N, C.N, C.Y, C.N, C.N, C.N, C.N]}
          edgeMarkers={{ top: C.B, left: C.R }}
        />
      )
    case 'abc-right':
      return (
        <TopGrid
          cells={[C.N, C.O, C.N, C.N, C.Y, C.N, C.N, C.N, C.N]}
          edgeMarkers={{ top: C.B, right: C.O }}
        />
      )
    case 'abc-stuck':
      return (
        <TopGrid
          cells={[C.N, C.Y, C.N, C.Y, C.Y, C.Y, C.N, C.Y, C.N]}
          edgeMarkers={{ top: C.G, right: C.O }}
        />
      )

    // Step 5: Furry Yellow Plus (FUR-URF)
    case 'yellow-dot':
      return <TopGrid cells={[C.N, C.N, C.N, C.N, C.Y, C.N, C.N, C.N, C.N]} />
    case 'yellow-bar':
      return <TopGrid cells={[C.N, C.N, C.N, C.Y, C.Y, C.Y, C.N, C.N, C.N]} />
    case 'yellow-boomerang':
      return <TopGrid cells={[C.N, C.Y, C.N, C.Y, C.Y, C.N, C.N, C.N, C.N]} />

    // Step 6: The Yellow Fish — 4 Ocean Friends (Fish, Turtle, Crab, Starfish)
    case 'fish-ready':
      // 🐟 Fish: nose at Bottom-Left + optional "Fish Food" on Front-Right
      return (
        <TopGrid
          cells={[C.N, C.Y, C.N, C.Y, C.Y, C.Y, C.Y, C.Y, C.N]}
          cornerMarkers={{ brBottom: C.Y }}
        />
      )
    case 'fish-turtle':
      // 🐢 Turtle: 2 adjacent Yellow corners in BACK (shell in back, head pointing toward you!)
      return (
        <TopGrid
          cells={[C.Y, C.Y, C.Y, C.Y, C.Y, C.Y, C.N, C.Y, C.N]}
        />
      )
    case 'fish-crab':
      // 🦀 Crab: 2 diagonal Yellow corners (Back-Left & Front-Right) + Yellow sticker facing YOU at front-left!
      return (
        <TopGrid
          cells={[C.Y, C.Y, C.N, C.Y, C.Y, C.Y, C.N, C.Y, C.Y]}
          cornerMarkers={{ blBottom: C.Y }}
        />
      )
    case 'fish-starfish':
      // ⭐ Starfish (Clean Plus): 0 Yellow corners on top + 2 Yellow corner stickers on the LEFT side!
      return (
        <TopGrid
          cells={[C.N, C.Y, C.N, C.Y, C.Y, C.Y, C.N, C.Y, C.N]}
          cornerMarkers={{ tlLeft: C.Y, blLeft: C.Y }}
        />
      )

    // Step 7: Thumbs Up For Final Corners (Headlights!)
    case 'thumbs-one':
      return (
        <TopGrid
          cells={[C.Y, C.Y, C.Y, C.Y, C.Y, C.Y, C.Y, C.Y, C.Y]}
          cornerMarkers={{
            tlTop: C.B,
            trTop: C.B,
            blBottom: C.G,
            brBottom: C.O,
            blLeft: C.R,
            brRight: C.G,
          }}
        />
      )
    case 'thumbs-none':
      return (
        <TopGrid
          cells={[C.Y, C.Y, C.Y, C.Y, C.Y, C.Y, C.Y, C.Y, C.Y]}
          cornerMarkers={{
            tlTop: C.B,
            trTop: C.R,
            blBottom: C.G,
            brBottom: C.O,
          }}
        />
      )

    // Step 8: Final Move "Finish Him!" (Ub-Perm)
    case 'finish-one':
      return (
        <TopGrid
          cells={[C.Y, C.Y, C.Y, C.Y, C.Y, C.Y, C.Y, C.Y, C.Y]}
          edgeMarkers={{ top: C.B, right: C.G, bottom: C.R, left: C.O }}
          cornerMarkers={{
            tlTop: C.B,
            trTop: C.B,
            blBottom: C.G,
            brBottom: C.G,
            tlLeft: C.R,
            blLeft: C.R,
            trRight: C.O,
            brRight: C.O,
          }}
        />
      )
    case 'finish-none':
      return (
        <TopGrid
          cells={[C.Y, C.Y, C.Y, C.Y, C.Y, C.Y, C.Y, C.Y, C.Y]}
          edgeMarkers={{ top: C.G, right: C.R, bottom: C.B, left: C.O }}
          cornerMarkers={{
            tlTop: C.B,
            trTop: C.B,
            blBottom: C.G,
            brBottom: C.G,
            tlLeft: C.R,
            blLeft: C.R,
            trRight: C.O,
            brRight: C.O,
          }}
        />
      )
  }
}
