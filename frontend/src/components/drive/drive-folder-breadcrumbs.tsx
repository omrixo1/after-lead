import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'

import { WORKSPACE_HUB_NAV_HREF, workspaceHubDriveFolderPath } from '@/lib/workspace-hub-tabs'
import type { DriveFolder } from '@/lib/drive-storage'
import { driveFolderAncestors } from '@/lib/drive-folder-tree'
import { cn } from '@/lib/utils'

type DriveFolderBreadcrumbsProps = {
  folders: DriveFolder[]
  currentFolder: DriveFolder
  className?: string
}

export function DriveFolderBreadcrumbs({
  folders,
  currentFolder,
  className,
}: DriveFolderBreadcrumbsProps) {
  const ancestors = driveFolderAncestors(folders, currentFolder.id)

  return (
    <nav
      aria-label="Fil d'Ariane Drive"
      className={cn(
        'flex min-w-0 flex-wrap items-center gap-1 text-sm text-[#6B7280] dark:text-muted-foreground',
        className,
      )}
    >
      <Link
        to={WORKSPACE_HUB_NAV_HREF}
        className="shrink-0 rounded px-1 py-0.5 font-medium transition-colors hover:bg-black/[0.04] hover:text-foreground dark:hover:bg-white/10"
      >
        Drive
      </Link>
      {ancestors.map((folder) => (
        <span key={folder.id} className="flex min-w-0 items-center gap-1">
          <ChevronRight className="size-3.5 shrink-0 opacity-50" aria-hidden />
          <Link
            to={workspaceHubDriveFolderPath(folder.id)}
            state={{ folder }}
            className="max-w-[12rem] truncate rounded px-1 py-0.5 font-medium transition-colors hover:bg-black/[0.04] hover:text-foreground dark:hover:bg-white/10"
            title={folder.name}
          >
            {folder.name}
          </Link>
        </span>
      ))}
      <ChevronRight className="size-3.5 shrink-0 opacity-50" aria-hidden />
      <span
        className="min-w-0 truncate font-semibold text-[#121212] dark:text-foreground"
        title={currentFolder.name}
      >
        {currentFolder.name}
      </span>
    </nav>
  )
}
