import { computeOffer, type ComputedOffer } from '@afterlead/shared'

import type { MessageKey } from '@/lib/i18n'
import type { VariantOffers } from '@/lib/offers-api'
import { cn } from '@/lib/utils'

type T = (key: MessageKey, params?: Record<string, string | number>) => string

export type OfferLine = { quantity: number; unitPrice: number; discountPct?: number }

export function unitsLabel(t: T, units: number) {
  return t(units > 1 ? 'offers.units' : 'offers.unit', { count: units })
}

/**
 * Every offer a product can be added with (1 / 2 / 3 units and their prices). A product without offers
 * (bundle, legacy pack) is added as one unit at its price.
 */
export function offerChoices(offers: VariantOffers | null | undefined, unitPrice: number): ComputedOffer[] {
  const base = offers && offers.unitPrice > 0 ? offers.unitPrice : unitPrice
  return offers?.offers.length
    ? offers.offers.map((spec) => computeOffer(base, spec))
    : [computeOffer(unitPrice, { units: 1, price: null, discountPct: null })]
}

/** « 2 unités −20 % »: the offer of a cart line, read-only (quantity changes only by adding / deleting lines). */
export function LineOfferChip({ line, t, className }: { line: OfferLine; t: T; className?: string }) {
  const pct = Number(((line.discountPct ?? 0)).toFixed(1))
  return (
    <span
      data-testid="offer-current"
      aria-label={t('offers.current')}
      className={cn(
        'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[12px] font-semibold tabular-nums',
        pct > 0
          ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
          : 'bg-neutral-100 text-neutral-700 dark:bg-white/10 dark:text-neutral-200',
        className,
      )}
    >
      {unitsLabel(t, line.quantity)}
      {pct > 0 ? <span className="font-medium opacity-80">{t('offers.discountBadge', { pct })}</span> : null}
    </span>
  )
}
