import { CalendarClock, Loader2, X } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { useEffect, useId, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  defaultScheduleDatetimeLocal,
  toDatetimeLocalValue,
} from '@/pages/cod-confirmations/lib/cod-labels'
import type { ShopifyOrder } from '@/lib/shopify-api'
import { cn } from '@/lib/utils'

export type CodScheduleCallbackDialogProps = {
  order: ShopifyOrder | null
  initialScheduledCallAt?: string | null
  saving: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (draftAt: string) => Promise<string | null>
}

export function CodScheduleCallbackDialog({
  order,
  initialScheduledCallAt,
  saving,
  onOpenChange,
  onSubmit,
}: CodScheduleCallbackDialogProps) {
  const scheduleCallbackFormId = useId()
  const [scheduleDraftAt, setScheduleDraftAt] = useState('')
  const [scheduleError, setScheduleError] = useState<string | null>(null)

  useEffect(() => {
    if (!order) return
    setScheduleError(null)
    if (initialScheduledCallAt) {
      setScheduleDraftAt(toDatetimeLocalValue(new Date(initialScheduledCallAt)))
    } else {
      setScheduleDraftAt(defaultScheduleDatetimeLocal())
    }
  }, [order, initialScheduledCallAt])

  async function handleSubmit() {
    const raw = scheduleDraftAt.trim()
    if (!raw) {
      setScheduleError('Choisissez une date et une heure de rappel.')
      return
    }
    const parsed = new Date(raw)
    if (Number.isNaN(parsed.getTime())) {
      setScheduleError('Date ou heure invalide.')
      return
    }
    setScheduleError(null)
    const err = await onSubmit(raw)
    if (err) setScheduleError(err)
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
                className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-violet-600/12 text-violet-700 shadow-inner dark:bg-violet-500/15 dark:text-violet-300"
                aria-hidden
              >
                <CalendarClock className="size-5" />
              </div>
              <div className="min-w-0 space-y-1.5 pt-0.5">
                <DialogPrimitive.Title className="text-lg font-semibold leading-snug tracking-tight text-foreground">
                  Rappel planifié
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

          <div className="space-y-4 px-6 pb-2 pt-5">
            <div className="space-y-1.5">
              <label htmlFor={`${scheduleCallbackFormId}-dt`} className="text-sm font-medium text-foreground">
                Date et heure du rappel
              </label>
              <Input
                id={`${scheduleCallbackFormId}-dt`}
                type="datetime-local"
                value={scheduleDraftAt}
                onChange={(e) => setScheduleDraftAt(e.target.value)}
                className="h-11 bg-card font-mono text-sm tabular-nums"
              />
              <p className="text-xs text-muted-foreground">
                Fuseau horaire : celui de votre navigateur. Vous pourrez modifier le créneau en rouvrant « Rappel
                planifié… » depuis le menu Appel.
              </p>
            </div>
            {scheduleError ? (
              <div
                className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                role="alert"
              >
                {scheduleError}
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
              className="bg-violet-700 text-white hover:bg-violet-800 dark:bg-violet-700 dark:hover:bg-violet-600"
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
                  <CalendarClock className="size-4" aria-hidden />
                  Enregistrer le rappel
                </>
              )}
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
