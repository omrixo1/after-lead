import { useEffect, useMemo, useState } from 'react'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'

import { DriveFileItem } from '@/components/drive/drive-file-item'
import { DriveFileUploadSkeleton } from '@/components/drive/drive-file-card'
import {
  mergeDriveFolderFileOrder,
  persistDriveFolderFileOrder,
  sortDriveFilesByOrder,
} from '@/lib/drive-folder-file-order'
import { ideaDumpStaggerStyle } from '@/lib/idea-dump-motion'
import type { DrivePendingUpload } from '@/lib/drive-pending-upload'
import type { DriveFile } from '@/lib/drive-storage'
import type { WorkspaceHubViewMode } from '@/lib/workspace-hub-view'
import { cn } from '@/lib/utils'

type DriveFileSortableListProps = {
  files: DriveFile[]
  /** Uploads en cours pour ce dossier (affichés en tête de liste). */
  pendingUploads?: DrivePendingUpload[]
  /** Dossier courant (`null` = fichiers à la racine). */
  folderId: string | null
  listClassName: string
  view: WorkspaceHubViewMode
  previewScope?: DriveFile[]
  onDelete: (file: DriveFile) => void
  staggerOffset?: number
}

type SortableFileRowProps = {
  file: DriveFile
  view: WorkspaceHubViewMode
  previewScope?: DriveFile[]
  onDelete: () => void
  className?: string
  style?: React.CSSProperties
}

function SortableFileRow({
  file,
  view,
  previewScope,
  onDelete,
  className,
  style,
}: SortableFileRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: file.id })

  const sortStyle = {
    transform: CSS.Transform.toString(transform),
    transition: isDragging ? undefined : transition,
    ...style,
  }

  return (
    <li
      ref={setNodeRef}
      style={sortStyle}
      className={cn(
        'relative min-w-0 idea-dump-stagger-item',
        isDragging && 'z-30 opacity-90',
        className,
      )}
    >
      <DriveFileItem
        file={file}
        view={view}
        previewScope={previewScope}
        onDelete={onDelete}
        sortHandle={
          view === 'grid' ? undefined : (
            <button
              type="button"
              ref={setActivatorNodeRef}
              className={cn(
                'absolute left-2 top-1/2 z-[5] flex size-7 -translate-y-1/2 cursor-grab items-center justify-center rounded-md',
                'border border-[#DADCE0]/80 bg-white/95 text-[#5f6368] shadow-sm',
                'active:cursor-grabbing dark:border-border dark:bg-card/95',
              )}
              data-drive-sort-handle=""
              aria-label={`Réorganiser ${file.name}`}
              onClick={(e) => e.stopPropagation()}
              {...attributes}
              {...listeners}
            >
              <GripVertical className="size-3.5" aria-hidden />
            </button>
          )
        }
      />
    </li>
  )
}

export function DriveFileSortableList({
  files,
  pendingUploads = [],
  folderId,
  listClassName,
  view,
  previewScope,
  onDelete,
  staggerOffset = 0,
}: DriveFileSortableListProps) {
  const [order, setOrder] = useState(() => mergeDriveFolderFileOrder(folderId, files))

  useEffect(() => {
    setOrder(mergeDriveFolderFileOrder(folderId, files))
  }, [folderId, files])

  const orderedFiles = useMemo(
    () => sortDriveFilesByOrder(files, order),
    [files, order],
  )

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return

    const oldIndex = orderedFiles.findIndex((f) => f.id === active.id)
    const newIndex = orderedFiles.findIndex((f) => f.id === over.id)
    if (oldIndex < 0 || newIndex < 0) return

    const nextFiles = arrayMove(orderedFiles, oldIndex, newIndex)
    const nextOrder = nextFiles.map((f) => f.id)
    setOrder(nextOrder)
    persistDriveFolderFileOrder(folderId, nextOrder)
  }

  if (orderedFiles.length === 0 && pendingUploads.length === 0) return null

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={order} strategy={rectSortingStrategy}>
        <ul className={listClassName}>
          {pendingUploads.map((pending, pendingIndex) => (
            <li
              key={pending.id}
              className="relative min-w-0 idea-dump-stagger-item"
              style={ideaDumpStaggerStyle(pendingIndex, staggerOffset)}
            >
              <DriveFileUploadSkeleton pending={pending} view={view} />
            </li>
          ))}
          {orderedFiles.map((file, fileIndex) => (
            <SortableFileRow
              key={file.id}
              file={file}
              view={view}
              previewScope={previewScope}
              onDelete={() => onDelete(file)}
              style={ideaDumpStaggerStyle(fileIndex, staggerOffset + pendingUploads.length)}
            />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  )
}
