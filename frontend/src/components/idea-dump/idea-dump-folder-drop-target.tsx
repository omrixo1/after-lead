import { useCallback, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { FolderInput } from 'lucide-react'

import {
  getIdeaDumpNoteDragId,
  isIdeaDumpNoteDrag,
} from '@/lib/idea-dump-drag'
import { cn } from '@/lib/utils'

type IdeaDumpFolderDropTargetProps = {
  /** `null` = notes sans dossier (racine). */
  folderId: string | null
  children: ReactNode
  className?: string
  onMoveNote: (noteId: string, targetFolderId: string | null) => void | Promise<void>
}

export function IdeaDumpFolderDropTarget({
  folderId,
  children,
  className,
  onMoveNote,
}: IdeaDumpFolderDropTargetProps) {
  const [dragOver, setDragOver] = useState(false)
  const depth = useRef(0)

  const onDragEnter = useCallback((e: DragEvent) => {
    if (!isIdeaDumpNoteDrag(e.dataTransfer)) return
    e.preventDefault()
    e.stopPropagation()
    depth.current += 1
    setDragOver(true)
  }, [])

  const onDragLeave = useCallback((e: DragEvent) => {
    if (!isIdeaDumpNoteDrag(e.dataTransfer)) return
    e.preventDefault()
    e.stopPropagation()
    depth.current = Math.max(0, depth.current - 1)
    if (depth.current === 0) setDragOver(false)
  }, [])

  const onDragOver = useCallback((e: DragEvent) => {
    if (!isIdeaDumpNoteDrag(e.dataTransfer)) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'move'
  }, [])

  const onDrop = useCallback(
    (e: DragEvent) => {
      if (!isIdeaDumpNoteDrag(e.dataTransfer)) return
      e.preventDefault()
      e.stopPropagation()
      depth.current = 0
      setDragOver(false)

      const noteId = getIdeaDumpNoteDragId(e.dataTransfer)
      if (noteId) void onMoveNote(noteId, folderId)
    },
    [folderId, onMoveNote],
  )

  return (
    <div
      className={cn('relative min-w-0', className)}
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      {children}
      {dragOver ? (
        <div
          className={cn(
            'pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-xl',
            'border-2 border-dashed border-[#6B8FC7] bg-[#6B8FC7]/15',
            'dark:border-primary dark:bg-primary/20',
          )}
          aria-hidden
        >
          <FolderInput className="size-4 shrink-0 text-[#6B8FC7] dark:text-primary" />
        </div>
      ) : null}
    </div>
  )
}
