import { Clock, MoreVertical, Pin, SquarePen } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { useIdeaDumpNoteDrag } from '@/hooks/use-idea-dump-note-drag'
import { Button } from '@/components/ui/button'
import {
  IdeaDumpNoteContextMenu,
  IdeaDumpNoteOptionsDropdown,
} from '@/components/idea-dump/idea-dump-note-action-menus'
import {
  formatNoteDate,
  formatReminderLabel,
  notePreview,
  noteTitle,
} from '@/lib/idea-dump-constants'
import {
  downloadIdeaDumpNoteDoc,
  downloadIdeaDumpNotePdf,
  printIdeaDumpNote,
} from '@/lib/idea-dump-document-export'
import { splitNoteBody } from '@/lib/idea-dump-html'
import { useIdeaDumpPalette } from '@/lib/idea-dump-theme'
import type { IdeaNote } from '@/lib/idea-dump-storage'
import type { WorkspaceHubViewMode } from '@/lib/workspace-hub-view'
import { cn } from '@/lib/utils'

type IdeaDumpNoteListRowProps = {
  note: IdeaNote
  folderName?: string
  view: WorkspaceHubViewMode
  onOpen: () => void
  onPin: () => void
  onDelete: () => void
  className?: string
}

export function IdeaDumpNoteListRow({
  note,
  folderName,
  view,
  onOpen,
  onPin,
  onDelete,
  className,
}: IdeaDumpNoteListRowProps) {
  const { token } = useAuth()
  const palette = useIdeaDumpPalette(note.color)
  const compact = view === 'compact'
  const title = noteTitle(note.body)
  const preview = notePreview(note.body)
  const { title: exportTitle, content: exportContent } = splitNoteBody(note.body)
  const exportOptions = { authToken: token }
  const noteDrag = useIdeaDumpNoteDrag({
    noteId: note.id,
    label: title || 'Note',
  })

  const noteActions = {
    pinned: Boolean(note.pinned),
    onOpen,
    onPrint: () =>
      void printIdeaDumpNote(exportTitle || title, exportContent || note.body, exportOptions),
    onDownloadPdf: () =>
      void downloadIdeaDumpNotePdf(exportTitle || title, exportContent || note.body, exportOptions),
    onDownloadDoc: () =>
      void downloadIdeaDumpNoteDoc(exportTitle || title, exportContent || note.body, exportOptions),
    onPin,
    onDelete,
  }

  return (
    <IdeaDumpNoteContextMenu actions={noteActions}>
    <article
      draggable={noteDrag.draggable}
      onDragStart={noteDrag.onDragStart}
      onDragEnd={noteDrag.onDragEnd}
      className={cn(
        'group flex min-w-0 cursor-grab items-center gap-3 rounded-xl border border-[#ECEEF2]/90',
        'shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-md active:cursor-grabbing',
        'dark:border-border/80',
        note.pinned && 'ring-1 ring-[#121212]/10 dark:ring-white/15',
        compact ? 'px-2.5 py-1.5' : 'px-3 py-2.5',
        noteDrag.dragging && 'opacity-50 ring-2 ring-[#6B8FC7]/50',
        className,
      )}
      style={{ backgroundColor: palette.cardBg }}
    >
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          'flex min-w-0 flex-1 items-center gap-3 text-left outline-none',
          'focus-visible:ring-2 focus-visible:ring-[#1A73E8]/40 rounded-lg',
        )}
      >
        <span
          className={cn(
            'flex shrink-0 items-center justify-center rounded-lg',
            compact ? 'size-8' : 'size-10',
          )}
          style={{ backgroundColor: palette.iconBg, color: palette.iconColor }}
        >
          <SquarePen className={cn(compact ? 'size-3.5' : 'size-4')} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            {note.pinned ? (
              <Pin className="size-3 shrink-0 opacity-70" style={{ color: palette.text }} aria-hidden />
            ) : null}
            <span
              className={cn(
                'truncate font-semibold',
                compact ? 'text-[13px]' : 'text-sm',
              )}
              style={{ color: palette.text }}
              title={title}
            >
              {title}
            </span>
          </span>
          <span
            className={cn(
              'block truncate',
              compact ? 'text-[11px]' : 'text-xs',
            )}
            style={{ color: palette.muted }}
          >
            {compact
              ? formatNoteDate(note.updatedAt)
              : preview
                ? `${formatNoteDate(note.updatedAt)} · ${preview}`
                : `${formatNoteDate(note.updatedAt)}${folderName ? ` · ${folderName}` : ''}`}
          </span>
          {note.reminderAt && !compact ? (
            <span
              className="mt-0.5 flex items-center gap-1 text-[11px] font-medium"
              style={{ color: palette.text }}
            >
              <Clock className="size-3 shrink-0" aria-hidden />
              {formatReminderLabel(note.reminderAt)}
            </span>
          ) : null}
        </span>
      </button>

      <IdeaDumpNoteOptionsDropdown
        actions={noteActions}
        trigger={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={cn('size-8 shrink-0', compact && 'size-7')}
            aria-label="Options"
            onClick={(e) => e.stopPropagation()}
          >
            <MoreVertical className="size-4" style={{ color: palette.text }} />
          </Button>
        }
      />
    </article>
    </IdeaDumpNoteContextMenu>
  )
}
