import { matchLineOffer, type ComputedOffer } from '@afterlead/shared'

import type { MessageKey } from '@/lib/i18n'
import { useVariantOffers } from '@/lib/use-variant-offers'

import { LineOfferChip, offerChoices, type OfferLine } from './LineOfferControl'
import { LineOfferPicker } from './LineOfferPicker'

type T = (key: MessageKey, params?: Record<string, string | number>) => string

/**
 * The quantity of a cart line, packs only: nobody types or steps a quantity. A product with packs gets the pack picker
 * (« 1 unité · 49,950 », « 2 unités · 89,900 −10 % »…); a line imported at a quantity / price that matches no pack keeps
 * it as a grey « 2 unités (Shopify) » chip that can switch to a real pack; a product sold by the unit only shows its
 * chip read-only, with « Définir les packs » for owners / admins. Bundles, unlinked and saving lines are read-only.
 */
export function LinePackControl({
  token,
  variantId,
  productId,
  isBundle,
  pending,
  line,
  unitsInOrder,
  currency,
  formatMoney,
  t,
  onPick,
  importedFrom,
  canDefinePacks,
}: {
  token: string | null
  variantId: string | null | undefined
  productId?: string | null
  isBundle?: boolean
  pending?: boolean
  line: OfferLine
  unitsInOrder: number
  currency: string
  formatMoney: (n: number, currency: string) => string
  t: T
  onPick: (offer: ComputedOffer) => void
  /** Channel the order came from (« Shopify »), shown on a line that matches no pack; null = « hors pack ». */
  importedFrom?: string | null
  /** Owner / admin: « Définir les packs » on a product sold by the unit only. */
  canDefinePacks?: boolean
}) {
  const editable = Boolean(variantId) && !isBundle && !pending
  const offers = useVariantOffers(editable ? token : null, variantId ? [variantId] : [])
  const view = editable ? offers.offersOf(variantId) : undefined
  if (!editable || !variantId || !view) return <LineOfferChip line={line} t={t} />

  const choices = offerChoices(view, line.unitPrice)
  const imported = matchLineOffer(line, choices).kind !== 'OFFER'
  if (!imported && choices.length <= 1) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5" data-testid="line-pack-single" title={t('offers.onlyUnitHint')}>
        <LineOfferChip line={line} t={t} />
        {canDefinePacks && productId ? (
          <a
            href={`/app/products/${encodeURIComponent(productId)}?tab=offres`}
            target="_blank"
            rel="noreferrer"
            data-testid="define-packs-link"
            className="whitespace-nowrap text-body-sm font-medium text-primary underline-offset-2 hover:underline"
          >
            {t('offers.definePacks')}
          </a>
        ) : null}
      </span>
    )
  }
  return (
    <LineOfferPicker
      token={token}
      variantId={variantId}
      line={line}
      unitsInOrder={unitsInOrder}
      currency={currency}
      formatMoney={formatMoney}
      t={t}
      onPick={onPick}
      importedFrom={imported ? importedFrom ?? null : undefined}
    />
  )
}
