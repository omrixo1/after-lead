import { AlertTriangle, HardDrive } from 'lucide-react'
import { Link } from 'react-router-dom'

import {
  formatDriveStorageFullMessage,
  formatDriveStorageNearlyFullMessage,
  type DriveStorageUsage,
} from '@/lib/drive-storage-quota'
import { workspaceHubDriveTrashPath } from '@/lib/workspace-hub-tabs'
import { cn } from '@/lib/utils'

type DriveStorageQuotaBannerProps = {
  usage: DriveStorageUsage
  className?: string
}

export function DriveStorageQuotaBanner({ usage, className }: DriveStorageQuotaBannerProps) {
  if (!usage.isNearlyFull && !usage.isFull) return null

  const full = usage.isFull || usage.remainingBytes <= 0

  return (
    <div
      role="alert"
      className={cn(
        'flex gap-3 rounded-xl border px-4 py-3 text-sm shadow-sm',
        full
          ? 'border-[#F5C2C7] bg-[#FCE8E6] text-[#5F2120] dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-100'
          : 'border-[#FEEFC3] bg-[#FEF7E0] text-[#5C4A12] dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-100',
        className,
      )}
    >
      <AlertTriangle
        className={cn(
          'mt-0.5 size-5 shrink-0',
          full ? 'text-[#D93025] dark:text-red-400' : 'text-[#F9AB00] dark:text-amber-400',
        )}
        aria-hidden
      />
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="font-semibold leading-snug">
          {full ? 'Espace Drive saturé' : 'Espace Drive presque plein'}
        </p>
        <p className="text-[13px] leading-relaxed opacity-95">
          {full ? formatDriveStorageFullMessage(usage) : formatDriveStorageNearlyFullMessage(usage)}
        </p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium">
          {full ? (
            <span className="inline-flex items-center gap-1.5">
              <HardDrive className="size-3.5 opacity-70" aria-hidden />
              Les imports sont bloqués tant que l’espace n’est pas libéré.
            </span>
          ) : null}
          <Link
            to={workspaceHubDriveTrashPath()}
            className={cn(
              'underline underline-offset-2 hover:opacity-80',
              full ? 'text-[#B31412] dark:text-red-300' : 'text-[#8B6914] dark:text-amber-300',
            )}
          >
            Ouvrir la corbeille
          </Link>
        </p>
      </div>
    </div>
  )
}
