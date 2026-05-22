import type { ReactNode } from 'react'

import { DriveFileCard } from '@/components/drive/drive-file-card'
import { DriveFileListRow } from '@/components/drive/drive-file-list-row'
import type { DriveFile } from '@/lib/drive-storage'
import type { WorkspaceHubViewMode } from '@/lib/workspace-hub-view'

type DriveFileItemProps = {
  file: DriveFile
  view: WorkspaceHubViewMode
  previewScope?: DriveFile[]
  onDelete: () => void
  sortHandle?: ReactNode
  className?: string
}

export function DriveFileItem({
  file,
  view,
  previewScope,
  onDelete,
  sortHandle,
  className,
}: DriveFileItemProps) {
  if (view === 'grid') {
    return (
      <DriveFileCard
        file={file}
        previewScope={previewScope}
        onDelete={onDelete}
        sortHandle={sortHandle}
        className={className}
      />
    )
  }
  return (
    <DriveFileListRow
      file={file}
      view={view}
      previewScope={previewScope}
      onDelete={onDelete}
      sortHandle={sortHandle}
      className={className}
    />
  )
}
