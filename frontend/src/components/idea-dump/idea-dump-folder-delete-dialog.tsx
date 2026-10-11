import { Loader2 } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'

import { Button } from '@/components/ui/button'
import { IDEA_DUMP_TRASH_RETENTION_DAYS } from '@/lib/idea-dump-constants'
import type { IdeaFolder } from '@/lib/idea-dump-storage'
import { cn } from '@/lib/utils'

type IdeaDumpFolderDeleteDialogProps = {
  folder: IdeaFolder | null
  noteCount: number
  open: boolean
  busy?: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}

export function IdeaDumpFolderDeleteDialog({
  folder,
  noteCount,
  open,
  busy = false,
  onOpenChange,
  onConfirm,
}: IdeaDumpFolderDeleteDialogProps) {
  const hasNotes = noteCount > 0

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          className={cn(
            'fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0',
          )}
        />
        <DialogPrimitive.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-50 w-[min(400px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2',
            'rounded-2xl border border-[#E8EAED]/80 bg-white p-0 shadow-2xl outline-none dark:border-border dark:bg-card',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95',
          )}
        >
          <div className="px-5 py-4">
            <DialogPrimitive.Title className="text-base font-semibold text-[#121212] dark:text-foreground">
              Supprimer le dossier « {folder?.name ?? ''} » ?
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="mt-2 space-y-2 text-sm text-[#6B7280] dark:text-muted-foreground">
              {hasNotes ? (
                <p>
                  Ce dossier et ses{' '}
                  <span className="font-medium text-foreground">
                    {noteCount} note{noteCount > 1 ? 's' : ''}
                  </span>{' '}
                  seront placés dans la corbeille pendant{' '}
                  <span className="font-medium text-foreground">
                    {IDEA_DUMP_TRASH_RETENTION_DAYS} jours
                  </span>
                  . Vous pourrez tout restaurer avant cette date.
                </p>
              ) : (
                <p>
                  Ce dossier vide sera placé dans la corbeille pendant{' '}
                  {IDEA_DUMP_TRASH_RETENTION_DAYS} jours.
                </p>
              )}
              <p className="text-xs">
                Passé ce délai, le contenu sera supprimé définitivement.
              </p>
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
                'Mettre à la corbeille'
              )}
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
