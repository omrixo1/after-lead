import { formatFileSize } from '@/lib/drive-constants'
import {
  formatDriveStorageSummary,
  type DriveStorageUsage,
} from '@/lib/drive-storage-quota'
import { WORKSPACE_HUB_TITLE } from '@/lib/workspace-hub-tabs'
import { cn } from '@/lib/utils'

type DriveStorageMeterProps = {
  usage: DriveStorageUsage
  className?: string
  /** Barre compacte pour l’en-tête (à côté de la corbeille). */
  variant?: 'compact' | 'inline'
}

function barTone(usage: DriveStorageUsage): string {
  if (usage.isFull) return 'bg-[#D93025] dark:bg-red-500'
  if (usage.isNearlyFull) return 'bg-[#F9AB00] dark:bg-amber-500'
  return 'bg-[#1A73E8] dark:bg-primary'
}

function barWidth(usage: DriveStorageUsage): string {
  if (usage.usedBytes <= 0) return '0%'
  return `${Math.max(usage.usedPercent, 2)}%`
}

export function DriveStorageMeter({
  usage,
  className,
  variant = 'inline',
}: DriveStorageMeterProps) {
  const summary = formatDriveStorageSummary(usage)
  const percentLabel = Math.min(100, Math.round(usage.usedPercent))
  const usedLabel = formatFileSize(usage.usedBytes)
  const quotaLabel = formatFileSize(usage.quotaBytes)

  if (variant === 'compact') {
    return (
      <div
        className={cn(
          'flex min-w-0 max-w-[9.5rem] items-center sm:max-w-[13rem]',
          usage.isNearlyFull &&
            'rounded-md ring-1 ring-[#F9AB00]/60 dark:ring-amber-500/50',
          usage.isFull && 'rounded-md ring-1 ring-[#D93025]/60 dark:ring-red-500/50',
          className,
        )}
        title={
          usage.isFull
            ? `${summary} (Drive + Notes) — imports bloqués`
            : usage.isNearlyFull
              ? `${summary} (Drive + Notes) — espace bientôt saturé`
              : `${summary} (Drive + Notes)`
        }
        aria-label={`${summary} — ${WORKSPACE_HUB_TITLE}`}
      >
        <div className="min-w-0 flex-1">
          <div
            className="h-1 overflow-hidden rounded-full bg-[#E8EAED] dark:bg-muted"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percentLabel}
          >
            <div
              className={cn('h-full rounded-full transition-[width] duration-500 ease-out', barTone(usage))}
              style={{ width: barWidth(usage) }}
            />
          </div>
          <p className="mt-1 truncate text-[10px] leading-none tabular-nums text-[#5f6368] dark:text-muted-foreground">
            <span className="font-medium text-[#3c4043] dark:text-foreground">{usedLabel}</span>
            <span className="text-[#9aa0a6]"> / {quotaLabel}</span>
          </p>
        </div>
      </div>
    )
  }

  return (
    <section
      className={cn(
        'rounded-lg border border-[#E8EAED]/90 bg-white px-3 py-2 shadow-sm',
        'dark:border-border dark:bg-card',
        className,
      )}
      aria-label={summary}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-xs text-[#5f6368] dark:text-muted-foreground">
          <span className="font-medium text-[#202124] dark:text-foreground">Stockage</span>
          {' · '}
          {usedLabel}
          <span className="text-[#9aa0a6]"> / {quotaLabel}</span>
        </p>
        <span className="shrink-0 text-[10px] font-medium tabular-nums text-[#80868b]">
          {percentLabel}%
        </span>
      </div>
      <div
        className="mt-1.5 h-1 overflow-hidden rounded-full bg-[#E8EAED] dark:bg-muted"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percentLabel}
        aria-label={summary}
      >
        <div
          className={cn('h-full rounded-full transition-[width] duration-500 ease-out', barTone(usage))}
          style={{ width: barWidth(usage) }}
        />
      </div>
    </section>
  )
}
