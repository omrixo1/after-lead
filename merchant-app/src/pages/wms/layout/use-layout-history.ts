import { useCallback, useRef, useState } from 'react'

import type { LayoutElementDto } from '@afterlead/shared'

const MAX = 80

export function useLayoutHistory(initial: LayoutElementDto[]) {
  const [elements, setElementsState] = useState<LayoutElementDto[]>(initial)
  const past = useRef<LayoutElementDto[][]>([])
  const future = useRef<LayoutElementDto[][]>([])

  const setElements = useCallback((next: LayoutElementDto[] | ((prev: LayoutElementDto[]) => LayoutElementDto[])) => {
    setElementsState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next
      past.current = [...past.current.slice(-(MAX - 1)), prev]
      future.current = []
      return resolved
    })
  }, [])

  const replaceWithoutHistory = useCallback((next: LayoutElementDto[]) => {
    past.current = []
    future.current = []
    setElementsState(next)
  }, [])

  const undo = useCallback(() => {
    setElementsState((prev) => {
      const last = past.current.pop()
      if (!last) return prev
      future.current.push(prev)
      return last
    })
  }, [])

  const redo = useCallback(() => {
    setElementsState((prev) => {
      const next = future.current.pop()
      if (!next) return prev
      past.current.push(prev)
      return next
    })
  }, [])

  return {
    elements,
    setElements,
    replaceWithoutHistory,
    undo,
    redo,
    canUndo: () => past.current.length > 0,
    canRedo: () => future.current.length > 0,
  }
}
