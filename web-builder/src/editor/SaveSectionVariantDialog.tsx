import { useState } from 'react'
import { BookmarkPlus, Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { sectionToVariantPayload } from '@/lib/section-from-variant'
import { createSectionVariant } from '@/lib/section-variants-api'
import { SECTION_REGISTRY } from '@/registry'
import type { Section } from '@/types'
import { isSectionVariantType } from '@/types/section-variant'

type SaveSectionVariantDialogProps = {
  section: Section | null
}

export function SaveSectionVariantButton({ section }: SaveSectionVariantDialogProps) {
  const [open, setOpen] = useState(false)
  const [label, setLabel] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!section || !isSectionVariantType(section.type)) return null

  const entry = SECTION_REGISTRY[section.type as keyof typeof SECTION_REGISTRY]
  const defaultLabel = `Ma variante — ${entry?.label ?? section.type}`

  const handleOpen = () => {
    setLabel(defaultLabel)
    setError(null)
    setOpen(true)
  }

  const handleSave = async () => {
    if (!section) return
    const name = label.trim() || defaultLabel
    setSaving(true)
    setError(null)
    try {
      const payload = sectionToVariantPayload(section)
      await createSectionVariant({
        ...payload,
        label: name,
        thumbnail: '',
      })
      setOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Enregistrement impossible.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" className="w-full" onClick={handleOpen}>
        <BookmarkPlus className="size-4" />
        Enregistrer comme variante
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Enregistrer comme variante</DialogTitle>
            <DialogDescription>
              Réutilisez ce design lors de l’ajout d’une section {entry?.label}. Les sections déjà
              insérées ne seront pas modifiées.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="variant-label" className="text-xs text-muted-foreground">
              Nom de la variante
            </Label>
            <Input
              id="variant-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={defaultLabel}
            />
            {error ? <p className="text-xs text-destructive">{error}</p> : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button type="button" onClick={() => void handleSave()} disabled={saving}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : null}
              Enregistrer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
