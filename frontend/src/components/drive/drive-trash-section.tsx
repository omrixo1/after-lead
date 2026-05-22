import { useMemo, useState } from 'react'
import { Folder, Loader2, Trash2 } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'

import { DriveTrashSkeleton } from '@/components/drive/drive-trash-skeleton'
import { DriveFileTypeIcon } from '@/components/drive/drive-file-type-icon'
import { WorkspaceHubTrashItem } from '@/components/workspace/workspace-hub-trash-item'
import { Button } from '@/components/ui/button'
import { DRIVE_TRASH_RETENTION_DAYS, truncateDriveFileName } from '@/lib/drive-constants'
import type { DriveTrash, DriveTrashFile, DriveTrashFolder } from '@/lib/drive-storage'
import {
  workspaceHubTrashListClass,
  type WorkspaceHubViewMode,
} from '@/lib/workspace-hub-view'
import { cn } from '@/lib/utils'

type DriveTrashSectionProps = {
  trash: DriveTrash
  loading?: boolean
  busyId: string | null
  view?: WorkspaceHubViewMode
  onRestoreFolder: (id: string) => void
  onRestoreFile: (id: string) => void
  onPurgeFolder: (id: string) => void
  onPurgeFile: (id: string) => void
  /** Page dédiée : toujours visible, état vide explicite. */
  variant?: 'page' | 'embedded'
  /** Masque le titre (en-tête géré par la page parente). */
  showHeader?: boolean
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
              « {label} » sera effacé du stockage sans possibilité de restauration.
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

export function DriveTrashSection({
  trash,
  loading,
  busyId,
  onRestoreFolder,
  onRestoreFile,
  onPurgeFolder,
  onPurgeFile,
  variant = 'embedded',
  showHeader = true,
  view = 'list',
}: DriveTrashSectionProps) {
  const isPage = variant === 'page'
  const listClass = workspaceHubTrashListClass(view)
  const [expanded, setExpanded] = useState(true)
  const [purgeTarget, setPurgeTarget] = useState<
    | { kind: 'folder'; item: DriveTrashFolder }
    | { kind: 'file'; item: DriveTrashFile }
    | null
  >(null)

  const total = trash.folders.length + trash.files.length
  const retention = trash.retentionDays || DRIVE_TRASH_RETENTION_DAYS

  const standaloneFiles = useMemo(
    () => trash.files.filter((f) => !f.folderId || !trash.folders.some((d) => d.id === f.folderId)),
    [trash.files, trash.folders],
  )

  if (!isPage && !loading && total === 0) return null

  const purgeBusy = purgeTarget !== null && busyId === purgeTarget.item.id
  const showList = isPage ? total > 0 : expanded && total > 0

  return (
    <section
      aria-label={showHeader ? undefined : 'Éléments de la corbeille'}
      aria-labelledby={showHeader ? 'drive-trash-heading' : undefined}
      className={cn(
        'idea-dump-section-enter min-w-0',
        !isPage && 'border-t border-[#E8EAED] pt-10 dark:border-border',
      )}
    >
      {showHeader ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              id="drive-trash-heading"
              className={cn(
                'font-semibold tracking-tight text-[#121212] dark:text-foreground',
                isPage ? 'text-lg' : 'text-sm',
              )}
            >
              Corbeille
              {total > 0 ? (
                <span className="ml-2 font-normal text-[#868C98] dark:text-muted-foreground">
                  ({total})
                </span>
              ) : null}
            </h2>
            <p className="mt-1 text-xs text-[#868C98] dark:text-muted-foreground sm:text-sm">
              Les éléments sont conservés {retention} jours avant suppression automatique.
            </p>
          </div>
          {!isPage && total > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 text-xs"
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? 'Réduire' : 'Afficher'}
            </Button>
          ) : null}
        </div>
      ) : null}

      {loading ? (
        <DriveTrashSkeleton view={view} className={showHeader ? undefined : 'mt-6'} />
      ) : null}

      {!loading && isPage && total === 0 ? (
        <div
          className={cn(
            'mt-8 flex flex-col items-center justify-center rounded-2xl border border-dashed',
            'border-[#D8DCE3] bg-white/60 px-6 py-14 text-center dark:border-border dark:bg-card/40',
          )}
        >
          <div className="flex size-14 items-center justify-center rounded-full bg-[#F5F6F8] dark:bg-muted">
            <Trash2 className="size-7 text-[#9CA3AF] dark:text-muted-foreground" strokeWidth={1.5} aria-hidden />
          </div>
          <p className="mt-4 text-sm font-medium text-[#525866] dark:text-foreground">
            La corbeille est vide
          </p>
          <p className="mt-1.5 max-w-sm text-xs text-[#868C98] dark:text-muted-foreground">
            Les fichiers, dossiers Drive et notes supprimés s’afficheront ici.
          </p>
        </div>
      ) : null}

      {showList ? (
        <ul className={cn(listClass, isPage ? 'mt-6' : 'mt-4')}>
          {trash.folders.map((folder) => (
            <li key={`folder-${folder.id}`} className="min-w-0 list-none">
              <WorkspaceHubTrashItem
                title={folder.name}
                subtitle={
                  folder.fileCount > 0
                    ? `Dossier · ${folder.fileCount} fichier${folder.fileCount > 1 ? 's' : ''}`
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
          {standaloneFiles.map((file) => (
            <li key={`file-${file.id}`} className="min-w-0 list-none">
              <WorkspaceHubTrashItem
                title={truncateDriveFileName(file.name)}
                subtitle="Fichier"
                daysRemaining={file.daysRemaining}
                sizeBytes={file.sizeBytes}
                icon={<DriveFileTypeIcon mime={file.mime} name={file.name} className="size-5" />}
                busy={busyId === file.id}
                view={view}
                onRestore={() => onRestoreFile(file.id)}
                onPurge={() => setPurgeTarget({ kind: 'file', item: file })}
              />
            </li>
          ))}
        </ul>
      ) : null}

      <PurgeConfirmDialog
        label={purgeTarget?.item.name ?? ''}
        open={purgeTarget !== null}
        busy={purgeBusy}
        onOpenChange={(open) => {
          if (!open && !purgeBusy) setPurgeTarget(null)
        }}
        onConfirm={() => {
          if (!purgeTarget) return
          if (purgeTarget.kind === 'folder') onPurgeFolder(purgeTarget.item.id)
          else onPurgeFile(purgeTarget.item.id)
          setPurgeTarget(null)
        }}
      />
    </section>
  )
}
