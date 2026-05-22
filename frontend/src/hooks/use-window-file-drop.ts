import { useEffect, useRef, useState } from 'react'

import { getDriveFileDragId, isExternalFileDrag } from '@/lib/drive-drag'

type UseWindowFileDropOptions = {
  enabled: boolean
  disabled?: boolean
  onDrop: (files: FileList) => void
  onMoveDriveFile?: (fileId: string) => void
}

function isOsFileDrag(e: DragEvent): boolean {
  return isExternalFileDrag(e.dataTransfer)
}

/** Écoute le glisser-déposer sur toute la fenêtre (compteur de profondeur). */
export function useWindowFileDrop({
  enabled,
  disabled,
  onDrop: onFilesDrop,
  onMoveDriveFile,
}: UseWindowFileDropOptions) {
  const [dragOver, setDragOver] = useState(false)
  const depth = useRef(0)

  useEffect(() => {
    if (!enabled || disabled) {
      depth.current = 0
      setDragOver(false)
      return
    }

    const onDragEnter = (e: DragEvent) => {
      if (!isOsFileDrag(e)) return
      e.preventDefault()
      depth.current += 1
      if (depth.current === 1) setDragOver(true)
    }

    const onDragLeave = (e: DragEvent) => {
      if (!isOsFileDrag(e)) return
      e.preventDefault()
      depth.current -= 1
      if (depth.current <= 0) {
        depth.current = 0
        setDragOver(false)
      }
    }

    const onDragOver = (e: DragEvent) => {
      const fileId = getDriveFileDragId(e.dataTransfer)
      if (fileId) {
        e.preventDefault()
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
        return
      }
      if (!isOsFileDrag(e)) return
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    }

    const onDrop = (e: DragEvent) => {
      const fileId = getDriveFileDragId(e.dataTransfer)
      if (fileId) {
        e.preventDefault()
        depth.current = 0
        setDragOver(false)
        onMoveDriveFile?.(fileId)
        return
      }
      if (!isOsFileDrag(e)) return
      e.preventDefault()
      depth.current = 0
      setDragOver(false)
      const files = e.dataTransfer?.files
      if (files && files.length > 0) onFilesDrop(files)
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
  }, [enabled, disabled, onFilesDrop, onMoveDriveFile])

  return dragOver
}
