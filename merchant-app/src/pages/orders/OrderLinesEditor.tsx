import { useState, type ReactNode } from 'react'
import { Check, Package, Pencil, Plus, Trash2, X } from 'lucide-react'
import { CUSTOMER_SHIPPING_FEE_MAX, type ComputedOffer } from '@afterlead/shared'

import { Button } from '@/components/ui/button'
import { Spinner } from '@afterlead/ui'
import { dt } from '@/components/data-table'
import type { ConfirmationOrderCard } from '@/lib/confirmation-api'
import { translateDiscountLabel } from '@/lib/discount-label'
import { useI18n } from '@/lib/i18n'
import { formatMoney } from '@/lib/money'
import { cn } from '@/lib/utils'
import { displayProductTitle, splitLineTitle } from '@/lib/variant-display'
import { kitCompositionLabel } from '@/lib/kit-line'
import { AddProductPopover, type AddProductPick, type OrderProduct } from '@/pages/orders/AddProductPopover'
import { LinePackControl } from '@/pages/orders/LinePackControl'

/** A cart line, optionally an optimistic one still being saved. */
export type EditorLine = ConfirmationOrderCard['lines'][number] & { pending?: boolean }

export type EditorTotals = {
  subtotal: number
  /** Channel / offer discount on the whole order (shown only when > 0). */
  discount?: number
  discountLabel?: string | null
  fee: number
  total: number
  /** Prix catalogue barré quand la commande est gratuite. */
  struckSubtotal?: number
  struckTotal?: number
}

const money = (n: number, currency: string) => formatMoney(n, currency)

/** Products of the cart, one entry per variant (offered first by « + Ajouter »). */
function cartProducts(lines: EditorLine[]): OrderProduct[] {
  const out: OrderProduct[] = []
  for (const l of lines) {
    if (!l.variantId) continue
    const known = out.find((p) => p.variantId === l.variantId)
    if (known) {
      known.unitsInOrder += l.quantity
      continue
    }
    out.push({
      unitsInOrder: l.quantity,
      variantId: l.variantId,
      productId: l.productId ?? null,
      title: l.title,
      variantTitle: l.variantTitle ?? null,
      imageUrl: l.imageUrl ?? null,
      unitPrice: l.unitPrice,
    })
  }
  return out
}

/**
 * The cart of an order, the same in the confirmation card, « Modifier la commande » and « Créer une commande »:
 * one row per line with its offer chip (pick another offer), « + Ajouter » (product + offer) and the computed totals.
 * Totals are never typed; only the delivery fee can be edited.
 */
export function OrderLinesEditor({
  token,
  currency,
  lines,
  totals,
  onChangeOffer,
  onRemove,
  onAdd,
  onFeeChange,
  addOpen,
  onAddOpenChange,
  lineBadge,
  feeBadge,
  totalAside,
  carrierFee,
  busy,
  variant = 'default',
  lineBadgeAsBadge,
  importedFrom,
  canDefinePacks,
}: {
  token: string | null
  currency: string
  lines: EditorLine[]
  totals: EditorTotals
  /** The only way a line's quantity changes: one of its product's packs. */
  onChangeOffer: (index: number, offer: ComputedOffer) => void
  onRemove: (index: number) => void
  onAdd: (pick: AddProductPick) => void
  /** Absent = the fee is read-only. */
  onFeeChange?: (fee: number) => void
  addOpen?: boolean
  onAddOpenChange?: (open: boolean) => void
  /** Per-line slot between the offer and the price (stock badge). */
  lineBadge?: (line: EditorLine, index: number) => ReactNode
  /** Where the fee comes from (shop, edited…). */
  feeBadge?: ReactNode
  /** Next to the total (points…). */
  totalAside?: ReactNode
  /** Carrier tariff for the address (information only, never added to what the customer pays). */
  carrierFee?: number | null
  busy?: boolean
  variant?: 'default' | 'confirmation'
  /** When true with `confirmation`, wrap `lineBadge` output in a caution/success Badge (no truncation). */
  lineBadgeAsBadge?: boolean
  /** Channel of the order (« Shopify »): label of a line imported at a quantity / price that matches no pack. */
  importedFrom?: string | null
  /** Owner / admin: « Définir les packs » next to a product sold by the unit only. */
  canDefinePacks?: boolean
}) {
  const { t } = useI18n()
  const [ownAddOpen, setOwnAddOpen] = useState(false)
  const isAddOpen = addOpen ?? ownAddOpen
  const setAddOpen = onAddOpenChange ?? setOwnAddOpen
  const [feeEdit, setFeeEdit] = useState<string | null>(null)
  const products = cartProducts(lines)
  const discountLabelText = translateDiscountLabel(totals.discountLabel, t)

  function saveFee() {
    if (feeEdit === null || !onFeeChange) return
    const value = Number(feeEdit.replace(',', '.'))
    if (!Number.isFinite(value) || value < 0 || value > CUSTOMER_SHIPPING_FEE_MAX) return
    setFeeEdit(null)
    onFeeChange(Math.round(value * 1000) / 1000)
  }

  const confirmation = variant === 'confirmation'

  return (
    <div data-testid="order-lines-editor">
      <div className={cn('mb-2 flex items-center gap-2', confirmation && 'mb-3')}>
        <h3 className={cn(confirmation ? 'text-call-title text-foreground' : 'text-body-md text-content')}>
          {t('orderDrawer.products')}
        </h3>
        {confirmation ? (
          <div className="ms-auto">
            <AddProductPopover
              token={token}
              currency={currency}
              formatMoney={money}
              t={t}
              open={isAddOpen}
              onOpenChange={setAddOpen}
              orderProducts={products}
              onPick={onAdd}
              trigger={
                <Button type="button" variant="secondary" size="sm" data-testid="add-product-button" className="h-8">
                  <Plus className="size-3.5" />
                  {t('confirmationQueue.add.short')}
                </Button>
              }
            />
          </div>
        ) : null}
      </div>
      <ul
        className={cn(
          confirmation ? 'space-y-0' : 'divide-y divide-neutral-100 dark:divide-white/[0.06]',
        )}
        data-testid="order-lines"
      >
        {lines.map((line, i) => {
          const hasDiscount = (line.discountAmount ?? 0) > 0
          const badgeNode = lineBadge ? lineBadge(line, i) : null
          const names = splitLineTitle(line.title, line.variantTitle, t('confirmationQueue.item'))
          return (
            <li
              key={`${line.variantId ?? line.title}-${i}`}
              data-testid="order-line"
              className={cn(
                confirmation
                  ? 'grid grid-cols-[48px_1fr_auto_auto_32px] items-center gap-3 py-2'
                  : 'flex h-14 items-center gap-2.5',
              )}
              title={
                [
                  line.unitsPerItem && line.unitsPerItem > 1
                    ? t('qcand.lineHint', {
                        items: line.channelQuantity ?? Math.round(line.quantity / line.unitsPerItem),
                        variant: line.variantTitle ?? '',
                        units: line.quantity,
                      })
                    : '',
                  line.isBundle && line.bundleComponents?.length
                    ? kitCompositionLabel(line.bundleComponents)
                    : '',
                ]
                  .filter(Boolean)
                  .join(' — ') || undefined
              }
            >
              <div
                className={cn(
                  'flex shrink-0 items-center justify-center overflow-hidden bg-fill text-content-secondary',
                  confirmation ? 'relative size-[48px] rounded-[10px] after:pointer-events-none after:absolute after:inset-0 after:rounded-[10px] after:shadow-[inset_0_0_0_1px_var(--border)] after:content-[""]' : 'size-10 rounded-lg',
                )}
              >
                {line.imageUrl ? (
                  <img src={line.imageUrl} alt="" className="size-full object-cover" />
                ) : (
                  <Package className="size-4" strokeWidth={1.75} aria-hidden />
                )}
              </div>
              <div className="min-w-0">
                <p className={cn('truncate font-medium text-foreground', confirmation ? 'text-body-md' : 'text-heading-md', dt.primary)} dir="auto">
                  {confirmation
                    ? names.variant || names.product
                    : displayProductTitle(line.title, line.variantTitle, t('confirmationQueue.item'))}
                </p>
                {confirmation ? (
                  <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5 text-body-sm text-muted-foreground">
                    {names.variant ? <span className="truncate">{names.product}</span> : null}
                    {badgeNode && lineBadgeAsBadge ? badgeNode : null}
                  </p>
                ) : line.source || line.isBundle ? (
                  <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5">
                    {line.source ? (
                      <span
                        data-testid="line-source-tag"
                        className="inline-flex rounded-md bg-info-soft px-1.5 py-0.5 text-body-xs uppercase tracking-wide text-info-strong"
                      >
                        {t(`confirmationQueue.line.tag.${line.source}`)}
                      </span>
                    ) : null}
                    {line.isBundle ? (
                      <span className="inline-flex rounded-md bg-caution-soft px-1.5 py-0.5 text-body-xs uppercase tracking-wide text-caution-strong">
                        {line.bundleComponents?.length
                          ? t('packs.badgeCount', { count: line.bundleComponents.length })
                          : t('packs.badge')}
                      </span>
                    ) : null}
                  </p>
                ) : null}
              </div>
              <LinePackControl
                token={token}
                variantId={line.variantId}
                productId={line.productId}
                isBundle={line.isBundle}
                pending={line.pending}
                line={{ quantity: line.quantity, unitPrice: line.unitPrice, discountPct: line.discountPct }}
                unitsInOrder={products.find((p) => p.variantId === line.variantId)?.unitsInOrder ?? line.quantity}
                currency={currency}
                formatMoney={money}
                t={t}
                onPick={(offer) => onChangeOffer(i, offer)}
                importedFrom={importedFrom}
                canDefinePacks={canDefinePacks}
                stepper={confirmation}
              />
              {!confirmation && badgeNode}
              <span className={cn(confirmation ? 'text-end' : 'w-24 shrink-0 text-right text-body-md font-semibold', dt.nums, dt.primary)}>
                {hasDiscount ? (
                  <span className={cn('block text-body-xs font-normal leading-none line-through', dt.tertiary)}>
                    {money(line.lineTotal, currency)}
                  </span>
                ) : null}
                {money(line.lineTotal - (line.discountAmount ?? 0), currency)}
              </span>
              {confirmation && lines.length <= 1 ? (
                <span aria-hidden />
              ) : (
                <span className="flex size-8 shrink-0 items-center justify-center">
                  {line.pending ? (
                    <Spinner className="size-4 text-content-secondary" aria-label={t('confirmationQueue.line.saving')} />
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t('confirmationQueue.line.remove')}
                      data-testid="line-remove"
                      onClick={() => onRemove(i)}
                      className="text-content-secondary hover:bg-critical-soft hover:text-critical-strong"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </span>
              )}
            </li>
          )
        })}
      </ul>
      {lines.length === 0 ? <p className={cn('py-3 text-body-md', dt.secondary)}>{t('confirmationQueue.emptyOrderHint')}</p> : null}

      {!confirmation ? (
      <div className="mt-2 flex">
        <AddProductPopover
          token={token}
          currency={currency}
          formatMoney={money}
          t={t}
          open={isAddOpen}
          onOpenChange={setAddOpen}
          orderProducts={products}
          onPick={onAdd}
          trigger={
            <Button
              type="button"
              variant="secondary"
              data-testid="add-product-button"
              className="h-9 border-dashed text-button"
            >
              <Plus className="size-4" />
              {t('confirmationQueue.add.short')}
            </Button>
          }
        />
      </div>
      ) : null}

      <div
        className={cn(
          'mt-2 space-y-1.5 text-body-md',
          confirmation
            ? 'mt-2 border-t border-surface-border-subtle pt-2.5 dark:border-white/[0.06]'
            : 'border-t border-surface-border-subtle pt-2 dark:border-white/[0.06]',
        )}
      >
        <div className="flex items-center justify-between">
          <span className={dt.secondary}>{t('confirmationQueue.totals.subtotal')}</span>
          <span className={cn('tabular-nums', dt.primary, dt.nums)}>
            {totals.struckSubtotal != null ? (
              <span className={cn('me-1.5 text-body-xs font-normal line-through', dt.tertiary)}>
                {money(totals.struckSubtotal, currency)}
              </span>
            ) : null}
            {money(totals.subtotal, currency)}
          </span>
        </div>
        {(totals.discount ?? 0) > 0 ? (
          <div className="flex items-center justify-between">
            <span className={dt.secondary}>
              {discountLabelText ?? t('confirmationQueue.totals.discount')}
            </span>
            <span className={cn('tabular-nums text-success-strong', dt.nums)}>
              −{money(totals.discount ?? 0, currency)}
            </span>
          </div>
        ) : null}
        <div className="flex items-center justify-between">
          <span className={dt.secondary}>
            {confirmation ? t('confirmationQueue.totals.customerDelivery') : t('confirmationQueue.totals.delivery')}
          </span>
          <span className="flex items-center gap-1.5">
            {feeEdit !== null ? (
              <>
                <input
                  autoFocus
                  type="number"
                  min={0}
                  max={CUSTOMER_SHIPPING_FEE_MAX}
                  step="0.001"
                  inputMode="decimal"
                  aria-label={t('confirmationQueue.delivery.feeInput')}
                  value={feeEdit}
                  onChange={(e) => setFeeEdit(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      saveFee()
                    }
                    if (e.key === 'Escape') {
                      e.stopPropagation()
                      setFeeEdit(null)
                    }
                  }}
                  className="h-7 w-24 rounded-md border border-surface-border bg-surface-2 px-2 text-end text-body-md tabular-nums outline-none focus:border-surface-border-strong dark:border-white/15 dark:bg-surface-2"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('common.save')}
                  title={t('common.save')}
                  disabled={busy}
                  onClick={saveFee}
                  className="size-6 text-success-strong hover:bg-success-soft"
                >
                  <Check className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('common.cancel')}
                  title={t('common.cancel')}
                  onClick={() => setFeeEdit(null)}
                  className="size-6 text-content-secondary"
                >
                  <X className="size-3.5" />
                </Button>
              </>
            ) : (
              <>
                {feeBadge}
                <span className={cn('tabular-nums', dt.primary, dt.nums)}>
                  {totals.fee > 0 ? money(totals.fee, currency) : t('confirmationQueue.delivery.free')}
                </span>
                {onFeeChange ? (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t('confirmationQueue.delivery.edit')}
                      title={t('confirmationQueue.delivery.edit')}
                      disabled={busy}
                      onClick={() => setFeeEdit(String(totals.fee))}
                      className="size-6 text-content-secondary hover:text-content"
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    {totals.fee > 0 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('confirmationQueue.delivery.removeFee')}
                        title={t('confirmationQueue.delivery.removeFee')}
                        disabled={busy}
                        onClick={() => onFeeChange(0)}
                        className="size-6 text-content-secondary hover:bg-critical-soft hover:text-critical-strong"
                      >
                        <X className="size-3.5" />
                      </Button>
                    ) : null}
                  </>
                ) : null}
              </>
            )}
          </span>
        </div>
        {carrierFee != null ? (
          <div
            className="flex items-center justify-between text-body-sm text-muted-foreground"
            data-testid="carrier-fee"
            title={t('confirmationQueue.totals.carrierFeeHint')}
          >
            <span>{t('confirmationQueue.totals.carrierFee')}</span>
            <span className={cn('tabular-nums', dt.nums)}>{money(carrierFee, currency)}</span>
          </div>
        ) : null}
        <div
          className={cn(
            'flex items-center justify-between gap-2 border-t border-surface-border-subtle pt-2 dark:border-white/[0.06]',
            confirmation ? 'text-body-md' : 'pt-1',
          )}
        >
          <span className={cn(confirmation ? 'text-body-md font-semibold' : 'text-heading-lg', dt.primary)}>
            {t('confirmationQueue.totals.toCollect')}
          </span>
          <span className="flex items-center gap-2">
            {totalAside}
            <span className={cn('text-chart-value tabular-nums', dt.primary, dt.nums)}>
              {totals.struckTotal != null ? (
                <span className={cn('me-1.5 text-body-xs font-normal line-through', dt.tertiary)}>
                  {money(totals.struckTotal, currency)}
                </span>
              ) : null}
              {money(totals.total, currency)}
            </span>
          </span>
        </div>
      </div>
    </div>
  )
}
