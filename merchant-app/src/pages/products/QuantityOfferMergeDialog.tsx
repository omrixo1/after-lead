import { useEffect, useState } from 'react'
import { toast } from '@afterlead/ui'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import { applyQuantityOffers } from '@/lib/inventory-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export type OrphanOffer = {
  variantId: string
  title: string
  baseVariantId: string
  baseTitle: string
  qty: number
  dedicatedPack: boolean
  /** Sellable units still sitting on the offer itself. */
  units: number
}

/**
 * An offer saved without merging keeps its old own stock: not sellable, not counted.
 * This moves those units into the base product (ledger entries on both sides) without touching the offer config.
 */
export function QuantityOfferMergeDialog({
  open,
  onClose,
  token,
  productId,
  offers,
  onApplied,
}: {
  open: boolean
  onClose: () => void
  token: string
  productId: string
  offers: OrphanOffer[]
  onApplied: () => void | Promise<void>
}) {
  const { t } = useI18n()
  const [multiply, setMultiply] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setMultiply(true)
    setError(null)
  }, [open])

  async function confirm() {
    setBusy(true)
    setError(null)
    try {
      const res = await applyQuantityOffers(token, productId, {
        offers: offers.map((o) => ({
          variantId: o.variantId,
          baseVariantId: o.baseVariantId,
          qty: o.qty,
          dedicatedPack: o.dedicatedPack,
        })),
        mergeStock: true,
        multiplyByQuantity: multiply,
      })
      const added = res.merged.reduce((sum, m) => sum + m.baseUnitsAdded, 0)
      toast.success(t('qoffers.mergedToast', { count: added }))
      await onApplied()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('qoffers.loadError'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent className="max-w-lg bg-surface-2">
        <div className="min-h-0 overflow-y-auto p-4">
          <DialogTitle className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100">
            {t('qoffers.orphan.dialogTitle')}
          </DialogTitle>
          <DialogDescription className="mt-1 text-[12px] leading-relaxed text-neutral-500">
            {t('qoffers.merge.help')}
          </DialogDescription>
          <div className="mt-3 flex flex-wrap gap-2">
            {([true, false] as const).map((m) => (
              <button
                key={String(m)}
                type="button"
                disabled={busy}
                onClick={() => setMultiply(m)}
                className={cn(
                  'rounded-lg border px-2.5 py-1.5 text-[12px]',
                  multiply === m
                    ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900'
                    : 'border-neutral-200 text-neutral-700 dark:border-white/10 dark:text-neutral-300',
                )}
              >
                {m ? t('qoffers.merge.multiply') : t('qoffers.merge.asIs')}
              </button>
            ))}
          </div>
          <ul className="mt-3 space-y-0.5 text-[12px] text-neutral-700 dark:text-neutral-300">
            {offers.map((o) => (
              <li key={o.variantId}>
                {t('qoffers.merge.line', {
                  title: o.title,
                  units: o.units,
                  added: multiply ? o.units * o.qty : o.units,
                  base: o.baseTitle,
                })}
              </li>
            ))}
          </ul>
          {error ? <p className="mt-2 text-[12px] text-red-600">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            {t('qoffers.cancel')}
          </Button>
          <Button type="button" onClick={() => void confirm()} loading={busy}>
            {t('qoffers.orphan.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
