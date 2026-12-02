import { useEffect, useState } from 'react'
import { Combine } from 'lucide-react'
import { toast } from '@afterlead/ui'

import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldHelp,
  ModalFooter,
  ModalHeader,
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
    <Modal open={open} onOpenChange={(next) => !next && !busy && onClose()}>
      <ModalContent size="md">
        <ModalHeader
          icon={<Combine className="size-4" strokeWidth={2} />}
          title={t('qoffers.orphan.dialogTitle')}
          onClose={onClose}
        />
        <ModalBody>
          <p className="text-[13px] leading-relaxed text-neutral-500">{t('qoffers.merge.help')}</p>
          <div className="flex flex-wrap gap-2">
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
          <ul className="space-y-0.5 text-[12px] text-neutral-700 dark:text-neutral-300">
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
          {error ? <ModalFieldHelp error>{error}</ModalFieldHelp> : null}
        </ModalBody>
        <ModalFooter
          cancelLabel={t('qoffers.cancel')}
          onCancel={onClose}
          confirmLabel={t('qoffers.orphan.confirm')}
          confirmLoading={busy}
          onConfirm={() => void confirm()}
        />
      </ModalContent>
    </Modal>
  )
}
