import { useState, type ReactNode } from 'react'
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import type { ComputedOffer } from '@afterlead/shared'

import { Button } from '@/components/ui/button'
import { Spinner } from '@afterlead/ui'
import { dt } from '@/components/data-table'
import type { ConfirmationOrderCard } from '@/lib/confirmation-api'
import { translateDiscountLabel } from '@/lib/discount-label'
import { useI18n } from '@/lib/i18n'
import { formatMoney } from '@/lib/money'
import { cn } from '@/lib/utils'
import { displayProductTitle } from '@/lib/variant-display'
import { AddProductPopover, type AddProductPick, type OrderProduct } from '@/pages/orders/AddProductPopover'
import { LineOfferChip } from '@/pages/orders/LineOfferControl'
import { LineOfferPicker } from '@/pages/orders/LineOfferPicker'

/** A cart line, optionally an optimistic one still being saved. */
export type EditorLine = ConfirmationOrderCard['lines'][number] & { pending?: boolean }

export type EditorTotals = {
  subtotal: number
  /** Channel / offer discount on the whole order (shown only when > 0). */
  discount?: number
  discountLabel?: string | null
  fee: number
  total: number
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
  busy,
}: {
  token: string | null
  currency: string
  lines: EditorLine[]
  totals: EditorTotals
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
  busy?: boolean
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
    if (!Number.isFinite(value) || value < 0) return
    setFeeEdit(null)
    onFeeChange(Math.round(value * 1000) / 1000)
  }

  return (
    <div data-testid="order-lines-editor">
      <h3 className="mb-1 text-[13px] font-semibold text-neutral-900 dark:text-neutral-50">
        {t('orderDrawer.products')}
      </h3>
      <ul className="divide-y divide-neutral-100 dark:divide-white/[0.06]" data-testid="order-lines">
        {lines.map((line, i) => {
          const hasDiscount = (line.discountAmount ?? 0) > 0
          return (
            <li
              key={`${line.variantId ?? line.title}-${i}`}
              data-testid="order-line"
              className="flex h-14 items-center gap-2.5"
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
                    ? line.bundleComponents.map((c) => `${c.qty}× ${c.title || c.variantId.slice(-6)}`).join(' · ')
                    : '',
                ]
                  .filter(Boolean)
                  .join(' — ') || undefined
              }
            >
              <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-neutral-100 dark:bg-white/10">
                {line.imageUrl ? (
                  <img src={line.imageUrl} alt="" className="size-full object-cover" />
                ) : (
                  <span className="text-[12px] font-semibold text-neutral-400">{(line.title || '?').slice(0, 2).toUpperCase()}</span>
                )}
              </div>
              <p className={cn('min-w-0 flex-1 truncate text-[14px] font-medium', dt.primary)} dir="auto">
                {displayProductTitle(line.title, line.variantTitle, t('confirmationQueue.item'))}
                {line.source ? (
                  <span
                    data-testid="line-source-tag"
                    className={cn(
                      'ms-1.5 inline-flex rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
                      line.source === 'upsell'
                        ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-200'
                        : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-200',
                    )}
                  >
                    {t(`confirmationQueue.line.tag.${line.source}`)}
                  </span>
                ) : null}
                {line.isBundle ? (
                  <span className="ms-1.5 inline-flex rounded-md bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-700 dark:bg-violet-950/40 dark:text-violet-200">
                    {t('packs.badge')}
                  </span>
                ) : null}
              </p>
              {line.variantId && !line.isBundle && !line.pending ? (
                <LineOfferPicker
                  token={token}
                  variantId={line.variantId}
                  line={{ quantity: line.quantity, unitPrice: line.unitPrice, discountPct: line.discountPct }}
                  unitsInOrder={products.find((p) => p.variantId === line.variantId)?.unitsInOrder ?? line.quantity}
                  currency={currency}
                  formatMoney={money}
                  t={t}
                  onPick={(offer) => onChangeOffer(i, offer)}
                />
              ) : (
                <LineOfferChip line={{ quantity: line.quantity, unitPrice: line.unitPrice, discountPct: line.discountPct }} t={t} />
              )}
              {lineBadge ? lineBadge(line, i) : null}
              <span className={cn('w-24 shrink-0 text-right text-[14px] font-semibold', dt.nums, dt.primary)}>
                {hasDiscount ? (
                  <span className={cn('block text-[11px] font-normal leading-none line-through', dt.tertiary)}>
                    {money(line.lineTotal, currency)}
                  </span>
                ) : null}
                {money(line.lineTotal - (line.discountAmount ?? 0), currency)}
              </span>
              <span className="flex size-8 shrink-0 items-center justify-center">
                {line.pending ? (
                  <Spinner className="size-4 text-neutral-400" aria-label={t('confirmationQueue.line.saving')} />
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t('confirmationQueue.line.remove')}
                    onClick={() => onRemove(i)}
                    className="text-neutral-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </span>
            </li>
          )
        })}
      </ul>
      {lines.length === 0 ? <p className={cn('py-3 text-[13px]', dt.secondary)}>{t('confirmationQueue.emptyOrderHint')}</p> : null}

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
              className="h-9 border-dashed text-[13px]"
            >
              <Plus className="size-4" />
              {t('confirmationQueue.add.short')}
            </Button>
          }
        />
      </div>

      <div className="mt-2 space-y-1 border-t border-neutral-100 pt-2 text-[13px] dark:border-white/[0.06]">
        <div className="flex items-center justify-between">
          <span className={dt.secondary}>{t('confirmationQueue.totals.subtotal')}</span>
          <span className={cn('tabular-nums', dt.primary, dt.nums)}>{money(totals.subtotal, currency)}</span>
        </div>
        {(totals.discount ?? 0) > 0 ? (
          <div className="flex items-center justify-between">
            <span className={dt.secondary}>
              {discountLabelText ?? t('confirmationQueue.totals.discount')}
            </span>
            <span className={cn('tabular-nums text-emerald-700 dark:text-emerald-400', dt.nums)}>
              −{money(totals.discount ?? 0, currency)}
            </span>
          </div>
        ) : null}
        <div className="flex items-center justify-between">
          <span className={dt.secondary}>{t('confirmationQueue.totals.delivery')}</span>
          <span className="flex items-center gap-1.5">
            {feeEdit !== null ? (
              <>
                <input
                  autoFocus
                  type="number"
                  min={0}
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
                  className="h-7 w-24 rounded-md border border-neutral-300 bg-white px-2 text-end text-[13px] tabular-nums outline-none focus:border-neutral-500 dark:border-white/15 dark:bg-neutral-900"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('common.save')}
                  title={t('common.save')}
                  disabled={busy}
                  onClick={saveFee}
                  className="size-6 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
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
                  className="size-6 text-neutral-400"
                >
                  <X className="size-3.5" />
                </Button>
              </>
            ) : (
              <>
                {feeBadge}
                <span className={cn('tabular-nums', dt.primary, dt.nums)}>{money(totals.fee, currency)}</span>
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
                      className="size-6 text-neutral-400 hover:text-neutral-700"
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
                        className="size-6 text-neutral-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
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
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className={cn('text-[15px] font-semibold', dt.primary)}>{t('confirmationQueue.totals.toCollect')}</span>
          <span className="flex items-center gap-2">
            {totalAside}
            <span className={cn('text-[20px] font-bold tabular-nums', dt.primary, dt.nums)}>{money(totals.total, currency)}</span>
          </span>
        </div>
      </div>
    </div>
  )
}
