import { FileUp, Loader2 } from 'lucide-react'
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
import { Button } from '@/components/ui/button'
import { useWindowFileDrop } from '@/hooks/use-window-file-drop'
import { useWindowIdeaDumpNoteDrop } from '@/hooks/use-window-idea-dump-note-drop'
import { isIdeaDumpNoteDrag } from '@/lib/idea-dump-drag'
import {
  filterImportableIdeaDumpDocuments,
  ideaDumpDocumentAccept,
  prefetchIdeaDumpDocumentImport,
} from '@/lib/idea-dump-document-import'
import type { IdeaDumpFolderImportProgress } from '@/lib/idea-dump-folder-import'
import { cn } from '@/lib/utils'

type IdeaDumpFolderDropZoneProps = {
  children: ReactNode
  disabled?: boolean
  /** Glisser-déposer actif sur toute la fenêtre. */
  fillPage?: boolean
  importing?: boolean
  importProgress?: IdeaDumpFolderImportProgress | null
  onImportFiles: (files: File[]) => void | Promise<void>
  /** Déposer une note sur la page (ex. retirer du dossier courant). */
  onMoveNoteToRoot?: (noteId: string) => void | Promise<void>
  className?: string
}

export type IdeaDumpFolderDropZoneHandle = {
  openFilePicker: () => void
}

export const IdeaDumpFolderDropZone = forwardRef<
  IdeaDumpFolderDropZoneHandle,
  IdeaDumpFolderDropZoneProps
>(function IdeaDumpFolderDropZone(
  {
    children,
    disabled,
    fillPage = false,
    importing,
    importProgress,
    onImportFiles,
    onMoveNoteToRoot,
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
      if (!list || disabled || importing) return
      const files = filterImportableIdeaDumpDocuments(
        list instanceof FileList ? [...list] : list,
      )
      if (!files.length) {
        window.alert('Formats acceptés : PDF, .doc et .docx (max. 15 Mo par fichier).')
        return
      }
      await onImportFiles(files)
    },
    [disabled, importing, onImportFiles],
  )

  const onWindowDrop = useCallback(
    (files: FileList) => {
      void handleFiles(files)
    },
    [handleFiles],
  )

  const windowDragOver = useWindowFileDrop({
    enabled: fillPage,
    disabled: disabled || importing,
    onDrop: onWindowDrop,
  })

  const onMoveNoteToRootStable = useCallback(
    (noteId: string) => {
      void onMoveNoteToRoot?.(noteId)
    },
    [onMoveNoteToRoot],
  )

  const windowNoteDragOver = useWindowIdeaDumpNoteDrop({
    enabled: fillPage && Boolean(onMoveNoteToRoot),
    disabled: disabled || importing,
    onNoteDrop: onMoveNoteToRootStable,
  })

  const onDragEnter = useCallback(
    (e: DragEvent) => {
      if (fillPage) return
      if (isIdeaDumpNoteDrag(e.dataTransfer)) return
      e.preventDefault()
      e.stopPropagation()
      dragDepth.current += 1
      if (disabled || importing) return
      if (e.dataTransfer.types.includes('Files')) {
        setLocalDragOver(true)
        prefetchIdeaDumpDocumentImport()
      }
    },
    [disabled, importing, fillPage],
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
      if (disabled || importing) return
      e.dataTransfer.dropEffect = 'copy'
    },
    [disabled, importing, fillPage],
  )

  const onDrop = useCallback(
    (e: DragEvent) => {
      if (fillPage) return
      e.preventDefault()
      e.stopPropagation()
      dragDepth.current = 0
      setLocalDragOver(false)
      if (disabled || importing) return
      void handleFiles(e.dataTransfer.files)
    },
    [disabled, importing, fillPage, handleFiles],
  )

  const dragOver = fillPage ? windowDragOver || windowNoteDragOver : localDragOver
  const showLocalOverlay = !fillPage && (dragOver || importing)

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
        accept={ideaDumpDocumentAccept()}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          void handleFiles(e.target.files)
          e.target.value = ''
        }}
      />

      {children}

      {fillPage ? (
        <FullPageFileDropOverlay
          open={dragOver || Boolean(importing)}
          variant="notes"
          title={importing ? 'Import en cours…' : 'Déposer vos documents'}
          hint="PDF, Word (.doc, .docx) — chaque fichier devient une note dans ce dossier."
          loading={importing}
          loadingDetail={
            importProgress
              ? `${importProgress.done}/${importProgress.total} — ${importProgress.fileName}`
              : null
          }
        />
      ) : showLocalOverlay ? (
        <div
          className={cn(
            'pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-10 text-center',
            dragOver
              ? 'border-[#6B8FC7] bg-[#6B8FC7]/10 dark:border-primary/60 dark:bg-primary/10'
              : 'border-[#D8DCE3] bg-white/90 dark:border-border dark:bg-card/95',
          )}
          aria-live="polite"
        >
          {importing ? (
            <>
              <Loader2 className="size-10 animate-spin text-[#6B8FC7] dark:text-primary" />
              <p className="text-sm font-semibold text-[#121212] dark:text-foreground">
                Import en cours…
              </p>
              {importProgress ? (
                <p className="max-w-md truncate text-xs text-[#6B7280] dark:text-muted-foreground">
                  {importProgress.done}/{importProgress.total} — {importProgress.fileName}
                </p>
              ) : null}
            </>
          ) : (
            <>
              <FileUp className="size-10 text-[#6B8FC7] dark:text-primary" />
              <p className="text-sm font-semibold text-[#121212] dark:text-foreground">
                Déposez vos fichiers ici
              </p>
              <p className="max-w-sm text-xs text-[#6B7280] dark:text-muted-foreground">
                PDF, Word (.doc, .docx) — chaque fichier devient une note dans ce dossier.
              </p>
            </>
          )}
        </div>
      ) : null}
    </div>
  )
})

export function IdeaDumpFolderImportButton({
  disabled,
  importing,
  onPickFiles,
}: {
  disabled?: boolean
  importing?: boolean
  onPickFiles: () => void
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled || importing}
      onClick={onPickFiles}
      className="shrink-0 gap-2"
    >
      {importing ? <Loader2 className="size-4 animate-spin" /> : <FileUp className="size-4" />}
      Importer PDF / Word
    </Button>
  )
}
