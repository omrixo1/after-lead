import { useCallback, useState, type DragEvent } from 'react'

import { setDriveFileDragData } from '@/lib/drive-drag'

type UseDriveFileDragOptions = {
  fileId: string
  fileName: string
  disabled?: boolean
}

export function useDriveFileDrag({ fileId, fileName, disabled }: UseDriveFileDragOptions) {
  const [dragging, setDragging] = useState(false)

  const onDragStart = useCallback(
    (e: DragEvent) => {
      if (disabled) {
        e.preventDefault()
        return
      }
      setDriveFileDragData(e.dataTransfer, fileId, fileName)
      setDragging(true)
    },
    [disabled, fileId, fileName],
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
