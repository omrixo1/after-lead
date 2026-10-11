import { Clock, MoreVertical, SquarePen } from 'lucide-react'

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
import { useIdeaDumpPalette } from '@/lib/idea-dump-theme'
import {
  downloadIdeaDumpNoteDoc,
  downloadIdeaDumpNotePdf,
  printIdeaDumpNote,
} from '@/lib/idea-dump-document-export'
import { splitNoteBody } from '@/lib/idea-dump-html'
import type { IdeaNote } from '@/lib/idea-dump-storage'
import { cn } from '@/lib/utils'

export const IDEA_NOTE_CARD_CLASS = 'h-[176px] w-full min-w-0'

/** Bouton d’ajout compact (hors grille des cartes notes). */
export const IDEA_DUMP_NEW_NOTE_CARD_CLASS =
  'inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-dashed px-4 sm:h-11'

type IdeaDumpNoteCardProps = {
  note: IdeaNote
  folderName?: string
  onOpen: () => void
  onPin: () => void
  onDelete: () => void
}

export function IdeaDumpNoteCard({ note, folderName, onOpen, onPin, onDelete }: IdeaDumpNoteCardProps) {
  const { token } = useAuth()
  const exportOptions = { authToken: token }
  const palette = useIdeaDumpPalette(note.color)
  const title = noteTitle(note.body)
  const preview = notePreview(note.body)
  const { title: exportTitle, content: exportContent } = splitNoteBody(note.body)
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
        IDEA_NOTE_CARD_CLASS,
        'idea-dump-card-interactive group relative flex cursor-grab flex-col overflow-hidden rounded-xl p-3 hover:shadow-md active:cursor-grabbing',
        'border border-[#ECEEF2]/90 shadow-[0_1px_8px_rgba(15,23,42,0.05)] dark:border-border/80',
        note.pinned &&
          'ring-2 ring-[#121212]/15 ring-offset-2 dark:ring-white/20 dark:ring-offset-background',
        noteDrag.dragging && 'opacity-50 ring-2 ring-[#6B8FC7]/50',
      )}
      style={{ backgroundColor: palette.cardBg }}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-[11px] font-medium leading-snug" style={{ color: palette.muted }}>
          {formatNoteDate(note.updatedAt)}
          {folderName ? (
            <span className="mt-0.5 block truncate text-[10px] font-normal opacity-90">
              {folderName}
            </span>
          ) : null}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="size-6 opacity-60 hover:opacity-100"
          aria-label="Modifier"
          onClick={onOpen}
        >
          <SquarePen className="size-3.5" style={{ color: palette.text }} />
        </Button>
      </div>

      <button type="button" onClick={onOpen} className="mt-1.5 flex min-h-0 flex-1 flex-col text-left">
        <h3 className="line-clamp-2 text-sm font-bold leading-snug" style={{ color: palette.text }}>
          {title}
        </h3>
        {preview ? (
          <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed" style={{ color: palette.muted }}>
            {preview}
          </p>
        ) : null}
      </button>

      <footer className="mt-auto flex items-center justify-between gap-1.5 pt-1.5">
        {note.reminderAt ? (
          <span className="flex items-center gap-1 text-[11px] font-medium" style={{ color: palette.text }}>
            <Clock className="size-3.5 shrink-0" />
            {formatReminderLabel(note.reminderAt)}
          </span>
        ) : (
          <span />
        )}
        <IdeaDumpNoteOptionsDropdown
          actions={noteActions}
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-6 opacity-50 group-hover:opacity-100"
              aria-label="Options"
              onClick={(e) => e.stopPropagation()}
            >
              <MoreVertical className="size-4" style={{ color: palette.text }} />
            </Button>
          }
        />
      </footer>
    </article>
    </IdeaDumpNoteContextMenu>
  )
}

type IdeaDumpNewNoteCardProps = {
  onClick: () => void
  className?: string
}

export function IdeaDumpNewNoteCard({ onClick, className }: IdeaDumpNewNoteCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        IDEA_DUMP_NEW_NOTE_CARD_CLASS,
        'border-[#D1D5DB] bg-white/80 text-[#6B7280] shadow-sm',
        'transition-colors hover:border-[#9CA3AF] hover:bg-white hover:text-[#374151]',
        'dark:border-border dark:bg-card/50 dark:hover:bg-card dark:hover:text-foreground',
        className,
      )}
    >
      <SquarePen className="size-4 shrink-0 opacity-70" aria-hidden />
      <span className="text-sm font-medium">Nouvelle note</span>
    </button>
  )
}
