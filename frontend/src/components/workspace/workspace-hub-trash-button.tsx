import { Trash } from '@phosphor-icons/react'
import { Link } from 'react-router-dom'

import { formatFileSize } from '@/lib/drive-constants'
import { workspaceHubDriveTrashPath } from '@/lib/workspace-hub-tabs'
import { cn } from '@/lib/utils'

type WorkspaceHubTrashButtonProps = {
  trashCount: number
  trashSizeBytes: number
}

const TRASH_BTN_CLASS = cn(
  'inline-flex size-9 shrink-0 items-center justify-center rounded-full',
  'border border-transparent transition-colors outline-none',
  'text-[#5F6368] hover:bg-[#F1F3F4] hover:text-foreground',
  'focus-visible:ring-2 focus-visible:ring-[#1A73E8]/45 focus-visible:ring-offset-0',
  'dark:text-muted-foreground dark:hover:bg-muted',
)

function trashTitle(trashCount: number, trashSizeBytes: number): string {
  if (trashCount <= 0) return 'Ouvrir la corbeille'
  const countLabel = `${trashCount} élément${trashCount !== 1 ? 's' : ''} en corbeille`
  if (trashSizeBytes <= 0) return countLabel
  return `${countLabel} · ${formatFileSize(trashSizeBytes)}`
}

/** Ouvre la page Corbeille (masqué sur la page corbeille elle-même). */
export function WorkspaceHubTrashButton({ trashCount, trashSizeBytes }: WorkspaceHubTrashButtonProps) {
  const title = trashTitle(trashCount, trashSizeBytes)

  return (
    <Link
      to={workspaceHubDriveTrashPath()}
      className={TRASH_BTN_CLASS}
      aria-label={title}
      title={title}
    >
      <Trash className="size-[22px] shrink-0" weight="regular" aria-hidden />
    </Link>
  )
}
