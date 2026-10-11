import { useMemo, useState } from 'react'
import { FileText, Folder, Loader2 } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'

import { DriveTrashSkeleton } from '@/components/drive/drive-trash-skeleton'
import { WorkspaceHubTrashItem } from '@/components/workspace/workspace-hub-trash-item'
import { Button } from '@/components/ui/button'
import { IDEA_DUMP_TRASH_RETENTION_DAYS, noteTitle } from '@/lib/idea-dump-constants'
import type {
  IdeaDumpTrash,
  IdeaDumpTrashFolder,
  IdeaDumpTrashNote,
} from '@/lib/idea-dump-storage'
import {
  workspaceHubTrashListClass,
  type WorkspaceHubViewMode,
} from '@/lib/workspace-hub-view'
import { cn } from '@/lib/utils'

type IdeaDumpTrashSectionProps = {
  trash: IdeaDumpTrash
  loading?: boolean
  busyId: string | null
  view?: WorkspaceHubViewMode
  onRestoreFolder: (id: string) => void
  onRestoreNote: (id: string) => void
  onPurgeFolder: (id: string) => void
  onPurgeNote: (id: string) => void
  className?: string
}


function PurgeConfirmDialog({
  label,
  open,
  busy,
  onOpenChange,
  onConfirm,
}: {
  label: string
  open: boolean
  busy: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[60] bg-black/40 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-[60] w-[min(400px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2',
            'rounded-2xl border border-[#E8EAED]/80 bg-white p-0 shadow-2xl outline-none dark:border-border dark:bg-card',
          )}
        >
          <div className="px-5 py-4">
            <DialogPrimitive.Title className="text-base font-semibold text-[#121212] dark:text-foreground">
              Supprimer définitivement ?
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="mt-2 text-sm text-[#6B7280] dark:text-muted-foreground">
              « {label} » sera effacé sans possibilité de restauration.
            </DialogPrimitive.Description>
          </div>
          <div className="flex justify-end gap-2 border-t border-[#F0F1F3] px-5 py-4 dark:border-border">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="button" variant="destructive" disabled={busy} onClick={onConfirm}>
              {busy ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Suppression…
                </>
              ) : (
                'Supprimer définitivement'
              )}
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

export function IdeaDumpTrashSection({
  trash,
  loading,
  busyId,
  onRestoreFolder,
  onRestoreNote,
  onPurgeFolder,
  onPurgeNote,
  className,
  view = 'list',
}: IdeaDumpTrashSectionProps) {
  const listClass = workspaceHubTrashListClass(view)
  const [purgeTarget, setPurgeTarget] = useState<
    | { kind: 'folder'; item: IdeaDumpTrashFolder }
    | { kind: 'note'; item: IdeaDumpTrashNote }
    | null
  >(null)

  const standaloneNotes = useMemo(
    () =>
      trash.notes.filter(
        (n) => !n.folderId || !trash.folders.some((f) => f.id === n.folderId),
      ),
    [trash.notes, trash.folders],
  )

  const total = trash.folders.length + standaloneNotes.length
  const retention = trash.retentionDays || IDEA_DUMP_TRASH_RETENTION_DAYS

  const purgeBusy = purgeTarget !== null && busyId === purgeTarget.item.id

  if (!loading && total === 0) return null

  return (
    <section
      aria-labelledby="idea-trash-heading"
      className={cn('min-w-0', className)}
    >
      <h2
        id="idea-trash-heading"
        className="text-sm font-semibold tracking-tight text-[#121212] dark:text-foreground"
      >
        Notes & Docs
        {total > 0 ? (
          <span className="ml-2 font-normal text-[#868C98] dark:text-muted-foreground">
            ({total})
          </span>
        ) : null}
      </h2>
      <p className="mt-1 text-xs text-[#868C98] dark:text-muted-foreground sm:text-sm">
        Dossiers et notes supprimés — conservés {retention} jours.
      </p>

      {loading ? <DriveTrashSkeleton view={view} className="mt-4" /> : null}

      {!loading && total > 0 ? (
        <ul className={cn('mt-4', listClass)}>
          {trash.folders.map((folder) => (
            <li key={`folder-${folder.id}`} className="min-w-0 list-none">
              <WorkspaceHubTrashItem
                title={folder.name}
                subtitle={
                  folder.noteCount > 0
                    ? `Dossier · ${folder.noteCount} note${folder.noteCount > 1 ? 's' : ''}`
                    : 'Dossier vide'
                }
                daysRemaining={folder.daysRemaining}
                icon={<Folder className="size-5 text-[#6B7280]" aria-hidden />}
                busy={busyId === folder.id}
                view={view}
                onRestore={() => onRestoreFolder(folder.id)}
                onPurge={() => setPurgeTarget({ kind: 'folder', item: folder })}
              />
            </li>
          ))}
          {standaloneNotes.map((note) => (
            <li key={`note-${note.id}`} className="min-w-0 list-none">
              <WorkspaceHubTrashItem
                title={noteTitle(note.body)}
                subtitle="Note"
                daysRemaining={note.daysRemaining}
                icon={<FileText className="size-5 text-[#6B7280]" aria-hidden />}
                busy={busyId === note.id}
                view={view}
                onRestore={() => onRestoreNote(note.id)}
                onPurge={() => setPurgeTarget({ kind: 'note', item: note })}
              />
            </li>
          ))}
        </ul>
      ) : null}

      <PurgeConfirmDialog
        label={
          purgeTarget?.kind === 'folder'
            ? purgeTarget.item.name
            : purgeTarget
              ? noteTitle(purgeTarget.item.body)
              : ''
        }
        open={purgeTarget !== null}
        busy={purgeBusy}
        onOpenChange={(open) => {
          if (!open && !purgeBusy) setPurgeTarget(null)
        }}
        onConfirm={() => {
          if (!purgeTarget) return
          if (purgeTarget.kind === 'folder') onPurgeFolder(purgeTarget.item.id)
          else onPurgeNote(purgeTarget.item.id)
          setPurgeTarget(null)
        }}
      />
    </section>
  )
}
