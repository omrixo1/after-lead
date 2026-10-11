import { Loader2, RotateCcw, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { formatFileSize } from '@/lib/drive-constants'
import type { WorkspaceHubViewMode } from '@/lib/workspace-hub-view'
import { cn } from '@/lib/utils'

function daysLabel(days: number) {
  if (days <= 0) return 'Suppression imminente'
  if (days === 1) return '1 jour restant'
  return `${days} jours restants`
}

type WorkspaceHubTrashItemProps = {
  title: string
  subtitle: string
  daysRemaining: number
  sizeBytes?: number
  icon: ReactNode
  busy: boolean
  view: WorkspaceHubViewMode
  onRestore: () => void
  onPurge: () => void
}

function TrashActions({
  busy,
  onRestore,
  onPurge,
  className,
}: {
  busy: boolean
  onRestore: () => void
  onPurge: () => void
  className?: string
}) {
  return (
    <div className={cn('flex shrink-0 items-center gap-1', className)}>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8"
        disabled={busy}
        title="Restaurer"
        onClick={onRestore}
      >
        {busy ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <RotateCcw className="size-4" aria-hidden />
        )}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8 text-destructive hover:text-destructive"
        disabled={busy}
        title="Supprimer définitivement"
        onClick={onPurge}
      >
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </div>
  )
}

export function WorkspaceHubTrashItem({
  title,
  subtitle,
  daysRemaining,
  sizeBytes,
  icon,
  busy,
  view,
  onRestore,
  onPurge,
}: WorkspaceHubTrashItemProps) {
  const meta = [
    subtitle,
    sizeBytes != null && sizeBytes > 0 ? formatFileSize(sizeBytes) : null,
    daysLabel(daysRemaining),
  ]
    .filter(Boolean)
    .join(' · ')

  if (view === 'grid') {
    return (
      <article
        className={cn(
          'flex min-w-0 flex-col overflow-hidden rounded-xl border border-[#E8EAED]/90 bg-white',
          'shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-border dark:bg-card',
        )}
      >
        <div className="flex min-h-0 flex-1 flex-col p-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#F5F6F8] dark:bg-muted">
            {icon}
          </div>
          <p
            className="mt-2 line-clamp-2 text-sm font-medium text-[#121212] dark:text-foreground"
            title={title}
          >
            {title}
          </p>
          <p className="mt-1 line-clamp-2 text-xs text-[#868C98] dark:text-muted-foreground">{meta}</p>
        </div>
        <TrashActions
          busy={busy}
          onRestore={onRestore}
          onPurge={onPurge}
          className="justify-end border-t border-[#F0F1F3] px-2 py-1.5 dark:border-border"
        />
      </article>
    )
  }

  const compact = view === 'compact'

  return (
    <article
      className={cn(
        'flex min-w-0 items-center gap-3 rounded-xl border border-[#E8EAED]/90 bg-white',
        'dark:border-border dark:bg-card',
        compact ? 'px-2.5 py-1.5' : 'px-3 py-2.5',
      )}
    >
      <div
        className={cn(
          'flex shrink-0 items-center justify-center rounded-lg bg-[#F5F6F8] dark:bg-muted',
          compact ? 'size-8' : 'size-10',
        )}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            'truncate font-medium text-[#121212] dark:text-foreground',
            compact ? 'text-xs' : 'text-sm',
          )}
          title={title}
        >
          {title}
        </p>
        <p className="mt-0.5 truncate text-xs text-[#868C98] dark:text-muted-foreground">{meta}</p>
      </div>
      <TrashActions busy={busy} onRestore={onRestore} onPurge={onPurge} />
    </article>
  )
}
