import { FileUp } from 'lucide-react'
import {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from 'react'

import { FullPageFileDropOverlay } from '@/components/shared/full-page-file-drop-overlay'
import { useWindowFileDrop } from '@/hooks/use-window-file-drop'
import { getDriveFileDragId, isExternalFileDrag } from '@/lib/drive-drag'
import {
  canAcceptDriveUploads,
  formatDriveStorageFullMessage,
  type DriveStorageUsage,
} from '@/lib/drive-storage-quota'
import { cn } from '@/lib/utils'

const MAX_FILE_BYTES = 50 * 1024 * 1024

type DriveDropZoneProps = {
  children: ReactNode
  disabled?: boolean
  /** Glisser-déposer actif sur toute la fenêtre (pas seulement la zone enfant). */
  fillPage?: boolean
  onUploadFiles: (files: File[]) => void | Promise<void>
  /** Déplacer un fichier Drive vers la racine (hors dossier). */
  onMoveFileToRoot?: (fileId: string) => void | Promise<void>
  storageUsage?: DriveStorageUsage | null
  className?: string
}

export type DriveDropZoneHandle = {
  openFilePicker: () => void
}

export const DriveDropZone = forwardRef<DriveDropZoneHandle, DriveDropZoneProps>(
  function DriveDropZone(
    {
      children,
      disabled,
      fillPage = false,
      onUploadFiles,
      onMoveFileToRoot,
      storageUsage = null,
      className,
    },
    ref,
  ) {
    const [localDragOver, setLocalDragOver] = useState(false)
    const fileRef = useRef<HTMLInputElement>(null)
    const dragDepth = useRef(0)

    useImperativeHandle(ref, () => ({
      openFilePicker: () => fileRef.current?.click(),
    }))

    const handleFiles = useCallback(
      async (list: FileList | File[] | null) => {
        if (!list || disabled) return
        const files = (list instanceof FileList ? [...list] : list).filter(
          (f) => f.size > 0 && f.size <= MAX_FILE_BYTES,
        )
        if (!files.length) {
          window.alert('Fichiers vides ou trop volumineux (max. 50 Mo par fichier).')
          return
        }
        if (storageUsage && !canAcceptDriveUploads(storageUsage)) {
          window.alert(formatDriveStorageFullMessage(storageUsage))
          return
        }
        await onUploadFiles(files)
      },
      [disabled, onUploadFiles, storageUsage],
    )

    const onWindowDrop = useCallback(
      (files: FileList) => {
        void handleFiles(files)
      },
      [handleFiles],
    )

    const windowDragOver = useWindowFileDrop({
      enabled: fillPage,
      disabled,
      onDrop: onWindowDrop,
      onMoveDriveFile: onMoveFileToRoot,
    })

    const onDragEnter = useCallback(
      (e: DragEvent) => {
        if (fillPage) return
        e.preventDefault()
        e.stopPropagation()
        dragDepth.current += 1
        if (disabled) return
        if (isExternalFileDrag(e.dataTransfer)) setLocalDragOver(true)
      },
      [disabled, fillPage],
    )

    const onDragLeave = useCallback(
      (e: DragEvent) => {
        if (fillPage) return
        e.preventDefault()
        e.stopPropagation()
        dragDepth.current = Math.max(0, dragDepth.current - 1)
        if (dragDepth.current === 0) setLocalDragOver(false)
      },
      [fillPage],
    )

    const onDragOver = useCallback(
      (e: DragEvent) => {
        if (fillPage) return
        e.preventDefault()
        e.stopPropagation()
      },
      [fillPage],
    )

    const onDrop = useCallback(
      (e: DragEvent) => {
        if (fillPage) return
        e.preventDefault()
        e.stopPropagation()
        dragDepth.current = 0
        setLocalDragOver(false)
        const fileId = getDriveFileDragId(e.dataTransfer)
        if (fileId) {
          void onMoveFileToRoot?.(fileId)
          return
        }
        void handleFiles(e.dataTransfer.files)
      },
      [fillPage, handleFiles, onMoveFileToRoot],
    )

    const dragOver = fillPage ? windowDragOver : localDragOver

    return (
      <div
        className={cn(
          'relative min-w-0',
          fillPage && 'min-h-[calc(100dvh-11rem)]',
          className,
        )}
        onDragEnter={onDragEnter}
        onDragLeave={onDragLeave}
        onDragOver={onDragOver}
        onDrop={onDrop}
      >
        <input
          ref={fileRef}
          type="file"
          multiple
          className="sr-only"
          disabled={disabled}
          onChange={(e) => {
            void handleFiles(e.target.files)
            e.target.value = ''
          }}
        />
        {children}
        {fillPage ? (
          <FullPageFileDropOverlay
            open={dragOver}
            variant="drive"
            title="Déposer les fichiers"
            hint="Relâchez pour importer dans ce dossier. Tous les formats jusqu’à 50 Mo."
          />
        ) : dragOver ? (
          <div
            className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-xl border-2 border-dashed border-[#6366F1] bg-indigo-50/80 backdrop-blur-[1px] dark:border-indigo-400 dark:bg-indigo-950/50"
            aria-hidden
          >
            <p className="flex items-center gap-2 text-sm font-medium text-indigo-700 dark:text-indigo-200">
              <FileUp className="size-5" />
              Déposer les fichiers ici
            </p>
          </div>
        ) : null}
      </div>
    )
  },
)
