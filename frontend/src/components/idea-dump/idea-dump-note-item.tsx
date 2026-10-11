import { IdeaDumpNoteCard } from '@/components/idea-dump/idea-dump-note-card'
import { IdeaDumpNoteListRow } from '@/components/idea-dump/idea-dump-note-list-row'
import type { IdeaNote } from '@/lib/idea-dump-storage'
import type { WorkspaceHubViewMode } from '@/lib/workspace-hub-view'

type IdeaDumpNoteItemProps = {
  note: IdeaNote
  folderName?: string
  view: WorkspaceHubViewMode
  onOpen: () => void
  onPin: () => void
  onDelete: () => void
  className?: string
}

export function IdeaDumpNoteItem({
  note,
  folderName,
  view,
  onOpen,
  onPin,
  onDelete,
  className,
}: IdeaDumpNoteItemProps) {
  if (view === 'grid') {
    return (
      <IdeaDumpNoteCard
        note={note}
        folderName={folderName}
        onOpen={onOpen}
        onPin={onPin}
        onDelete={onDelete}
      />
    )
  }
  return (
    <IdeaDumpNoteListRow
      note={note}
      folderName={folderName}
      view={view}
      onOpen={onOpen}
      onPin={onPin}
      onDelete={onDelete}
      className={className}
    />
  )
}
