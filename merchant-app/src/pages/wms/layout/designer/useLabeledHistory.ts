import { useCallback, useRef, useState } from 'react'

import type { LayoutElementDto, LayoutFloorPlanMeta, LayoutPoint, LayoutSnapshotMeta } from '@afterlead/shared'

const MAX = 100

export type LayoutDocument = {
  elements: LayoutElementDto[]
  roomPoints: LayoutPoint[]
  layoutMeta: LayoutSnapshotMeta
  floorPlan: LayoutFloorPlanMeta | null
  roomLocked: boolean
  lockedKeys: string[]
  hiddenKeys: string[]
}

export type HistoryEntry = {
  label: string
  doc: LayoutDocument
}

function cloneDoc(doc: LayoutDocument): LayoutDocument {
  return {
    elements: doc.elements.map((e) => ({
      ...e,
      points: e.points ? e.points.map((p) => ({ ...p })) : e.points,
      config: e.config ? { ...e.config } : e.config,
      locationMap: e.locationMap ? { ...e.locationMap } : e.locationMap,
    })),
    roomPoints: doc.roomPoints.map((p) => ({ ...p })),
    layoutMeta: { ...doc.layoutMeta },
    floorPlan: doc.floorPlan ? { ...doc.floorPlan } : null,
    roomLocked: doc.roomLocked,
    lockedKeys: [...doc.lockedKeys],
    hiddenKeys: [...doc.hiddenKeys],
  }
}

export function emptyDocument(widthM = 20, heightM = 15): LayoutDocument {
  return {
    elements: [],
    roomPoints: [
      { x: 0, y: 0 },
      { x: widthM, y: 0 },
      { x: widthM, y: heightM },
      { x: 0, y: heightM },
    ],
    layoutMeta: {},
    floorPlan: null,
    roomLocked: true,
    lockedKeys: [],
    hiddenKeys: [],
  }
}

export function useLabeledHistory(initial: LayoutDocument) {
  const [doc, setDocState] = useState<LayoutDocument>(initial)
  const past = useRef<HistoryEntry[]>([])
  const future = useRef<HistoryEntry[]>([])
  const [, bump] = useState(0)
  const lastGesture = useRef<{ label: string; at: number } | null>(null)

  const commit = useCallback((label: string, next: LayoutDocument | ((prev: LayoutDocument) => LayoutDocument)) => {
    setDocState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next
      const now = Date.now()
      const gesture = lastGesture.current
      const continuing = gesture != null && gesture.label === label && now - gesture.at < 500
      lastGesture.current = { label, at: now }
      if (!continuing) {
        past.current = [...past.current.slice(-(MAX - 1)), { label, doc: cloneDoc(prev) }]
      }
      future.current = []
      return resolved
    })
    bump((n) => n + 1)
  }, [])

  const replaceWithoutHistory = useCallback((next: LayoutDocument) => {
    past.current = []
    future.current = []
    setDocState(next)
    bump((n) => n + 1)
  }, [])

  const undo = useCallback(() => {
    setDocState((prev) => {
      const last = past.current.pop()
      if (!last) return prev
      future.current.push({ label: last.label, doc: cloneDoc(prev) })
      bump((n) => n + 1)
      return last.doc
    })
  }, [])

  const redo = useCallback(() => {
    setDocState((prev) => {
      const next = future.current.pop()
      if (!next) return prev
      past.current.push({ label: next.label, doc: cloneDoc(prev) })
      bump((n) => n + 1)
      return next.doc
    })
  }, [])

  const historyLabels = past.current.map((e) => e.label).reverse()

  return {
    doc,
    commit,
    replaceWithoutHistory,
    undo,
    redo,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
    historyLabels,
    historyStack: [...past.current].reverse(),
  }
}
