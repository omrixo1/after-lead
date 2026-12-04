import { useEffect, useState } from 'react'
import { Layer, Line, Stage } from 'react-konva'
import { rectToPoints, edgeLength, type LayoutPoint } from '@afterlead/shared'

import { OutlineHandles } from '@/pages/wms/layout/designer/OutlineHandles'
import { RoomWallInspector } from '@/pages/wms/layout/designer/RoomWallInspector'
import { deleteRoomVertex, resizeWall } from '@/pages/wms/layout/designer/roomCad'
import { parseLengthInput } from '@/pages/wms/layout/designer/units'
import { flatPoints } from '@/pages/wms/layout/layout-geo'

const START = rectToPoints(0, 0, 12, 8)

export function OutlineHarnessPage() {
  const [points, setPoints] = useState<LayoutPoint[]>(START)
  const [, setPast] = useState<LayoutPoint[][]>([])
  const [, setFuture] = useState<LayoutPoint[][]>([])
  const [edge, setEdge] = useState<number | null>(null)
  const [corner, setCorner] = useState<number | null>(null)
  const [len, setLen] = useState('1850cm')

  const commit = (label: string, next: LayoutPoint[]) => {
    setPast((p) => [...p, points])
    setFuture([])
    setPoints(next.map((pt) => ({ ...pt })))
    void label
  }

  const undo = () => {
    setPast((p) => {
      const prev = p[p.length - 1]
      if (!prev) return p
      setFuture((f) => [points, ...f])
      setPoints(prev)
      return p.slice(0, -1)
    })
  }
  const redo = () => {
    setFuture((f) => {
      const next = f[0]
      if (!next) return f
      setPast((p) => [...p, points])
      setPoints(next)
      return f.slice(1)
    })
  }

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Delete' && ev.key !== 'Backspace') return
      if (corner == null || points.length <= 3) return
      ev.preventDefault()
      commit('Delete corner', deleteRoomVertex(points, corner))
      setCorner(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const lengths = points.map((a, i) => {
    const b = points[(i + 1) % points.length]!
    return Number(edgeLength(a, b).toFixed(3))
  })

  return (
    <div className="flex h-screen">
      <div className="relative" data-testid="canvas">
        <Stage width={900} height={640}>
          <Layer x={40} y={40}>
            <Line
              points={flatPoints(points, 40)}
              closed
              stroke="#334155"
              strokeWidth={3}
              fill="rgba(248,250,252,0.9)"
              listening={false}
            />
            <OutlineHandles
              points={points}
              unit="m"
              selectedEdge={edge}
              selectedCorner={corner}
              onChange={commit}
              onSelectEdge={setEdge}
              onSelectCorner={setCorner}
              onCornerMenu={() => undefined}
              onHover={() => undefined}
            />
          </Layer>
        </Stage>
      </div>
      <div className="w-72 p-3">
        <RoomWallInspector
          room={points}
          edgeIndex={edge ?? 0}
          unit="m"
          canEdit
          focusToken={edge ?? 0}
          onCommitRoom={commit}
          onAddDoor={() => undefined}
          onClear={() => setEdge(null)}
        />
        <label className="mt-3 block text-label-sm">
          length
          <input
            data-testid="wall-length"
            value={len}
            onChange={(e) => setLen(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || edge == null) return
              const meters = parseLengthInput(len, 'm')
              if (meters == null) return
              commit('Resize wall', resizeWall(points, edge, meters, 'end'))
            }}
          />
        </label>
        <button type="button" data-testid="undo" onClick={undo}>
          undo
        </button>
        <button type="button" data-testid="redo" onClick={redo}>
          redo
        </button>
        <pre data-testid="points">{JSON.stringify(points)}</pre>
        <pre data-testid="lengths">{JSON.stringify(lengths)}</pre>
      </div>
    </div>
  )
}
