import type { CSSProperties } from 'react'
import { Folder, MoreVertical } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import {
  WorkspaceHubFolderContextMenu,
  WorkspaceHubFolderOptionsDropdown,
} from '@/components/workspace/workspace-hub-folder-action-menus'
import type { WorkspaceHubViewMode } from '@/lib/workspace-hub-view'
import { cn } from '@/lib/utils'

type FolderPalette = {
  iconBg: string
  iconColor: string
  text: string
  muted: string
  cardBg: string
}

type WorkspaceHubFolderListRowProps = {
  name: string
  meta: string
  to: string
  linkState?: unknown
  palette: FolderPalette
  view: WorkspaceHubViewMode
  onEdit: () => void
  onDelete: () => void
  onPrefetch?: () => void
  className?: string
}

export function WorkspaceHubFolderListRow({
  name,
  meta,
  to,
  linkState,
  palette,
  view,
  onEdit,
  onDelete,
  onPrefetch,
  className,
}: WorkspaceHubFolderListRowProps) {
  const navigate = useNavigate()
  const compact = view === 'compact'
  const folderActions = {
    onOpen: () => navigate(to, { state: linkState }),
    onEdit,
    onDelete,
  }

  return (
    <WorkspaceHubFolderContextMenu actions={folderActions}>
    <article
      className={cn(
        'group relative flex min-w-0 items-center gap-3 rounded-xl border border-[#E8EAED]/90 bg-white',
        'shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-md',
        'dark:border-border dark:bg-card',
        compact ? 'px-2.5 py-1.5' : 'px-3 py-2.5',
        className,
      )}
      style={{ backgroundColor: palette.cardBg } as CSSProperties}
    >
      <Link
        to={to}
        state={linkState}
        onPointerEnter={onPrefetch}
        onFocus={onPrefetch}
        aria-label={`Ouvrir le dossier ${name}`}
        className="absolute inset-0 z-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]/40"
      />
      <span
        className={cn(
          'relative z-[1] flex shrink-0 items-center justify-center rounded-lg',
          compact ? 'size-8' : 'size-10',
        )}
        style={{ backgroundColor: palette.iconBg, color: palette.iconColor }}
      >
        <Folder
          className={cn(compact ? 'size-3.5' : 'size-4')}
          fill="currentColor"
          fillOpacity={0.22}
          strokeWidth={2}
          aria-hidden
        />
      </span>
      <div className="relative z-[1] min-w-0 flex-1 pointer-events-none">
        <p
          className={cn(
            'truncate font-semibold',
            compact ? 'text-[13px] leading-tight' : 'text-sm',
          )}
          style={{ color: palette.text }}
        >
          {name}
        </p>
        {!compact ? (
          <p className="mt-0.5 truncate text-xs tabular-nums" style={{ color: palette.muted }}>
            {meta}
          </p>
        ) : (
          <p className="truncate text-[11px] tabular-nums" style={{ color: palette.muted }}>
            {meta}
          </p>
        )}
      </div>
      <WorkspaceHubFolderOptionsDropdown
        actions={folderActions}
        trigger={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={cn(
              'relative z-[2] pointer-events-auto shrink-0',
              compact ? 'size-7' : 'size-8',
            )}
            aria-label={`Options pour ${name}`}
            onClick={(e) => e.stopPropagation()}
          >
            <MoreVertical className="size-4" style={{ color: palette.muted }} />
          </Button>
        }
      />
    </article>
    </WorkspaceHubFolderContextMenu>
  )
}
