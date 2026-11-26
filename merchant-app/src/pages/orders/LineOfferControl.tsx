import { Lock, Minus, Pencil, Plus } from 'lucide-react'
import { Skeleton } from '@afterlead/ui'
import { computeOffer, lineNetPrice, matchLineOffer, type ComputedOffer } from '@afterlead/shared'

import type { MessageKey } from '@/lib/i18n'
import type { VariantOffers } from '@/lib/offers-api'
import { cn } from '@/lib/utils'

type T = (key: MessageKey, params?: Record<string, string | number>) => string

export type OfferLine = { quantity: number; unitPrice: number; discountPct?: number }

export function unitsLabel(t: T, units: number) {
  return t(units > 1 ? 'offers.units' : 'offers.unit', { count: units })
}

/**
 * Confirmation card › line: its offer (« 2 unités · 39.920 TND »). More units are added as new offer lines
 * (see `OfferAddButtons`), never by changing this one. A discount that matches no offer is the shop's own offer: locked.
 */
export function LineOfferSelector({
  line,
  offers,
  currency,
  t,
  formatMoney,
}: {
  line: OfferLine
  offers: VariantOffers | undefined
  currency: string
  t: T
  formatMoney: (n: number, currency: string) => string
}) {
  const net = lineNetPrice(line)
  const computed = (offers?.offers ?? []).map((spec) => computeOffer(line.unitPrice, spec))
  const match = matchLineOffer(line, computed)
  const current = `${unitsLabel(t, line.quantity)} · ${formatMoney(net, currency)}`
  if (!computed.length && !(line.discountPct && line.discountPct > 0)) return null
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5" data-testid="line-offers">
      <span
        data-testid="offer-current"
        aria-label={t('offers.current')}
        title={match.kind === 'SHOP' ? t('offers.shopLocked') : undefined}
        className={cn(
          'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-semibold tabular-nums',
          match.kind === 'SHOP'
            ? 'bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
            : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200',
        )}
      >
        {match.kind === 'SHOP' ? <Lock className="size-3" aria-hidden /> : null}
        {match.kind === 'SHOP' ? `${t('offers.shop')} · ${current}` : current}
        {match.kind === 'OFFER' && match.offer && match.offer.discountPct > 0 ? (
          <span className="font-medium opacity-80">
            {t('offers.discountBadge', { pct: Number(match.offer.discountPct.toFixed(1)) })}
          </span>
        ) : null}
      </span>
    </div>
  )
}

/** Offers of a product as « + 2 unités · 39.920 » buttons; each click adds one more offer line (3 + 2 = 5 units). */
export function OfferAddButtons({
  offers,
  unitPrice,
  currency,
  disabled,
  t,
  formatMoney,
  onAdd,
  className,
}: {
  offers: VariantOffers | null | undefined
  unitPrice: number
  currency: string
  disabled?: boolean
  t: T
  formatMoney: (n: number, currency: string) => string
  onAdd: (units: number) => void
  className?: string
}) {
  const base = offers && offers.unitPrice > 0 ? offers.unitPrice : unitPrice
  const options: ComputedOffer[] = offers?.offers.length
    ? offers.offers.map((spec) => computeOffer(base, spec))
    : [computeOffer(unitPrice, { units: 1, price: null, discountPct: null })]
  return (
    <div className={cn('flex flex-wrap items-center gap-1.5', className)} data-testid="offer-add-list" aria-label={t('offers.addTitle')}>
      {options.map((o) => (
        <button
          key={o.units}
          type="button"
          disabled={disabled}
          data-testid="offer-add"
          onClick={() => onAdd(o.units)}
          className="inline-flex items-center gap-1 rounded-md border border-dashed border-neutral-300 px-2 py-1 text-[12px] font-medium tabular-nums text-neutral-700 transition-colors hover:border-neutral-400 hover:bg-neutral-50 disabled:opacity-40 dark:border-white/15 dark:text-neutral-200 dark:hover:bg-white/5"
        >
          <Plus className="size-3" aria-hidden />
          {t('offers.add', { units: unitsLabel(t, o.units), price: formatMoney(o.price, currency) })}
          {o.discountPct > 0 ? (
            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              {t('offers.discountBadge', { pct: Number(o.discountPct.toFixed(1)) })}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  )
}

/**
 * Right-hand quantity control. Agents never type a quantity: they get the plain count. « Modifier la quantité
 * librement » (owner / admin by default) keeps the −/+; on an offer line it stays hidden behind « Modifier la quantité »
 * (exceptional fixes only).
 */
export function LineQuantityControls({
  quantity,
  canEditQuantity,
  offerLine = false,
  unlocked = false,
  onUnlock,
  disabled,
  t,
  onDelta,
  numClassName,
}: {
  quantity: number
  canEditQuantity: boolean
  /** The line is one of the product's offers: no −/+ until unlocked. */
  offerLine?: boolean
  unlocked?: boolean
  onUnlock?: () => void
  disabled?: boolean
  t: T
  onDelta: (delta: number) => void
  numClassName?: string
}) {
  const staticQty = (
    <span data-testid="qty-static" className={cn('w-8 text-center text-[15px] font-semibold tabular-nums', numClassName)}>
      ×{quantity}
    </span>
  )
  if (!canEditQuantity) return staticQty
  if (offerLine && !unlocked) {
    return (
      <>
        {staticQty}
        <button
          type="button"
          data-testid="qty-unlock"
          aria-label={t('offers.editQty')}
          title={t('offers.editQty')}
          disabled={disabled}
          onClick={onUnlock}
          className="inline-flex size-8 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-50 hover:text-neutral-700 disabled:opacity-40 dark:hover:bg-white/5 dark:hover:text-neutral-200"
        >
          <Pencil className="size-3.5" />
        </button>
      </>
    )
  }
  return (
    <>
      <button
        type="button"
        aria-label={t('confirmationQueue.qty.decrease')}
        disabled={disabled || quantity <= 1}
        onClick={() => onDelta(-1)}
        className="inline-flex size-8 items-center justify-center rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-50 disabled:opacity-40 dark:border-white/10 dark:text-neutral-300 dark:hover:bg-white/5"
      >
        <Minus className="size-4" />
      </button>
      <span className={cn('w-7 text-center text-[15px] font-semibold tabular-nums', numClassName)}>{quantity}</span>
      <button
        type="button"
        aria-label={t('confirmationQueue.qty.increase')}
        disabled={disabled}
        onClick={() => onDelta(1)}
        className="inline-flex size-8 items-center justify-center rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-50 disabled:opacity-40 dark:border-white/10 dark:text-neutral-300 dark:hover:bg-white/5"
      >
        <Plus className="size-4" />
      </button>
    </>
  )
}

/**
 * « Ajouter un produit » step 2: the product's offers (1 / 2 / 3 units and their prices). No quantity input.
 * A product without offers (bundle, legacy pack) is added as one unit at its price.
 */
export function OfferPickList({
  offers,
  loading,
  unitPrice,
  currency,
  disabled,
  t,
  formatMoney,
  onPick,
}: {
  offers: VariantOffers | null
  loading: boolean
  unitPrice: number
  currency: string
  disabled?: boolean
  t: T
  formatMoney: (n: number, currency: string) => string
  onPick: (units: number) => void
}) {
  if (loading) {
    return (
      <div className="flex flex-wrap gap-1.5" aria-busy data-testid="offer-pick-loading">
        <Skeleton className="h-7 w-28 rounded-md" />
        <Skeleton className="h-7 w-28 rounded-md" />
        <Skeleton className="h-7 w-28 rounded-md" />
      </div>
    )
  }
  return (
    <OfferAddButtons
      offers={offers}
      unitPrice={unitPrice}
      currency={currency}
      disabled={disabled}
      t={t}
      formatMoney={formatMoney}
      onAdd={onPick}
    />
  )
}
