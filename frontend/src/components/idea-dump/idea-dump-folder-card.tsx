import type { CSSProperties } from 'react'
import { Folder, MoreVertical, Plus } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import {
  WorkspaceHubFolderContextMenu,
  WorkspaceHubFolderOptionsDropdown,
} from '@/components/workspace/workspace-hub-folder-action-menus'
import { formatNoteDate } from '@/lib/idea-dump-constants'
import { prefetchIdeaDumpFolderRoute } from '@/lib/idea-dump-route-prefetch'
import { useIdeaDumpPalette } from '@/lib/idea-dump-theme'
import type { IdeaFolder } from '@/lib/idea-dump-storage'
import { cn } from '@/lib/utils'

export const IDEA_FOLDER_CARD_CLASS = 'h-[104px] w-full'

/** Bouton d’ajout compact (hors grille des cartes dossiers). */
export const IDEA_DUMP_NEW_FOLDER_BUTTON_CLASS =
  'inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-dashed px-4 sm:h-11'

type IdeaDumpFolderCardProps = {
  folder: IdeaFolder
  noteCount?: number
  to: string
  onEdit: () => void
  onDelete: () => void
  className?: string
  style?: CSSProperties
}

export function IdeaDumpFolderCard({
  folder,
  noteCount,
  to,
  onEdit,
  onDelete,
  className,
  style,
}: IdeaDumpFolderCardProps) {
  const navigate = useNavigate()
  const palette = useIdeaDumpPalette(folder.color)
  const meta =
    noteCount != null && noteCount > 0
      ? `${noteCount} note${noteCount > 1 ? 's' : ''}`
      : formatNoteDate(folder.updatedAt)

  const folderActions = {
    onOpen: () => navigate(to, { state: { folder } }),
    onEdit,
    onDelete,
  }

  return (
    <WorkspaceHubFolderContextMenu actions={folderActions}>
    <article
      className={cn(
        IDEA_FOLDER_CARD_CLASS,
        'group relative flex flex-col rounded-xl border border-black/[0.06] p-3',
        'shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_rgba(15,23,42,0.04)]',
        'idea-dump-card-interactive',
        'dark:border-white/[0.08] dark:hover:border-white/[0.12]',
        className,
      )}
      style={{ backgroundColor: palette.cardBg, ...style }}
    >
      <Link
        to={to}
        state={{ folder }}
        onPointerEnter={prefetchIdeaDumpFolderRoute}
        onFocus={prefetchIdeaDumpFolderRoute}
        aria-label={`Ouvrir le dossier ${folder.name}`}
        className={cn(
          'absolute inset-0 z-0 rounded-xl',
          'outline-none focus-visible:ring-2 focus-visible:ring-[#121212]/20 focus-visible:ring-offset-2',
        )}
      />
      <div className="relative z-[1] flex min-h-0 flex-1 flex-col pointer-events-none">
        <div className="flex items-start justify-between gap-1">
          <span
            className="flex size-7 shrink-0 items-center justify-center rounded-lg shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]"
            style={{ backgroundColor: palette.iconBg, color: palette.iconColor }}
          >
            <Folder className="size-3.5" fill="currentColor" fillOpacity={0.22} strokeWidth={2} />
          </span>
          <WorkspaceHubFolderOptionsDropdown
            actions={folderActions}
            trigger={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="pointer-events-auto size-6 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
                aria-label="Options dossier"
                onClick={(e) => e.stopPropagation()}
              >
                <MoreVertical className="size-3.5" style={{ color: palette.muted }} />
              </Button>
            }
          />
        </div>
        <div className="mt-auto min-w-0 text-left">
          <h3
            className="truncate text-[13px] font-semibold leading-tight tracking-tight"
            style={{ color: palette.text }}
          >
            {folder.name}
          </h3>
          <p className="mt-1 truncate text-[10px] font-medium tabular-nums" style={{ color: palette.muted }}>
            {meta}
          </p>
        </div>
      </div>
    </article>
    </WorkspaceHubFolderContextMenu>
  )
}

type IdeaDumpNewFolderCardProps = {
  onClick: () => void
}

export function IdeaDumpNewFolderCard({ onClick }: IdeaDumpNewFolderCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        IDEA_DUMP_NEW_FOLDER_BUTTON_CLASS,
        'border-[#D1D5DB] bg-white/80 text-[#6B7280] shadow-sm',
        'transition-colors hover:border-[#9CA3AF] hover:bg-white hover:text-[#374151]',
        'dark:border-border dark:bg-card/50 dark:hover:bg-card dark:hover:text-foreground',
      )}
    >
      <Plus className="size-4 shrink-0 opacity-70" aria-hidden />
      <span className="text-sm font-medium">Nouveau dossier</span>
    </button>
  )
}
