import type { CSSProperties } from 'react'

import { IdeaDumpFolderCard } from '@/components/idea-dump/idea-dump-folder-card'
import { IdeaDumpFolderDropTarget } from '@/components/idea-dump/idea-dump-folder-drop-target'
import { WorkspaceHubFolderListRow } from '@/components/workspace/workspace-hub-folder-list-row'
import { formatNoteDate } from '@/lib/idea-dump-constants'
import { prefetchIdeaDumpFolderRoute } from '@/lib/idea-dump-route-prefetch'
import { useIdeaDumpPalette } from '@/lib/idea-dump-theme'
import type { IdeaFolder } from '@/lib/idea-dump-storage'
import type { WorkspaceHubViewMode } from '@/lib/workspace-hub-view'

type IdeaDumpFolderItemProps = {
  folder: IdeaFolder
  noteCount?: number
  to: string
  view: WorkspaceHubViewMode
  onEdit: () => void
  onDelete: () => void
  onMoveNote: (noteId: string, folderId: string | null) => void | Promise<void>
  className?: string
  style?: CSSProperties
}

export function IdeaDumpFolderItem({
  folder,
  noteCount,
  to,
  view,
  onEdit,
  onDelete,
  onMoveNote,
  className,
  style,
}: IdeaDumpFolderItemProps) {
  const palette = useIdeaDumpPalette(folder.color)
  const meta =
    noteCount != null && noteCount > 0
      ? `${noteCount} note${noteCount > 1 ? 's' : ''}`
      : formatNoteDate(folder.updatedAt)

  const inner =
    view === 'grid' ? (
      <IdeaDumpFolderCard
        folder={folder}
        noteCount={noteCount}
        to={to}
        onEdit={onEdit}
        onDelete={onDelete}
        className={className}
        style={style}
      />
    ) : (
      <WorkspaceHubFolderListRow
        name={folder.name}
        meta={meta}
        to={to}
        linkState={{ folder }}
        palette={palette}
        view={view}
        onEdit={onEdit}
        onDelete={onDelete}
        onPrefetch={prefetchIdeaDumpFolderRoute}
        className={className}
      />
    )

  return (
    <IdeaDumpFolderDropTarget folderId={folder.id} onMoveNote={onMoveNote}>
      {inner}
    </IdeaDumpFolderDropTarget>
  )
}
