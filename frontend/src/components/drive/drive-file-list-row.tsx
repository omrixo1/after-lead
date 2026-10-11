import { Eye, MoreVertical } from 'lucide-react'

import {
  DriveFileContextMenu,
  DriveFileOptionsDropdown,
} from '@/components/drive/drive-file-action-menus'
import { useDriveContext } from '@/pages/drive/drive-context'
import { Button } from '@/components/ui/button'
import type { DragEvent, ReactNode } from 'react'

import { useAuth } from '@/auth/auth-context'
import { useDriveFileDrag } from '@/hooks/use-drive-file-drag'
import { DriveFileCardThumbnail } from '@/components/drive/drive-file-card'
import { formatDriveDate, formatFileSize, truncateDriveFileName } from '@/lib/drive-constants'
import { downloadDriveFile } from '@/lib/drive-api'
import type { DriveFile } from '@/lib/drive-storage'
import type { WorkspaceHubViewMode } from '@/lib/workspace-hub-view'
import { cn } from '@/lib/utils'

type DriveFileListRowProps = {
  file: DriveFile
  view: WorkspaceHubViewMode
  previewScope?: DriveFile[]
  onDelete: () => void
  sortHandle?: ReactNode
  className?: string
}

export function DriveFileListRow({
  file,
  view,
  previewScope,
  onDelete,
  sortHandle,
  className,
}: DriveFileListRowProps) {
  const { token } = useAuth()
  const { openFilePlayer } = useDriveContext()
  const fileDrag = useDriveFileDrag({ fileId: file.id, fileName: file.name })

  function handleFileDragStart(e: DragEvent<HTMLElement>) {
    if ((e.target as HTMLElement).closest('[data-drive-sort-handle]')) {
      e.preventDefault()
      return
    }
    fileDrag.onDragStart(e)
  }

  const compact = view === 'compact'
  const meta = `${formatFileSize(file.sizeBytes)} · ${formatDriveDate(file.updatedAt)}`

  async function handleDownload() {
    if (!token) return
    try {
      await downloadDriveFile(token, file)
    } catch {
      window.alert('Impossible de télécharger le fichier.')
    }
  }

  function handleOpen() {
    openFilePlayer(file, previewScope)
  }

  const fileActions = {
    fileName: file.name,
    onOpen: handleOpen,
    onDownload: () => void handleDownload(),
    onDelete,
  }

  return (
    <DriveFileContextMenu actions={fileActions}>
    <article
      draggable={fileDrag.draggable}
      onDragStart={handleFileDragStart}
      onDragEnd={fileDrag.onDragEnd}
      className={cn(
        'group flex min-w-0 items-center gap-3 rounded-xl border border-[#E8EAED]/90 bg-white',
        'shadow-[0_1px_2px_rgba(60,64,67,0.06)] transition-shadow hover:shadow-[0_2px_8px_rgba(60,64,67,0.1)]',
        'dark:border-border dark:bg-card',
        compact ? 'px-2 py-1.5' : 'px-3 py-2',
        fileDrag.dragging && 'opacity-50 ring-2 ring-[#1A73E8]/50',
        className,
      )}
    >
      {sortHandle}
      <button
        type="button"
        onClick={handleOpen}
        className={cn(
          'flex min-w-0 flex-1 items-center gap-3 text-left outline-none',
          sortHandle && 'pl-8',
          'focus-visible:ring-2 focus-visible:ring-[#1A73E8]/40 rounded-lg',
        )}
        aria-label={`Ouvrir ${file.name}`}
      >
        <div
          className={cn(
            'relative shrink-0 overflow-hidden rounded-lg bg-[#F8F9FA] dark:bg-muted/50',
            compact ? 'size-8' : 'size-11',
          )}
        >
          <DriveFileCardThumbnail mime={file.mime} name={file.name} file={file} token={token} />
        </div>
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              'block truncate font-medium text-[#202124] dark:text-foreground',
              compact ? 'text-[13px] leading-tight' : 'text-sm',
            )}
            title={file.name}
          >
            {truncateDriveFileName(file.name)}
          </span>
          <span
            className={cn(
              'block truncate text-[#868C98] dark:text-muted-foreground',
              compact ? 'text-[11px]' : 'text-xs',
            )}
          >
            {meta}
          </span>
        </span>
      </button>

      <div className="flex shrink-0 items-center gap-0.5">
        {!compact ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-8 text-[#5F6368] hover:text-foreground"
            aria-label={`Ouvrir ${file.name}`}
            onClick={handleOpen}
          >
            <Eye className="size-4" />
          </Button>
        ) : null}
        <DriveFileOptionsDropdown
          actions={fileActions}
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className={cn('size-8 text-[#5F6368]', compact && 'size-7')}
              aria-label={`Options pour ${file.name}`}
              onClick={(e) => e.stopPropagation()}
            >
              <MoreVertical className="size-4" />
            </Button>
          }
        />
      </div>
    </article>
    </DriveFileContextMenu>
  )
}
