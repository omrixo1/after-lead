import { ArrowLeft, Loader2, Palette, PenLine, Sparkles } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { invalidateBoutiqueSelectorCaches } from '@/lib/cod-sources-queries'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SimpleModal } from '@/dashboard/components/SimpleModal'
import {
  createWebsite,
  listWebsitePresets,
  type WebsitePresetSummary,
} from '@/dashboard/data/websitesSource'
import { openBuilderWebsite } from '@/dashboard/lib/builder-bridge'
import { academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

type CreateMode = 'preset' | 'builder' | null

type CreateWebsiteModalProps = {
  open: boolean
  onClose: () => void
  onCreated: () => void | Promise<void>
}

function isValidSubdomain(value: string) {
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(value)
}

function PresetCard({
  preset,
  selected,
  onSelect,
}: {
  preset: WebsitePresetSummary
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        'flex w-full flex-col overflow-hidden rounded-xl border text-left transition-colors',
        selected
          ? 'border-[var(--brand-orange)] ring-1 ring-[var(--brand-orange)]'
          : 'border-border hover:border-[var(--brand-orange)]/40',
      )}
    >
      <img
        src={preset.previewImage}
        alt=""
        className="aspect-[16/9] w-full object-cover bg-muted"
      />
      <div className="space-y-1 p-3">
        <span className="text-sm font-semibold">{preset.name}</span>
        <p className="text-xs text-muted-foreground">{preset.description}</p>
      </div>
    </button>
  )
}

export function CreateWebsiteModal({ open, onClose, onCreated }: CreateWebsiteModalProps) {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const [step, setStep] = useState<'choose' | 'details'>('choose')
  const [mode, setMode] = useState<CreateMode>(null)
  const [presets, setPresets] = useState<WebsitePresetSummary[]>([])
  const [presetsLoading, setPresetsLoading] = useState(false)
  const [presetId, setPresetId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [subdomain, setSubdomain] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setPresetsLoading(true)
    void listWebsitePresets()
      .then((rows) => {
        if (!cancelled) {
          setPresets(rows)
          setPresetId(rows[0]?.id ?? null)
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Impossible de charger les presets.')
        }
      })
      .finally(() => {
        if (!cancelled) setPresetsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open])

  const reset = () => {
    setStep('choose')
    setMode(null)
    setPresetId(presets[0]?.id ?? null)
    setName('')
    setSubdomain('')
    setError(null)
    setSaving(false)
  }

  const handleClose = () => {
    reset()
    onClose()
  }

  const chooseMode = (next: CreateMode) => {
    setMode(next)
    setError(null)
    setStep('details')
  }

  const openBuilderForWebsite = async (websiteId: string) => {
    await openBuilderWebsite(websiteId)
  }

  const handleCreate = async () => {
    if (!name.trim()) {
      setError('Le nom est requis.')
      return
    }
    const sub = subdomain.trim().toLowerCase()
    if (!isValidSubdomain(sub)) {
      setError('Sous-domaine invalide (lettres minuscules, chiffres, tirets).')
      return
    }
    if (mode === 'preset' && !presetId) {
      setError('Choisissez un modèle.')
      return
    }

    setSaving(true)
    setError(null)
    try {
      const website = await createWebsite({
        name: name.trim(),
        subdomain: sub,
        presetId: mode === 'preset' ? presetId ?? undefined : undefined,
      })

      invalidateBoutiqueSelectorCaches(queryClient, user?.tenantId)
      await onCreated()
      handleClose()

      await openBuilderForWebsite(website.id)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur lors de la création.')
    } finally {
      setSaving(false)
    }
  }

  if (!open) return null

  return (
    <SimpleModal
      open={open}
      title={
        step === 'choose'
          ? 'Nouveau site'
          : mode === 'preset'
            ? 'Modèle et identité'
            : 'Identité du site'
      }
      onClose={handleClose}
      className={step === 'details' && mode === 'preset' ? 'max-w-2xl' : 'max-w-md'}
    >
      {step === 'choose' ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Comment souhaitez-vous démarrer la vitrine ?
          </p>
          <button
            type="button"
            onClick={() => chooseMode('preset')}
            className="flex w-full items-start gap-3 rounded-xl border border-border p-4 text-left transition-colors hover:border-[var(--brand-orange)]/50 hover:bg-muted/30"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[var(--brand-orange)]/10 text-[var(--brand-orange)]">
              <Sparkles className="size-5" aria-hidden />
            </span>
            <span className="space-y-1">
              <span className="block text-sm font-semibold">Thèmes prêts</span>
              <span className="block text-xs text-muted-foreground">
                Modèles complets (thème + pages) copiés dans votre site — modifiables ensuite.
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => chooseMode('builder')}
            className="flex w-full items-start gap-3 rounded-xl border border-border p-4 text-left transition-colors hover:border-[var(--brand-orange)]/50 hover:bg-muted/30"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
              <PenLine className="size-5" aria-hidden />
            </span>
            <span className="space-y-1">
              <span className="block text-sm font-semibold">Personnaliser dans le builder</span>
              <span className="block text-xs text-muted-foreground">
                Pages vides par défaut — vous composez tout dans l&apos;éditeur.
              </span>
            </span>
          </button>
          <div className="flex justify-end pt-1">
            <Button type="button" variant="outline" onClick={handleClose}>
              Annuler
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-2 gap-1 text-muted-foreground"
            onClick={() => {
              setStep('choose')
              setError(null)
            }}
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Retour
          </Button>

          {mode === 'preset' ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm font-medium">
                <Palette className="size-4 text-[var(--brand-orange)]" aria-hidden />
                Choisir un modèle
              </div>
              {presetsLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="size-6 animate-spin text-muted-foreground" />
                </div>
              ) : presets.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucun modèle disponible.</p>
              ) : (
                <div className="grid max-h-[min(50vh,360px)] gap-3 overflow-y-auto sm:grid-cols-2">
                  {presets.map((preset) => (
                    <PresetCard
                      key={preset.id}
                      preset={preset}
                      selected={presetId === preset.id}
                      onSelect={() => setPresetId(preset.id)}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="rounded-lg border border-dashed bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              Structure minimale (4 pages système vides). Le builder s&apos;ouvrira après la
              création pour personnaliser thème et contenu.
            </p>
          )}

          <label className="block space-y-1.5 text-sm">
            <span className="font-medium">Nom</span>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ma boutique"
              autoFocus
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium">Sous-domaine</span>
            <Input
              value={subdomain}
              onChange={(e) => setSubdomain(e.target.value.toLowerCase())}
              placeholder="ma-boutique"
            />
            <span className="text-xs text-muted-foreground">
              {subdomain.trim() ? `${subdomain.trim()}.afterlead.tn` : 'ex. ma-boutique.afterlead.tn'}
            </span>
          </label>

          {error ? <p className="text-sm text-destructive">{error}</p> : null}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={handleClose}>
              Annuler
            </Button>
            <Button
              type="button"
              disabled={saving || (mode === 'preset' && presetsLoading)}
              className={academyPrimarySolidButtonClass}
              onClick={() => void handleCreate()}
            >
              {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              Créer et ouvrir le builder
            </Button>
          </div>
        </div>
      )}
    </SimpleModal>
  )
}
