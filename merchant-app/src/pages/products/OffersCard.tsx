import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Sparkles, Trash2 } from 'lucide-react'
import { Button, Skeleton } from '@afterlead/ui'
import { computeOffer } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { formatMoney } from '@/lib/money'
import { CONFIG_GC_MS } from '@/lib/config-queries'
import { fetchDetectedPacks, saveVariantOffers, type VariantOfferSpec } from '@/lib/offers-api'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { invalidateVariantOffers, OFFERS_STALE_MS, useVariantOffers } from '@/lib/use-variant-offers'
import { IndexTable as DataTable, type DataTableColumn } from '@afterlead/ui'
import { cn } from '@/lib/utils'
import { unitsLabel } from '@/pages/orders/LineOfferControl'
import { errText } from '@/pages/wms/handouts/handout-utils'

type VariantRef = { id: string; title: string }
type Draft = { variantId: string; units: number; mode: 'pct' | 'price'; value: string; isNew?: boolean }
type OfferTableRow = { spec: VariantOfferSpec; variantId: string }

const MAX_OFFER_UNITS = 50

/**
 * Product › « Offres »: the packs confirmation agents choose from (N units · price · −%) — the only quantities a line
 * can take. Adding or removing a pack is all there is to do: its ready-bag format (Unité, ×2, ×3, ×4…) follows
 * automatically. The discount defaults to the workspace's unless this product has its own total price or %.
 * Owners / admins also see the packs the shop already sells (« Détecté : 2 unités à 89,900 TND (12 commandes) »):
 * nothing is created until they click « Ajouter ».
 */
export function OffersCard({
  productId,
  variants,
  singleDefault,
  canManage,
  surfaceClassName,
}: {
  productId: string | null
  variants: VariantRef[]
  singleDefault: boolean
  canManage: boolean
  surfaceClassName: string
}) {
  const { token } = useAuth()
  const { t } = useI18n()
  const qc = useQueryClient()
  const scope = useQueryScope()
  const ids = variants.map((v) => v.id)
  const offers = useVariantOffers(token, ids)
  const detectedKey = scope && productId ? queryKeys.config.settings(scope, `packs-detected:${productId}`) : null
  const detected = useQuery({
    queryKey: detectedKey ?? ['config', 'packs-detected', 'off'],
    queryFn: () => fetchDetectedPacks(token!, productId!),
    enabled: Boolean(token && detectedKey && canManage),
    staleTime: OFFERS_STALE_MS,
    gcTime: CONFIG_GC_MS,
    refetchOnWindowFocus: false,
  })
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
      await Promise.all([invalidateVariantOffers(qc), detectedKey ? qc.invalidateQueries({ queryKey: detectedKey }) : null])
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

  function startAdd(variantId: string) {
    setError(null)
    setDraft({ variantId, units: 0, mode: 'pct', value: '', isNew: true })
  }

  function save() {
    if (!draft) return
    const value = Number(draft.value.replace(',', '.'))
    if (!Number.isFinite(value) || value < 0) return
    if (draft.isNew) {
      const taken = offers.offersOf(draft.variantId)?.offers.some((o) => o.units === draft.units)
      if (!Number.isInteger(draft.units) || draft.units < 2 || draft.units > MAX_OFFER_UNITS || taken) {
        setError(t('offers.card.unitsInvalid'))
        return
      }
    }
    void submit(
      [draft.mode === 'price' ? { units: draft.units, price: value } : { units: draft.units, discountPct: value }],
      draft.variantId,
    )
  }

  const offerColumns = useMemo<Array<DataTableColumn<OfferTableRow>>>(
    () => [
      {
        id: 'units',
        header: t('offers.card.units'),
        cell: ({ spec }) => unitsLabel(t, spec.units),
      },
      {
        id: 'price',
        header: t('offers.card.price'),
        cell: ({ spec, variantId }) => {
          const view = offers.offersOf(variantId)
          const c = view ? computeOffer(view.unitPrice, spec) : null
          return c ? formatMoney(c.price, 'TND') : '—'
        },
      },
      {
        id: 'discount',
        header: t('offers.card.discount'),
        cell: ({ spec, variantId }) => {
          const view = offers.offersOf(variantId)
          const c = view ? computeOffer(view.unitPrice, spec) : null
          return c && c.discountPct > 0
            ? t('offers.discountBadge', { pct: Number(c.discountPct.toFixed(1)) })
            : '—'
        },
      },
      {
        id: 'source',
        header: t('offers.card.source'),
        secondary: true,
        cell: ({ spec }) => (
          <span className="text-neutral-500">{t(`offers.card.source.${spec.source}`)}</span>
        ),
      },
      {
        id: 'actions',
        header: '',
        secondary: false,
        className: 'w-16',
        align: 'end',
        cell: ({ spec, variantId }) => {
          const editing = draft?.variantId === variantId && draft.units === spec.units && !draft.isNew
          const removable = spec.source === 'override' && spec.workspaceDefault === false
          return (
            <span className="text-end" onClick={(e) => e.stopPropagation()}>
              {canManage && removable && !editing ? (
                <button
                  type="button"
                  aria-label={t('offers.card.removeFor', { units: spec.units })}
                  title={t('offers.card.remove')}
                  className="inline-flex size-7 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-100 hover:text-red-600 dark:hover:bg-white/[0.08]"
                  disabled={busy}
                  onClick={() => void submit([{ units: spec.units, reset: true }], variantId)}
                >
                  <Trash2 className="size-3.5" />
                </button>
              ) : null}
              {canManage && spec.units > 1 && !editing ? (
                <button
                  type="button"
                  aria-label={t('offers.card.editFor', { units: spec.units })}
                  title={t('offers.card.edit')}
                  className="inline-flex size-7 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-white/[0.08]"
                  onClick={() => startEdit(variantId, spec)}
                >
                  <Pencil className="size-3.5" />
                </button>
              ) : null}
            </span>
          )
        },
      },
    ],
    [t, offers, draft, canManage, busy, submit, startEdit],
  )

  if (!ids.length) return null
  const rows = variants.filter((v) => offers.offersOf(v.id))
  if (!offers.isLoading && !rows.length) return null

  return (
    <div className={cn('rounded-xl border p-3', surfaceClassName)} data-testid="offers-card">
      <h3 className="text-heading-md">{t('offers.card.title')}</h3>
      <p className="mt-1 text-details text-neutral-500">{t('offers.card.hint')}</p>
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
                {!singleDefault ? <p className="text-body-sm">{v.title}</p> : null}
                <DataTable
                  className="border-0 shadow-none"
                  rows={view.offers.map((spec) => ({ spec, variantId: v.id }))}
                  columns={offerColumns}
                  rowKey={(r) => `${r.variantId}-${r.spec.units}`}
                  pageSize={50}
                  aria-label={t('offers.card.title')}
                />
                {draft?.variantId === v.id ? (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-neutral-50 p-2 dark:bg-white/[0.04]">
                    {draft.isNew ? (
                      <input
                        type="number"
                        inputMode="numeric"
                        min={2}
                        max={MAX_OFFER_UNITS}
                        autoFocus
                        aria-label={t('offers.card.addUnits')}
                        placeholder={t('offers.card.addUnits')}
                        value={draft.units > 0 ? String(draft.units) : ''}
                        onChange={(e) => setDraft({ ...draft, units: Math.trunc(Number(e.target.value)) || 0 })}
                        className="h-8 w-20 rounded-lg border border-neutral-200 bg-white px-2 text-body-sm tabular-nums dark:border-white/10 dark:bg-white/[0.04]"
                      />
                    ) : (
                      <span className="text-label-sm font-medium">{unitsLabel(t, draft.units)}</span>
                    )}
                    <select
                      value={draft.mode}
                      onChange={(e) => setDraft({ ...draft, mode: e.target.value === 'price' ? 'price' : 'pct' })}
                      className="h-8 rounded-lg border border-neutral-200 bg-white px-2 text-body-sm dark:border-white/10 dark:bg-white/[0.04]"
                    >
                      <option value="pct">{t('offers.card.byPct')}</option>
                      <option value="price">{t('offers.card.byPrice')}</option>
                    </select>
                    <input
                      inputMode="decimal"
                      value={draft.value}
                      onChange={(e) => setDraft({ ...draft, value: e.target.value })}
                      className="h-8 w-24 rounded-lg border border-neutral-200 bg-white px-2 text-body-sm tabular-nums dark:border-white/10 dark:bg-white/[0.04]"
                    />
                    <Button size="sm" variant="primary" disabled={busy} loading={busy} onClick={save}>
                      {t('offers.card.save')}
                    </Button>
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => setDraft(null)}>
                      {t('offers.card.cancel')}
                    </Button>
                    {draft.isNew ? null : (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => void submit([{ units: draft.units, reset: true }], draft.variantId)}
                      >
                        {offers.offersOf(v.id)?.offers.find((o) => o.units === draft.units)?.workspaceDefault === false
                          ? t('offers.card.remove')
                          : t('offers.card.reset')}
                      </Button>
                    )}
                  </div>
                ) : canManage ? (
                  <Button size="sm" variant="secondary" type="button" onClick={() => startAdd(v.id)}>
                    <Plus className="size-3.5" />
                    {t('offers.card.add')}
                  </Button>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
      {canManage && detected.data?.items.length ? (
        <div className="mt-4 border-t border-neutral-100 pt-3 dark:border-white/[0.06]" data-testid="detected-packs">
          <h4 className="flex items-center gap-1.5 text-body-md font-medium">
            <Sparkles className="size-3.5 text-neutral-500" aria-hidden />
            {t('offers.detected.title')}
          </h4>
          <p className="mt-0.5 text-details text-neutral-500">{t('offers.detected.hint')}</p>
          <ul className="mt-2 space-y-1.5">
            {detected.data.items.map((d) => {
              const variant = variants.find((v) => v.id === d.variantId)
              return (
                <li
                  key={`${d.variantId}:${d.units}:${d.price}`}
                  data-testid="detected-pack"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-neutral-50 px-2.5 py-1.5 text-body-sm dark:bg-white/[0.04]"
                >
                  <span className="min-w-0 tabular-nums">
                    {!singleDefault && variant ? <span className="me-1.5 text-neutral-500">{variant.title}</span> : null}
                    {t('offers.detected.row', {
                      units: unitsLabel(t, d.units),
                      price: formatMoney(d.price, 'TND'),
                      count: d.orders,
                    })}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    type="button"
                    disabled={busy}
                    onClick={() => void submit([{ units: d.units, price: d.price }], d.variantId)}
                  >
                    <Plus className="size-3.5" />
                    {t('offers.detected.add')}
                  </Button>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
      {canManage && detected.isError ? <p className="mt-2 text-body-sm text-neutral-500">{t('offers.detected.error')}</p> : null}
      {error ? <p className="mt-2 text-body-sm text-red-600">{error}</p> : null}
    </div>
  )
}
