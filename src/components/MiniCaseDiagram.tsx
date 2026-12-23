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
  N: '#E2E8F0', // neutral/don't care
  S: '#334155', // stroke
}

function TopGrid({ cells, edgeMarkers }: { cells: string[]; edgeMarkers?: { top?: string; right?: string; bottom?: string; left?: string } }) {
  return (
    <svg viewBox="0 0 76 76" className="mini-diagram-svg" aria-hidden="true">
      {edgeMarkers?.top && <rect x="27" y="2" width="22" height="6" rx="3" fill={edgeMarkers.top} stroke={C.S} strokeWidth="1.5" />}
      {edgeMarkers?.bottom && <rect x="27" y="68" width="22" height="6" rx="3" fill={edgeMarkers.bottom} stroke={C.S} strokeWidth="1.5" />}
      {edgeMarkers?.left && <rect x="2" y="27" width="6" height="22" rx="3" fill={edgeMarkers.left} stroke={C.S} strokeWidth="1.5" />}
      {edgeMarkers?.right && <rect x="68" y="27" width="6" height="22" rx="3" fill={edgeMarkers.right} stroke={C.S} strokeWidth="1.5" />}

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
    case 'daisy-full':
      return <TopGrid cells={[C.N, C.W, C.N, C.W, C.Y, C.W, C.N, C.W, C.N]} />
    case 'daisy-middle':
      return <TopGrid cells={[C.N, C.W, C.N, C.W, C.Y, C.N, C.N, C.W, C.N]} edgeMarkers={{ right: C.W }} />
    case 'daisy-bottom':
      return <TopGrid cells={[C.N, C.W, C.N, C.W, C.Y, C.W, C.N, C.N, C.N]} edgeMarkers={{ bottom: C.W }} />
    case 'daisy-flipped':
      return <TopGrid cells={[C.N, C.W, C.N, C.W, C.Y, C.W, C.N, C.G, C.N]} edgeMarkers={{ bottom: C.W }} />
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
    case 'corner-right':
      return <TopGrid cells={[C.N, C.N, C.N, C.N, C.Y, C.N, C.N, C.N, C.G]} edgeMarkers={{ right: C.W, bottom: C.O }} />
    case 'corner-left':
      return <TopGrid cells={[C.N, C.N, C.N, C.N, C.Y, C.N, C.G, C.N, C.N]} edgeMarkers={{ left: C.W, bottom: C.R }} />
    case 'corner-top':
      return <TopGrid cells={[C.N, C.N, C.N, C.N, C.Y, C.N, C.N, C.N, C.W]} edgeMarkers={{ right: C.O, bottom: C.G }} />
    case 'corner-stuck':
      return <TopGrid cells={[C.N, C.N, C.N, C.N, C.W, C.N, C.N, C.N, C.O]} edgeMarkers={{ right: C.W, bottom: C.G }} />
    case 'middle-right':
      return <TopGrid cells={[C.N, C.N, C.N, C.N, C.Y, C.N, C.N, C.O, C.N]} edgeMarkers={{ bottom: C.G, right: C.O }} />
    case 'middle-left':
      return <TopGrid cells={[C.N, C.N, C.N, C.N, C.Y, C.N, C.N, C.R, C.N]} edgeMarkers={{ bottom: C.G, left: C.R }} />
    case 'middle-stuck':
      return <TopGrid cells={[C.N, C.Y, C.N, C.Y, C.Y, C.Y, C.N, C.Y, C.N]} edgeMarkers={{ right: C.G, bottom: C.O }} />
    case 'yellow-dot':
      return <TopGrid cells={[C.N, C.N, C.N, C.N, C.Y, C.N, C.N, C.N, C.N]} />
    case 'yellow-l':
      return <TopGrid cells={[C.N, C.Y, C.N, C.Y, C.Y, C.N, C.N, C.N, C.N]} />
    case 'yellow-bar':
      return <TopGrid cells={[C.N, C.N, C.N, C.Y, C.Y, C.Y, C.N, C.N, C.N]} />
    case 'edges-adjacent':
      return <TopGrid cells={[C.N, C.Y, C.N, C.Y, C.Y, C.Y, C.N, C.Y, C.N]} edgeMarkers={{ top: C.B, right: C.O, bottom: C.R, left: C.G }} />
    case 'edges-opposite':
      return <TopGrid cells={[C.N, C.Y, C.N, C.Y, C.Y, C.Y, C.N, C.Y, C.N]} edgeMarkers={{ top: C.B, right: C.R, bottom: C.G, left: C.O }} />
    case 'corners-none':
      return <TopGrid cells={[C.N, C.Y, C.N, C.Y, C.Y, C.Y, C.N, C.Y, C.N]} />
    case 'corners-one':
      return <TopGrid cells={[C.N, C.Y, C.N, C.Y, C.Y, C.Y, C.N, C.Y, C.G]} edgeMarkers={{ right: C.O, bottom: C.G }} />
    case 'corners-twist':
      return <TopGrid cells={[C.Y, C.Y, C.Y, C.Y, C.Y, C.Y, C.Y, C.Y, C.O]} edgeMarkers={{ right: C.Y }} />
  }
}
