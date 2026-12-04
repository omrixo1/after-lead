import { useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { Skeleton } from '@afterlead/ui'
import { matchLineOffer, type ComputedOffer } from '@afterlead/shared'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { MessageKey } from '@/lib/i18n'
import { useOfferAvailability } from '@/lib/use-offer-availability'
import { useVariantOffers } from '@/lib/use-variant-offers'
import { cn } from '@/lib/utils'

import { OFFER_CHIP_CLASS, OfferChipLabel, offerChoices, unitsLabel, type OfferLine } from './LineOfferControl'

type T = (key: MessageKey, params?: Record<string, string | number>) => string

/**
 * The offer chip of a cart line as a menu: the product's offers, the current one checked. Picking another one replaces
 * the line's offer (the caller applies it optimistically). Offers and stock load when the menu opens (cached).
 */
export function LineOfferPicker({
  token,
  variantId,
  line,
  unitsInOrder,
  currency,
  formatMoney,
  t,
  onPick,
}: {
  token: string | null
  variantId: string
  line: OfferLine
  /** Units of this variant in the whole order (they count against the free stock). */
  unitsInOrder: number
  currency: string
  formatMoney: (n: number, currency: string) => string
  t: T
  onPick: (offer: ComputedOffer) => void
}) {
  const [open, setOpen] = useState(false)
  const offers = useVariantOffers(open ? token : null, [variantId])
  const stock = useOfferAvailability(token, [variantId], open)
  const view = offers.offersOf(variantId)
  const choices = offerChoices(view, line.unitPrice)
  const match = matchLineOffer(line, choices)
  const shopLocked = match.kind === 'SHOP'
  const avail = stock.availabilityOf(variantId)
  const free = avail?.tracked && avail.available != null ? Math.max(0, avail.available - (unitsInOrder - line.quantity)) : null
  const ready = Boolean(view) && !stock.isLoading

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid="offer-current"
          aria-label={t('offers.pickTitle')}
          aria-haspopup="menu"
          aria-expanded={open}
          className={cn(OFFER_CHIP_CLASS, 'cursor-pointer gap-1 transition-colors hover:bg-neutral-200/80 dark:hover:bg-white/15')}
        >
          <OfferChipLabel line={line} t={t} />
          <ChevronDown className="size-3 opacity-60" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 gap-0 p-1.5" data-testid="line-offer-menu">
        {!ready ? (
          <div className="space-y-1.5 p-1" aria-busy>
            <Skeleton className="h-8 w-full rounded-md" />
            <Skeleton className="h-8 w-full rounded-md" />
          </div>
        ) : shopLocked ? (
          <p className="px-2 py-2 text-body-sm text-neutral-500">{t('offers.shopLocked')}</p>
        ) : (
          <ul role="menu" aria-label={t('offers.pickTitle')}>
            {choices.map((offer) => {
              const current = match.offer ? match.offer.units === offer.units : offer.units === line.quantity
              const disabled = !current && free != null && free < offer.units
              return (
                <li key={offer.units} role="none">
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={current}
                    disabled={disabled}
                    title={disabled ? t('confirmationQueue.add.noStock', { count: free ?? 0 }) : undefined}
                    data-testid="line-offer-option"
                    onClick={() => {
                      setOpen(false)
                      if (!current) onPick(offer)
                    }}
                    className={cn(
                      'flex h-8 w-full items-center gap-2 rounded-md px-2 text-start text-body-md tabular-nums transition-colors',
                      disabled
                        ? 'cursor-not-allowed text-neutral-400 line-through'
                        : 'hover:bg-neutral-100 dark:hover:bg-white/10',
                      current && 'font-medium',
                    )}
                  >
                    {current ? (
                      <Check data-testid="line-offer-check" className="size-3.5 shrink-0" aria-hidden />
                    ) : (
                      <span className="size-3.5 shrink-0" aria-hidden />
                    )}
                    <span className="min-w-0 flex-1 truncate">{unitsLabel(t, offer.units)}</span>
                    {offer.discountPct > 0 ? (
                      <span className="text-body-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {t('offers.discountBadge', { pct: Number(offer.discountPct.toFixed(1)) })}
                      </span>
                    ) : null}
                    <span className="shrink-0 text-neutral-600 dark:text-neutral-300">{formatMoney(offer.price, currency)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}
