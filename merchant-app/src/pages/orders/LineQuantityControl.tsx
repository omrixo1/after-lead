import { Minus, Plus } from 'lucide-react'

import type { MessageKey } from '@/lib/i18n'
import { useVariantOffers } from '@/lib/use-variant-offers'
import { cn } from '@/lib/utils'
import type { ComputedOffer } from '@afterlead/shared'

import { LineOfferChip, type OfferLine } from './LineOfferControl'
import { LineOfferPicker } from './LineOfferPicker'

type T = (key: MessageKey, params?: Record<string, string | number>) => string

const STEP_BTN =
  'flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-fill-hover disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent'

/**
 * The one quantity control of a confirmation line. A product with quantity offers (2 / 3 units…) gets the offer picker
 * only (« 2 unités · −20 % ⌄ », the quantity is inside it); any other product gets the − n + stepper only. Lines that
 * cannot change (bundle, no catalog link, still saving) show the offer read-only.
 */
export function LineQuantityControl({
  token,
  variantId,
  isBundle,
  pending,
  line,
  unitsInOrder,
  currency,
  formatMoney,
  t,
  onPickOffer,
  onChangeQuantity,
  canEditQuantity,
}: {
  token: string | null
  variantId: string | null | undefined
  isBundle?: boolean
  pending?: boolean
  line: OfferLine
  unitsInOrder: number
  currency: string
  formatMoney: (n: number, currency: string) => string
  t: T
  onPickOffer: (offer: ComputedOffer) => void
  /** Absent = no free quantity edit (the stepper is shown read-only). */
  onChangeQuantity?: (quantity: number) => void
  canEditQuantity: boolean
}) {
  const editable = Boolean(variantId) && !isBundle && !pending
  const offers = useVariantOffers(editable ? token : null, variantId ? [variantId] : [])
  if (!editable || !variantId) return <LineOfferChip line={line} t={t} />
  if (offers.isLoading) return <LineOfferChip line={line} t={t} />

  const hasOffers = Boolean(offers.offersOf(variantId)?.offers.some((o) => o.units > 1))
  if (hasOffers) {
    return (
      <LineOfferPicker
        token={token}
        variantId={variantId}
        line={line}
        unitsInOrder={unitsInOrder}
        currency={currency}
        formatMoney={formatMoney}
        t={t}
        onPick={onPickOffer}
      />
    )
  }

  const locked = !canEditQuantity || !onChangeQuantity
  return (
    <span
      data-testid="line-qty-stepper"
      title={locked ? t('confirmationQueue.line.qtyLocked') : undefined}
      className={cn(
        'inline-flex h-7 items-center rounded-full border border-surface-border text-body-sm text-muted-foreground shadow-[inset_0_0_0_1px_var(--border)]',
      )}
    >
      <button
        type="button"
        aria-label={t('confirmationQueue.line.qtyLess')}
        disabled={locked || line.quantity <= 1}
        onClick={() => onChangeQuantity?.(Math.max(1, line.quantity - 1))}
        className={STEP_BTN}
      >
        <Minus className="size-3.5" aria-hidden />
      </button>
      <span data-testid="offer-current" className="min-w-5 text-center font-medium tabular-nums text-foreground">
        {line.quantity}
      </span>
      <button
        type="button"
        aria-label={t('confirmationQueue.line.qtyMore')}
        disabled={locked}
        onClick={() => onChangeQuantity?.(line.quantity + 1)}
        className={STEP_BTN}
      >
        <Plus className="size-3.5" aria-hidden />
      </button>
    </span>
  )
}
