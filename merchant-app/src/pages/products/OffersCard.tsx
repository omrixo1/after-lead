import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Pencil } from 'lucide-react'
import { Button, Skeleton } from '@afterlead/ui'
import { computeOffer } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { formatMoney } from '@/lib/money'
import { saveVariantOffers, type VariantOfferSpec } from '@/lib/offers-api'
import { invalidateVariantOffers, useVariantOffers } from '@/lib/use-variant-offers'
import { cn } from '@/lib/utils'
import { unitsLabel } from '@/pages/orders/LineOfferControl'
import { errText } from '@/pages/wms/handouts/handout-utils'

type VariantRef = { id: string; title: string }
type Draft = { variantId: string; units: number; mode: 'pct' | 'price'; value: string }

/**
 * Product › « Offres »: the quantity offers confirmation agents choose from (N units · price · −%). Sizes follow the
 * pack formats (×1 / ×2 / ×3); the discount defaults to the workspace's (×2 −20 %, ×3 −30 %) unless this product has
 * its own price or %.
 */
export function OffersCard({
  variants,
  singleDefault,
  canManage,
  surfaceClassName,
}: {
  variants: VariantRef[]
  singleDefault: boolean
  canManage: boolean
  surfaceClassName: string
}) {
  const { token } = useAuth()
  const { t } = useI18n()
  const qc = useQueryClient()
  const ids = variants.map((v) => v.id)
  const offers = useVariantOffers(token, ids)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(items: Array<{ units: number; price?: number | null; discountPct?: number | null; reset?: boolean }>, variantId: string) {
    if (!token) return
    setBusy(true)
    setError(null)
    try {
      await saveVariantOffers(token, variantId, items)
      setDraft(null)
      await invalidateVariantOffers(qc)
    } catch (e) {
      setError(errText(e, t('offers.card.error')))
    } finally {
      setBusy(false)
    }
  }

  function startEdit(variantId: string, spec: VariantOfferSpec) {
    setDraft({
      variantId,
      units: spec.units,
      mode: spec.price != null ? 'price' : 'pct',
      value: String(spec.price != null ? spec.price : spec.discountPct ?? ''),
    })
  }

  function save() {
    if (!draft) return
    const value = Number(draft.value.replace(',', '.'))
    if (!Number.isFinite(value) || value < 0) return
    void submit(
      [draft.mode === 'price' ? { units: draft.units, price: value } : { units: draft.units, discountPct: value }],
      draft.variantId,
    )
  }

  if (!ids.length) return null
  const rows = variants.filter((v) => offers.offersOf(v.id))
  if (!offers.isLoading && !rows.length) return null

  return (
    <div className={cn('rounded-xl border p-3', surfaceClassName)} data-testid="offers-card">
      <h3 className="text-[13px] font-semibold">{t('offers.card.title')}</h3>
      <p className="mt-1 text-[12px] text-neutral-500">{t('offers.card.hint')}</p>
      {offers.isLoading ? (
        <div className="mt-3 space-y-2" aria-busy>
          <Skeleton className="h-8 w-full rounded-lg" />
          <Skeleton className="h-8 w-full rounded-lg" />
        </div>
      ) : (
        <ul className="mt-3 space-y-3">
          {rows.map((v) => {
            const view = offers.offersOf(v.id)!
            return (
              <li key={v.id} className="space-y-1.5">
                {!singleDefault ? <p className="text-[12px] font-medium">{v.title}</p> : null}
                <table className="w-full text-[12px]">
                  <thead>
                    <tr className="text-start text-neutral-500">
                      <th className="py-1 text-start font-medium">{t('offers.card.units')}</th>
                      <th className="py-1 text-start font-medium">{t('offers.card.price')}</th>
                      <th className="py-1 text-start font-medium">{t('offers.card.discount')}</th>
                      <th className="py-1 text-start font-medium">{t('offers.card.source')}</th>
                      <th className="w-8" />
                    </tr>
                  </thead>
                  <tbody>
                    {view.offers.map((spec) => {
                      const c = computeOffer(view.unitPrice, spec)
                      const editing = draft?.variantId === v.id && draft.units === spec.units
                      return (
                        <tr key={spec.units} className="border-t border-neutral-100 align-middle dark:border-white/[0.06]">
                          <td className="py-1.5 font-semibold">{unitsLabel(t, spec.units)}</td>
                          <td className="py-1.5 tabular-nums">{formatMoney(c.price, 'TND')}</td>
                          <td className="py-1.5 tabular-nums">
                            {c.discountPct > 0 ? t('offers.discountBadge', { pct: Number(c.discountPct.toFixed(1)) }) : '—'}
                          </td>
                          <td className="py-1.5 text-neutral-500">{t(`offers.card.source.${spec.source}`)}</td>
                          <td className="py-1.5 text-end">
                            {canManage && spec.units > 1 && !editing ? (
                              <button
                                type="button"
                                aria-label={t('offers.card.editFor', { units: spec.units })}
                                title={t('offers.card.edit')}
                                className="inline-flex size-7 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-white/[0.08]"
                                onClick={() => startEdit(v.id, spec)}
                              >
                                <Pencil className="size-3.5" />
                              </button>
                            ) : null}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                {draft?.variantId === v.id ? (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-neutral-50 p-2 dark:bg-white/[0.04]">
                    <span className="text-[12px] font-semibold">{unitsLabel(t, draft.units)}</span>
                    <select
                      value={draft.mode}
                      onChange={(e) => setDraft({ ...draft, mode: e.target.value === 'price' ? 'price' : 'pct' })}
                      className="h-8 rounded-lg border border-neutral-200 bg-white px-2 text-[12px] dark:border-white/10 dark:bg-white/[0.04]"
                    >
                      <option value="pct">{t('offers.card.byPct')}</option>
                      <option value="price">{t('offers.card.byPrice')}</option>
                    </select>
                    <input
                      inputMode="decimal"
                      value={draft.value}
                      onChange={(e) => setDraft({ ...draft, value: e.target.value })}
                      className="h-8 w-24 rounded-lg border border-neutral-200 bg-white px-2 text-[12px] tabular-nums dark:border-white/10 dark:bg-white/[0.04]"
                    />
                    <Button size="sm" variant="primary" disabled={busy} loading={busy} onClick={save}>
                      {t('offers.card.save')}
                    </Button>
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => setDraft(null)}>
                      {t('offers.card.cancel')}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void submit([{ units: draft.units, reset: true }], draft.variantId)}
                    >
                      {t('offers.card.reset')}
                    </Button>
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
      {error ? <p className="mt-2 text-[12px] text-red-600">{error}</p> : null}
    </div>
  )
}
