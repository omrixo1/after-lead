import { useEffect, useRef, useState } from 'react'

import { getIdeaDumpNoteDragId, isIdeaDumpNoteDrag } from '@/lib/idea-dump-drag'

type UseWindowIdeaDumpNoteDropOptions = {
  enabled: boolean
  disabled?: boolean
  onNoteDrop: (noteId: string) => void
}

/** Écoute le glisser-déposer de notes sur toute la fenêtre. */
export function useWindowIdeaDumpNoteDrop({
  enabled,
  disabled,
  onNoteDrop,
}: UseWindowIdeaDumpNoteDropOptions) {
  const [dragOver, setDragOver] = useState(false)
  const depth = useRef(0)

  useEffect(() => {
    if (!enabled || disabled) {
      depth.current = 0
      setDragOver(false)
      return
    }

    const onDragEnter = (e: DragEvent) => {
      if (!isIdeaDumpNoteDrag(e.dataTransfer)) return
      e.preventDefault()
      depth.current += 1
      if (depth.current === 1) setDragOver(true)
    }

    const onDragLeave = (e: DragEvent) => {
      if (!isIdeaDumpNoteDrag(e.dataTransfer)) return
      e.preventDefault()
      depth.current -= 1
      if (depth.current <= 0) {
        depth.current = 0
        setDragOver(false)
      }
    }

    const onDragOver = (e: DragEvent) => {
      if (!isIdeaDumpNoteDrag(e.dataTransfer)) return
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    }

    const onDrop = (e: DragEvent) => {
      const noteId = getIdeaDumpNoteDragId(e.dataTransfer)
      if (!noteId) return
      e.preventDefault()
      depth.current = 0
      setDragOver(false)
      onNoteDrop(noteId)
    }

    window.addEventListener('dragenter', onDragEnter)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('drop', onDrop)

    return () => {
      window.removeEventListener('dragenter', onDragEnter)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('drop', onDrop)
      depth.current = 0
    }
  }, [enabled, disabled, onNoteDrop])

  return dragOver
}
