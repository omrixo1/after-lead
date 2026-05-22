import { useCallback, useState, type DragEvent } from 'react'

import { setIdeaDumpNoteDragData } from '@/lib/idea-dump-drag'

type UseIdeaDumpNoteDragOptions = {
  noteId: string
  label: string
  disabled?: boolean
}

export function useIdeaDumpNoteDrag({ noteId, label, disabled }: UseIdeaDumpNoteDragOptions) {
  const [dragging, setDragging] = useState(false)

  const onDragStart = useCallback(
    (e: DragEvent) => {
      if (disabled) {
        e.preventDefault()
        return
      }
      setIdeaDumpNoteDragData(e.dataTransfer, noteId, label)
      setDragging(true)
    },
    [disabled, noteId, label],
  )

  const onDragEnd = useCallback(() => {
    setDragging(false)
  }, [])

  return {
    dragging,
    draggable: !disabled,
    onDragStart,
    onDragEnd,
  }
}
