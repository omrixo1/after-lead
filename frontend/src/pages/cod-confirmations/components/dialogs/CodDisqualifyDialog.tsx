import { AlertTriangle, Loader2, X } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { useEffect, useId, useState } from 'react'

import { Button } from '@/components/ui/button'
import type { ShopifyOrder } from '@/lib/shopify-api'
import { cn } from '@/lib/utils'

export type CodDisqualifyReasonOption = { slug: string; label: string }

export type CodDisqualifyDialogProps = {
  order: ShopifyOrder | null
  options: CodDisqualifyReasonOption[]
  saving: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (reasonSlug: string) => Promise<string | null>
}

export function CodDisqualifyDialog({
  order,
  options,
  saving,
  onOpenChange,
  onSubmit,
}: CodDisqualifyDialogProps) {
  const disqualifyFormId = useId()
  const [disqualifyReasonSlug, setDisqualifyReasonSlug] = useState('')
  const [disqualifyModalError, setDisqualifyModalError] = useState<string | null>(null)

  useEffect(() => {
    if (!order) return
    const first = options[0]?.slug ?? ''
    setDisqualifyReasonSlug(first)
    setDisqualifyModalError(null)
  }, [order, options])

  async function handleSubmit() {
    if (!disqualifyReasonSlug) {
      setDisqualifyModalError('Choisissez un motif d’annulation.')
      return
    }
    setDisqualifyModalError(null)
    const err = await onSubmit(disqualifyReasonSlug)
    if (err) setDisqualifyModalError(err)
  }

  return (
    <DialogPrimitive.Root open={order !== null} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          className={cn(
            'fixed inset-0 z-50 bg-black/50',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0',
          )}
        />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className={cn(
            'fixed left-1/2 top-1/2 z-50 grid max-h-[min(90vh,calc(100dvh-2rem))] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-0 overflow-y-auto rounded-2xl border border-border bg-card p-0 shadow-xl outline-none ring-1 ring-black/[0.04] dark:ring-white/10',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:duration-150',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-150',
          )}
        >
          <div className="flex items-start justify-between gap-3 border-b border-border bg-muted/25 px-6 pb-4 pt-5 dark:bg-muted/15">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <div
                className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-rose-600/12 text-rose-700 shadow-inner dark:bg-rose-500/15 dark:text-rose-300"
                aria-hidden
              >
                <AlertTriangle className="size-5" />
              </div>
              <div className="min-w-0 space-y-1.5 pt-0.5">
                <DialogPrimitive.Title className="text-lg font-semibold leading-snug tracking-tight text-foreground">
                  Motif d’annulation
                </DialogPrimitive.Title>
                {order ? (
                  <p className="text-xs text-muted-foreground">
                    Commande{' '}
                    <span className="rounded-md bg-background/90 px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground ring-1 ring-black/[0.06] dark:bg-background dark:ring-white/10">
                      {order.name}
                    </span>
                  </p>
                ) : null}
              </div>
            </div>
            <DialogPrimitive.Close asChild>
              <Button type="button" variant="ghost" size="icon-sm" className="-mr-1 shrink-0" aria-label="Fermer">
                <X className="size-4" aria-hidden />
              </Button>
            </DialogPrimitive.Close>
          </div>

          <div className="space-y-3 px-6 pb-2 pt-5">
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-medium text-foreground">Choisissez un motif</legend>
              <div className="grid gap-2">
                {options.map((opt) => (
                  <label
                    key={opt.slug}
                    className={cn(
                      'flex cursor-pointer items-start gap-2.5 rounded-lg border border-border/80 px-2.5 py-2.5 text-sm transition-colors',
                      disqualifyReasonSlug === opt.slug
                        ? 'border-rose-300/90 bg-rose-50/90 dark:border-rose-900/45 dark:bg-rose-950/35'
                        : 'hover:bg-muted/40',
                    )}
                  >
                    <input
                      type="radio"
                      name={disqualifyFormId}
                      className="mt-0.5 size-4 shrink-0 border-input accent-rose-700"
                      checked={disqualifyReasonSlug === opt.slug}
                      onChange={() => setDisqualifyReasonSlug(opt.slug)}
                    />
                    <span className="min-w-0 leading-snug">{opt.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            {disqualifyModalError ? (
              <div
                className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                role="alert"
              >
                {disqualifyModalError}
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-border bg-muted/15 px-6 py-4 dark:bg-muted/10">
            <DialogPrimitive.Close asChild>
              <Button type="button" variant="outline" disabled={saving}>
                Annuler
              </Button>
            </DialogPrimitive.Close>
            <Button
              type="button"
              className="bg-rose-700 text-white hover:bg-rose-800 dark:bg-rose-700 dark:hover:bg-rose-600"
              disabled={saving || !order}
              onClick={() => void handleSubmit()}
            >
              {saving ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Enregistrement…
                </>
              ) : (
                <>
                  <AlertTriangle className="size-4" aria-hidden />
                  Enregistrer
                </>
              )}
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
