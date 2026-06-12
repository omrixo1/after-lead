import { X } from 'lucide-react'
import { useEffect, useState } from 'react'

import { IdeaDumpColorPicker } from '@/components/idea-dump/idea-dump-color-picker'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import type { DriveFolder, DriveFolderColor } from '@/lib/drive-storage'
import { cn } from '@/lib/utils'

type DriveFolderDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  editing: DriveFolder | null
  /** Dossier parent lors de la création d’un sous-dossier. */
  parentFolderName?: string
  onSave: (name: string, color: DriveFolderColor) => void
}

export function DriveFolderDialog({
  open,
  onOpenChange,
  editing,
  parentFolderName,
  onSave,
}: DriveFolderDialogProps) {
  const [name, setName] = useState('')
  const [color, setColor] = useState<DriveFolderColor>('blue')

  useEffect(() => {
    if (!open) return
    setName(editing?.name ?? '')
    setColor(editing?.color ?? 'blue')
  }, [open, editing])

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    onSave(name.trim(), color)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        animated={false}
        overlayClassName="idea-dump-dialog-overlay fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]"
        className={cn(
          'idea-dump-dialog-content max-h-none w-[min(400px,calc(100vw-2rem))] max-w-none shadow-2xl',
          'border border-[#E8EAED]/80 bg-white dark:border-border dark:bg-card',
        )}
      >
          <form onSubmit={handleSubmit} className="flex flex-col">
            <div className="flex items-center justify-between border-b border-[#F0F1F3] px-5 py-4 dark:border-border">
              <DialogTitle className="text-base font-semibold">
                {editing ? 'Modifier le dossier' : 'Nouveau dossier'}
              </DialogTitle>
              <DialogClose asChild>
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Fermer">
                  <X className="size-4" />
                </Button>
              </DialogClose>
            </div>
            <div className="space-y-4 px-5 py-4">
              {!editing && parentFolderName ? (
                <p className="text-xs text-[#868C98] dark:text-muted-foreground">
                  Dans le dossier « {parentFolderName} »
                </p>
              ) : null}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#6B7280]">Nom du dossier</label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Factures" autoFocus />
              </div>
              <div>
                <label className="mb-2 block text-xs font-medium text-[#6B7280]">Couleur</label>
                <IdeaDumpColorPicker value={color} onChange={setColor} />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-[#F0F1F3] px-5 py-4 dark:border-border">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                Annuler
              </Button>
              <Button type="submit" disabled={!name.trim()} className={cn(academyPrimarySolidButtonClass)}>
                {editing ? 'Enregistrer' : 'Créer'}
              </Button>
            </div>
          </form>
      </DialogContent>
    </Dialog>
  )
}
