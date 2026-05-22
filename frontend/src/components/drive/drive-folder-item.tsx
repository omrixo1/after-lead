import type { CSSProperties } from 'react'

import { DriveFolderCard } from '@/components/drive/drive-folder-card'
import { WorkspaceHubFolderListRow } from '@/components/workspace/workspace-hub-folder-list-row'
import { formatDriveDate } from '@/lib/drive-constants'
import { useIdeaDumpPalette } from '@/lib/idea-dump-theme'
import { DriveFolderDropTarget } from '@/components/drive/drive-folder-drop-target'
import type { DriveFolder } from '@/lib/drive-storage'
import type { WorkspaceHubViewMode } from '@/lib/workspace-hub-view'

type DriveFolderItemProps = {
  folder: DriveFolder
  fileCount?: number
  to: string
  view: WorkspaceHubViewMode
  onEdit: () => void
  onDelete: () => void
  onMoveFile: (fileId: string, folderId: string | null) => void | Promise<void>
  onUploadFiles?: (files: File[]) => void | Promise<void>
  className?: string
  style?: CSSProperties
}

export function DriveFolderItem({
  folder,
  fileCount,
  to,
  view,
  onEdit,
  onDelete,
  onMoveFile,
  onUploadFiles,
  className,
  style,
}: DriveFolderItemProps) {
  const palette = useIdeaDumpPalette(folder.color)
  const meta =
    fileCount != null && fileCount > 0
      ? `${fileCount} fichier${fileCount > 1 ? 's' : ''}`
      : undefined

  const inner =
    view === 'grid' ? (
      <DriveFolderCard
        folder={folder}
        fileCount={fileCount}
        to={to}
        onEdit={onEdit}
        onDelete={onDelete}
        className={className}
        style={style}
      />
    ) : (
      <WorkspaceHubFolderListRow
        name={folder.name}
        meta={meta ?? formatDriveDate(folder.updatedAt)}
        to={to}
        linkState={{ folder }}
        palette={palette}
        view={view}
        onEdit={onEdit}
        onDelete={onDelete}
        className={className}
      />
    )

  return (
    <DriveFolderDropTarget
      folderId={folder.id}
      onMoveFile={onMoveFile}
      onUploadFiles={onUploadFiles}
    >
      {inner}
    </DriveFolderDropTarget>
  )
}
