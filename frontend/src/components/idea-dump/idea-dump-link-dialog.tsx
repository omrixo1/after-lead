import { Dialog as DialogPrimitive } from 'radix-ui'
import { Link2, X } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import type { IdeaDumpLinkDialogValues } from '@/lib/idea-dump-link-utils'
import { normalizeLinkUrl } from '@/lib/idea-dump-link-utils'
import { cn } from '@/lib/utils'

type IdeaDumpLinkDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  initial: IdeaDumpLinkDialogValues | null
  onApply: (values: { url: string; text: string; title: string }) => void
  onRemove: () => void
}

const FIELD_LABEL = 'mb-1.5 block text-xs font-medium text-[#6B7280] dark:text-muted-foreground'

export function IdeaDumpLinkDialog({
  open,
  onOpenChange,
  initial,
  onApply,
  onRemove,
}: IdeaDumpLinkDialogProps) {
  const [url, setUrl] = useState('')
  const [text, setText] = useState('')
  const [title, setTitle] = useState('')
  const [isEditing, setIsEditing] = useState(false)

  useEffect(() => {
    if (!open || !initial) return
    setUrl(initial.url)
    setText(initial.text)
    setTitle(initial.title)
    setIsEditing(initial.isEditing)
  }, [open, initial])

  const hrefValid = Boolean(normalizeLinkUrl(url))
  const dialogTitle = isEditing ? 'Modifier le lien' : 'Insérer un lien'

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!hrefValid) return
    onApply({ url, text, title })
    onOpenChange(false)
  }

  function handleRemove() {
    onRemove()
    onOpenChange(false)
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-50 w-[min(400px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2',
            'rounded-2xl border border-[#E8EAED]/80 bg-white p-0 shadow-2xl outline-none dark:border-border dark:bg-card',
          )}
        >
          <form onSubmit={handleSubmit} className="flex flex-col">
            <div className="flex items-center justify-between border-b border-[#F0F1F3] px-4 py-3 dark:border-border">
              <DialogPrimitive.Title className="flex items-center gap-2 text-sm font-semibold text-[#121212] dark:text-foreground">
                <Link2 className="size-4 opacity-70" />
                {dialogTitle}
              </DialogPrimitive.Title>
              <DialogPrimitive.Close asChild>
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Fermer">
                  <X className="size-4" />
                </Button>
              </DialogPrimitive.Close>
            </div>

            <DialogPrimitive.Description className="sr-only">
              Définir l&apos;adresse et le texte du lien hypertexte.
            </DialogPrimitive.Description>

            <div className="space-y-4 px-4 py-4">
              <div>
                <label htmlFor="idea-link-url" className={FIELD_LABEL}>
                  Adresse
                </label>
                <Input
                  id="idea-link-url"
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://exemple.com"
                  autoFocus
                  className="h-9"
                />
              </div>
              <div>
                <label htmlFor="idea-link-text" className={FIELD_LABEL}>
                  Texte à afficher
                </label>
                <Input
                  id="idea-link-text"
                  type="text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Libellé du lien"
                  className="h-9"
                />
              </div>
              <div>
                <label htmlFor="idea-link-title" className={FIELD_LABEL}>
                  Info-bulle (facultatif)
                </label>
                <Input
                  id="idea-link-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Texte au survol"
                  className="h-9"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-[#F0F1F3] px-4 py-3 dark:border-border">
              {isEditing ? (
                <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={handleRemove}>
                  Supprimer le lien
                </Button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
                  Annuler
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={!hrefValid}
                  className={cn(academyPrimarySolidButtonClass)}
                >
                  {isEditing ? 'Appliquer' : 'Insérer'}
                </Button>
              </div>
            </div>
          </form>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
