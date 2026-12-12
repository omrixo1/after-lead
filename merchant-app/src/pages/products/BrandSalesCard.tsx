import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { formatMoney } from '@afterlead/shared'
import { toast } from '@afterlead/ui'

import { BrandChip } from '@/components/BrandChip'
import { Switch } from '@/components/ui/switch'
import { dt } from '@/components/data-table'
import { useI18n } from '@/lib/i18n'
import { patchBrandListing, type BrandSaleRow } from '@/lib/inventory-api'
import { isDefaultVariantTitle } from '@/lib/variant-display'
import { cn } from '@/lib/utils'

type Props = {
  token: string
  canManage: boolean
  rows: BrandSaleRow[]
  multiVariant: boolean
  onChanged?: () => void
}

/** Product detail — commercial BrandListing rows (shared stock). */
export function BrandSalesCard({ token, canManage, rows, multiVariant, onChanged }: Props) {
  const { t } = useI18n()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Record<string, { title: string; price: string; compareAt: string }>>({})

  function draftOf(row: BrandSaleRow) {
    return (
      drafts[row.id] ?? {
        title: row.title,
        price: String(row.price),
        compareAt: row.compareAtPrice != null ? String(row.compareAtPrice) : '',
      }
    )
  }

  function setDraft(id: string, patch: Partial<{ title: string; price: string; compareAt: string }>) {
    setDrafts((prev) => {
      const base = prev[id] ?? {
        title: rows.find((r) => r.id === id)?.title ?? '',
        price: String(rows.find((r) => r.id === id)?.price ?? ''),
        compareAt:
          rows.find((r) => r.id === id)?.compareAtPrice != null
            ? String(rows.find((r) => r.id === id)!.compareAtPrice)
            : '',
      }
      return { ...prev, [id]: { ...base, ...patch } }
    })
  }

  async function save(row: BrandSaleRow, extra?: { active?: boolean }) {
    if (!canManage || busyId) return
    const d = draftOf(row)
    const price = Number(d.price)
    const compareRaw = d.compareAt.trim()
    const compareAtPrice = compareRaw === '' ? null : Number(compareRaw)
    if (!Number.isFinite(price) || price < 0) return
    if (compareAtPrice != null && (!Number.isFinite(compareAtPrice) || compareAtPrice < 0)) return
    setBusyId(row.id)
    try {
      await patchBrandListing(token, row.id, {
        title: d.title,
        price,
        compareAtPrice,
        ...(extra?.active != null ? { active: extra.active } : {}),
      })
      toast.success(t('productsUi.brandSales.saved'))
      onChanged?.()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('productsUi.error'))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className={cn('rounded-2xl border p-4', dt.surface, dt.headerLine)}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className={cn('text-body-md', dt.primary)}>{t('productsUi.brandSales.title')}</h3>
        <p className={cn('text-body-xs', dt.secondary)}>{t('productsUi.brandSales.sharedStock')}</p>
      </div>
      {!rows.length ? (
        <p className={cn('text-body-sm', dt.secondary)}>{t('productsUi.brandSales.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => {
            const d = draftOf(row)
            const busy = busyId === row.id
            const variantLabel =
              multiVariant && row.variantTitle && !isDefaultVariantTitle(row.variantTitle)
                ? row.variantTitle
                : null
            return (
              <li
                key={row.id}
                className="grid gap-2 rounded-xl border border-neutral-200/80 p-3 dark:border-white/10 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_6.5rem_6.5rem_auto] sm:items-end"
              >
                <div className="min-w-0">
                  <div className={cn('mb-1 text-body-xs', dt.secondary)}>{t('productsUi.brandSales.col.brand')}</div>
                  <BrandChip boutique={row.boutique} />
                  {variantLabel ? (
                    <div className={cn('mt-1 truncate text-body-xs', dt.tertiary)}>{variantLabel}</div>
                  ) : null}
                </div>
                <label className="min-w-0">
                  <span className={cn('mb-1 block text-body-xs', dt.secondary)}>
                    {t('productsUi.brandSales.col.title')}
                  </span>
                  <input
                    className="h-8 w-full rounded-lg border border-neutral-200 bg-transparent px-2 text-body-sm dark:border-white/15"
                    value={d.title}
                    disabled={!canManage || busy}
                    onChange={(e) => setDraft(row.id, { title: e.target.value })}
                    onBlur={() => {
                      if (d.title.trim() !== row.title) void save(row)
                    }}
                  />
                </label>
                <label>
                  <span className={cn('mb-1 block text-body-xs', dt.secondary)}>
                    {t('productsUi.brandSales.col.price')}
                  </span>
                  <input
                    className={cn('h-8 w-full rounded-lg border border-neutral-200 bg-transparent px-2 text-body-sm tabular-nums dark:border-white/15', dt.nums)}
                    value={d.price}
                    disabled={!canManage || busy}
                    inputMode="decimal"
                    onChange={(e) => setDraft(row.id, { price: e.target.value })}
                    onBlur={() => {
                      if (Number(d.price) !== row.price) void save(row)
                    }}
                    aria-label={`${t('productsUi.brandSales.col.price')} ${formatMoney(row.price)}`}
                  />
                </label>
                <label>
                  <span className={cn('mb-1 block text-body-xs', dt.secondary)}>
                    {t('productsUi.brandSales.col.compareAt')}
                  </span>
                  <input
                    className={cn('h-8 w-full rounded-lg border border-neutral-200 bg-transparent px-2 text-body-sm tabular-nums dark:border-white/15', dt.nums)}
                    value={d.compareAt}
                    disabled={!canManage || busy}
                    inputMode="decimal"
                    onChange={(e) => setDraft(row.id, { compareAt: e.target.value })}
                    onBlur={() => {
                      const next = d.compareAt.trim() === '' ? null : Number(d.compareAt)
                      if (next !== row.compareAtPrice) void save(row)
                    }}
                  />
                </label>
                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  {row.mappingId ? (
                    <label className="inline-flex items-center gap-1.5 text-body-xs">
                      <Switch
                        checked={row.active}
                        disabled={!canManage || busy}
                        onCheckedChange={(v) => void save(row, { active: v })}
                        aria-label={t('productsUi.brandSales.col.status')}
                      />
                      <span className={dt.secondary}>
                        {row.active ? t('productsUi.brandSales.active') : t('productsUi.brandSales.inactive')}
                      </span>
                    </label>
                  ) : null}
                  {row.shopifyUrl ? (
                    <a
                      href={row.shopifyUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-neutral-200 px-2 text-body-xs dark:border-white/15"
                    >
                      <ExternalLink className="size-3.5" />
                      {t('productsUi.brandSales.openShopify')}
                    </a>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
