import { useEffect, useMemo, useState } from 'react'
import { LayoutTemplate, Loader2, Sparkles, Trash2 } from 'lucide-react'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { listBuiltinSectionVariants } from '@/lib/builtin-section-variants'
import { createBlankVariant } from '@/lib/section-from-variant'
import { deleteSectionVariant, fetchSectionVariants } from '@/lib/section-variants-api'
import { SECTION_REGISTRY, type SectionType } from '@/registry'
import type { SectionVariant } from '@/types/section-variant'
import { isSectionVariantType } from '@/types/section-variant'

type SectionVariantGalleryProps = {
  open: boolean
  sectionType: SectionType | null
  onOpenChange: (open: boolean) => void
  onPick: (variant: SectionVariant) => void
}

function VariantCard({
  variant,
  icon: Icon,
  onClick,
  onDelete,
}: {
  variant: SectionVariant
  icon: React.ComponentType<{ className?: string }>
  onClick: () => void
  onDelete?: () => void
}) {
  const [imgFailed, setImgFailed] = useState(false)

  return (
    <div className="group relative">
      {onDelete ? (
        <button
          type="button"
          aria-label="Supprimer la variante"
          onClick={(e) => {
            e.stopPropagation()
            onDelete()
          }}
          className="absolute right-1.5 top-1.5 z-10 rounded-md bg-background/90 p-1 text-muted-foreground opacity-0 shadow-sm transition-opacity hover:text-destructive group-hover:opacity-100"
        >
          <Trash2 className="size-3.5" />
        </button>
      ) : null}
      <button
        type="button"
        onClick={onClick}
        className="flex w-full flex-col overflow-hidden rounded-lg border bg-card text-left transition-colors hover:border-primary hover:ring-1 hover:ring-primary/30"
      >
      <div className="relative aspect-[4/3] overflow-hidden bg-muted/50">
        {variant.thumbnail && !imgFailed ? (
          <img
            src={variant.thumbnail}
            alt=""
            className="size-full object-cover"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-primary/15 to-muted p-3">
            <Icon className="size-8 text-primary/70" />
          </div>
        )}
      </div>
      <div className="border-t px-2.5 py-2">
        <p className="text-xs font-medium leading-snug group-hover:text-primary">
          {variant.label}
        </p>
      </div>
      </button>
    </div>
  )
}

export function SectionVariantGallery({
  open,
  sectionType,
  onOpenChange,
  onPick,
}: SectionVariantGalleryProps) {
  const [tenantVariants, setTenantVariants] = useState<SectionVariant[]>([])
  const [loadingTenant, setLoadingTenant] = useState(false)

  const entry = sectionType ? SECTION_REGISTRY[sectionType] : null
  const Icon = entry?.icon ?? Sparkles

  const builtinVariants = useMemo(() => {
    if (!sectionType || !isSectionVariantType(sectionType)) return []
    return listBuiltinSectionVariants(sectionType)
  }, [sectionType])

  const blankVariant = useMemo(() => {
    if (!sectionType || !isSectionVariantType(sectionType)) return null
    return createBlankVariant(sectionType)
  }, [sectionType])

  useEffect(() => {
    if (!open || !sectionType || !isSectionVariantType(sectionType)) {
      setTenantVariants([])
      return
    }
    let cancelled = false
    setLoadingTenant(true)
    void fetchSectionVariants(sectionType)
      .then((all) => {
        if (!cancelled) {
          setTenantVariants(all.filter((v) => v.scope === 'tenant'))
        }
      })
      .catch(() => {
        if (!cancelled) setTenantVariants([])
      })
      .finally(() => {
        if (!cancelled) setLoadingTenant(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, sectionType])

  if (!sectionType || !entry) return null

  const handlePick = (variant: SectionVariant) => {
    onPick(variant)
    onOpenChange(false)
  }

  const handleDeleteTenant = async (variant: SectionVariant) => {
    if (variant.scope !== 'tenant') return
    if (!window.confirm(`Supprimer la variante « ${variant.label} » ?`)) return
    try {
      await deleteSectionVariant(variant.id)
      setTenantVariants((prev) => prev.filter((v) => v.id !== variant.id))
    } catch {
      // ignore — galerie reste utilisable
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-lg overflow-hidden sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Icon className="size-5 text-primary" />
            Choisir un modèle — {entry.label}
          </DialogTitle>
          <DialogDescription>
            Sélectionnez une variante prête à l’emploi. Vous pourrez tout modifier après insertion.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] space-y-5 overflow-y-auto pr-1">
          {blankVariant ? (
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">Démarrer</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <VariantCard
                  variant={blankVariant}
                  icon={LayoutTemplate}
                  onClick={() => handlePick(blankVariant)}
                />
              </div>
            </div>
          ) : null}

          {builtinVariants.length > 0 ? (
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">Modèles intégrés</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {builtinVariants.map((variant) => (
                  <VariantCard
                    key={variant.id}
                    variant={variant}
                    icon={Icon}
                    onClick={() => handlePick(variant)}
                  />
                ))}
              </div>
            </div>
          ) : null}

          <div>
            <p className="mb-2 flex items-center gap-2 text-xs font-medium text-muted-foreground">
              Mes variantes
              {loadingTenant ? <Loader2 className="size-3 animate-spin" /> : null}
            </p>
            {tenantVariants.length === 0 && !loadingTenant ? (
              <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
                Aucune variante enregistrée — configurez une section puis « Enregistrer comme variante ».
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {tenantVariants.map((variant) => (
                  <VariantCard
                    key={variant.id}
                    variant={variant}
                    icon={Icon}
                    onClick={() => handlePick(variant)}
                    onDelete={() => void handleDeleteTenant(variant)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
