import { useCallback, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { FolderInput } from 'lucide-react'

import {
  getDriveFileDragId,
  isDriveFileDrag,
  isExternalFileDrag,
} from '@/lib/drive-drag'
import { cn } from '@/lib/utils'

type DriveFolderDropTargetProps = {
  /** `null` = racine (hors dossier). */
  folderId: string | null
  children: ReactNode
  className?: string
  onMoveFile: (fileId: string, targetFolderId: string | null) => void | Promise<void>
  onUploadFiles?: (files: File[]) => void | Promise<void>
}

export function DriveFolderDropTarget({
  folderId,
  children,
  className,
  onMoveFile,
  onUploadFiles,
}: DriveFolderDropTargetProps) {
  const [dragOver, setDragOver] = useState(false)
  const depth = useRef(0)

  const onDragEnter = useCallback((e: DragEvent) => {
    if (!isDriveFileDrag(e.dataTransfer) && !isExternalFileDrag(e.dataTransfer)) return
    e.preventDefault()
    e.stopPropagation()
    depth.current += 1
    setDragOver(true)
  }, [])

  const onDragLeave = useCallback((e: DragEvent) => {
    if (!isDriveFileDrag(e.dataTransfer) && !isExternalFileDrag(e.dataTransfer)) return
    e.preventDefault()
    e.stopPropagation()
    depth.current = Math.max(0, depth.current - 1)
    if (depth.current === 0) setDragOver(false)
  }, [])

  const onDragOver = useCallback((e: DragEvent) => {
    if (!isDriveFileDrag(e.dataTransfer) && !isExternalFileDrag(e.dataTransfer)) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = isDriveFileDrag(e.dataTransfer) ? 'move' : 'copy'
  }, [])

  const onDrop = useCallback(
    (e: DragEvent) => {
      if (!isDriveFileDrag(e.dataTransfer) && !isExternalFileDrag(e.dataTransfer)) return
      e.preventDefault()
      e.stopPropagation()
      depth.current = 0
      setDragOver(false)

      const fileId = getDriveFileDragId(e.dataTransfer)
      if (fileId) {
        void onMoveFile(fileId, folderId)
        return
      }

      if (onUploadFiles && e.dataTransfer.files.length > 0) {
        void onUploadFiles([...e.dataTransfer.files])
      }
    },
    [folderId, onMoveFile, onUploadFiles],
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
            'border-2 border-dashed border-[#1A73E8] bg-[#E8F0FE]/90',
            'dark:border-primary dark:bg-primary/20',
          )}
          aria-hidden
        >
          <FolderInput className="size-4 shrink-0 text-[#1A73E8] dark:text-primary" />
        </div>
      ) : null}
    </div>
  )
}
