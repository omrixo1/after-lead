import { computeOffer, type OfferChoice } from '@afterlead/shared'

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
export function offerChoices(offers: VariantOffers | null | undefined, unitPrice: number): OfferChoice[] {
  const base = offers && offers.unitPrice > 0 ? offers.unitPrice : unitPrice
  return offers?.offers.length
    ? offers.offers.map((spec) => ({ ...computeOffer(base, spec), source: spec.source }))
    : [{ ...computeOffer(unitPrice, { units: 1, price: null, discountPct: null }), source: 'base' }]
}

/** One look for the offer of every line: a grey chip, the discount in green inside it. */
export const OFFER_CHIP_CLASS =
  'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-fill px-1.5 py-0.5 text-body-sm font-semibold tabular-nums text-content'

/** « 2 unités −20 % » (the −20 % in green), the content of every offer chip. */
export function OfferChipLabel({ line, t }: { line: OfferLine; t: T }) {
  const pct = Number((line.discountPct ?? 0).toFixed(1))
  return (
    <>
      {unitsLabel(t, line.quantity)}
      {pct > 0 ? (
        <>
          <span className="text-content-secondary" aria-hidden>
            ·
          </span>
          <span className="font-medium text-success-strong">{t('offers.discountBadge', { pct })}</span>
        </>
      ) : null}
    </>
  )
}

/** The offer of a cart line, read-only (locked lines: shop offer, bundle, no catalog link). */
export function LineOfferChip({ line, t, className }: { line: OfferLine; t: T; className?: string }) {
  return (
    <span data-testid="offer-current" aria-label={t('offers.current')} className={cn(OFFER_CHIP_CLASS, className)}>
      <OfferChipLabel line={line} t={t} />
    </span>
  )
}
