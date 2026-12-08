import { useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { Skeleton } from '@afterlead/ui'
import { lineNetPrice, matchLineOffer, type ComputedOffer } from '@afterlead/shared'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { MessageKey } from '@/lib/i18n'
import { useOfferAvailability } from '@/lib/use-offer-availability'
import { useVariantOffers } from '@/lib/use-variant-offers'
import { cn } from '@/lib/utils'

import { OFFER_CHIP_CLASS, OfferChipLabel, offerChoices, unitsLabel, type OfferLine } from './LineOfferControl'

type T = (key: MessageKey, params?: Record<string, string | number>) => string

/**
 * The pack chip of a cart line as a menu: the product's packs, the current one checked. Picking another one replaces
 * the line's pack (the caller applies it optimistically). Offers and stock load when the menu opens (cached).
 * `importedFrom` set (string, or null = no channel): the line matches no pack — grey « 2 unités (Shopify) » chip, no
 * pack checked; picking one replaces it for good.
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
  importedFrom,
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
  importedFrom?: string | null
}) {
  const [open, setOpen] = useState(false)
  const offers = useVariantOffers(open ? token : null, [variantId])
  const stock = useOfferAvailability(token, [variantId], open)
  const view = offers.offersOf(variantId)
  const choices = offerChoices(view, line.unitPrice)
  const match = matchLineOffer(line, choices)
  const imported = importedFrom !== undefined
  const avail = stock.availabilityOf(variantId)
  const free = avail?.tracked && avail.available != null ? Math.max(0, avail.available - (unitsInOrder - line.quantity)) : null
  const ready = Boolean(view) && !stock.isLoading

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid={imported ? 'offer-imported' : 'offer-current'}
          aria-label={t('offers.pickTitle')}
          title={imported ? t('offers.importedHint') : undefined}
          aria-haspopup="menu"
          aria-expanded={open}
          className={cn(
            OFFER_CHIP_CLASS,
            'cursor-pointer gap-1 transition-colors hover:bg-fill-hover',
            imported && 'font-medium text-content-secondary',
          )}
        >
          {imported ? (
            t('offers.imported', {
              units: unitsLabel(t, line.quantity),
              channel: importedFrom ?? t('offers.importedOff'),
              total: formatMoney(lineNetPrice(line), currency),
            })
          ) : (
            <OfferChipLabel line={line} t={t} />
          )}
          <ChevronDown className="size-3 opacity-60" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 gap-0 p-1.5" data-testid="line-offer-menu">
        {!ready ? (
          <div className="space-y-1.5 p-1" aria-busy>
            <Skeleton className="h-8 w-full rounded-md" />
            <Skeleton className="h-8 w-full rounded-md" />
          </div>
        ) : (
          <ul role="menu" aria-label={t('offers.pickTitle')}>
            {choices.map((offer) => {
              const current = match.offer?.units === offer.units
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
                        ? 'cursor-not-allowed text-content-secondary line-through'
                        : 'hover:bg-fill-hover',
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
                      <span className="text-body-xs font-semibold text-success-strong">
                        {t('offers.discountBadge', { pct: Number(offer.discountPct.toFixed(1)) })}
                      </span>
                    ) : null}
                    <span className="shrink-0 text-content-secondary">{formatMoney(offer.price, currency)}</span>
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
