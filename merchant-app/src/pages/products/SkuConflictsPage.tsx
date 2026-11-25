import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { formatMoney } from '@afterlead/shared'
import { EmptyState, FilterSelect, FilterSelectItem, toast } from '@afterlead/ui'
import { ImageOff, ShieldCheck } from 'lucide-react'

import { SkuConflictsSkeleton } from '@/components/skeletons/page-skeletons'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { dt } from '@/components/data-table'
import {
  fetchSkuConflicts,
  resolveSkuConflictDifferent,
  resolveSkuConflictSame,
  type SkuConflict,
  type SkuConflictVariant,
} from '@/lib/inventory-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const MAX_N = 50

const norm = (sku: string) => sku.trim().toLowerCase()

/** Suggested N for « Même article »: the price ratio to the base, rounded, kept in 1..MAX_N. */
function suggestN(variant: SkuConflictVariant, base: SkuConflictVariant): string {
  if (variant.price == null || base.price == null || base.price <= 0) return '1'
  const n = Math.round(variant.price / base.price)
  return String(Math.min(MAX_N, Math.max(1, n)))
}

/**
 * Catalog › Conflits SKU: the same SKU on several physical items that are not a consistent quantity offer.
 * Nothing is merged by the sync; the merchant says « Même article » (base × N) or « Articles différents » (unique SKUs).
 */
export function SkuConflictsPage({
  token,
  canManage,
  onChanged,
}: {
  token: string
  canManage: boolean
  /** Conflicts changed: the tab badge reloads. */
  onChanged: () => void
}) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [rows, setRows] = useState<SkuConflict[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({})

  // « Articles différents »: inline edit state per conflict.
  const [editing, setEditing] = useState<Record<string, Record<string, string>>>({})
  const [push, setPush] = useState<Record<string, boolean>>({})

  // « Même article »: dialog state.
  const [same, setSame] = useState<SkuConflict | null>(null)
  const [baseId, setBaseId] = useState('')
  const [counts, setCounts] = useState<Record<string, string>>({})
  const [merge, setMerge] = useState(true)

  const load = useCallback(async () => {
    try {
      const res = await fetchSkuConflicts(token)
      setRows(res.rows)
      setLoadError(null)
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t('skuc.loadError'))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  useEffect(() => {
    void load()
  }, [load])

  const fail = (key: string, err: unknown) => {
    const message = err instanceof Error ? err.message : t('skuc.error')
    setRowErrors((prev) => ({ ...prev, [key]: message }))
    toast.error(message)
  }

  const startDifferent = (c: SkuConflict) => {
    // First item keeps its SKU; the others get a suggestion the merchant can edit.
    setEditing((prev) => ({
      ...prev,
      [c.key]: Object.fromEntries(c.variants.map((v, i) => [v.variantId, i === 0 ? v.sku : `${v.sku}-${i + 1}`])),
    }))
    setPush((prev) => ({ ...prev, [c.key]: false }))
    setRowErrors((prev) => ({ ...prev, [c.key]: '' }))
  }

  const cancelDifferent = (key: string) =>
    setEditing((prev) => {
      const next = { ...prev }
      delete next[key]
      return next
    })

  const saveDifferent = async (c: SkuConflict) => {
    const values = editing[c.key] ?? {}
    const changed = c.variants.filter((v) => (values[v.variantId] ?? v.sku).trim() !== v.sku)
    if (!changed.length) {
      setRowErrors((prev) => ({ ...prev, [c.key]: t('skuc.different.nothing') }))
      return
    }
    const finals = c.variants.map((v) => norm(values[v.variantId] ?? v.sku))
    if (new Set(finals).size !== finals.length || finals.some((s) => !s)) {
      setRowErrors((prev) => ({ ...prev, [c.key]: t('skuc.different.duplicate') }))
      return
    }
    setBusyKey(c.key)
    try {
      const res = await resolveSkuConflictDifferent(token, {
        items: changed.map((v) => ({ variantId: v.variantId, sku: (values[v.variantId] ?? v.sku).trim() })),
        pushToChannel: Boolean(push[c.key]),
      })
      toast.success(
        res.pushed > 0
          ? t('skuc.different.donePushed', { count: res.updated, pushed: res.pushed })
          : t('skuc.different.done', { count: res.updated }),
      )
      if (res.pushFailed.length) {
        toast.error(
          t('skuc.different.pushFailed', {
            count: res.pushFailed.length,
            shops: [...new Set(res.pushFailed.map((f) => f.connectionName))].join(', '),
          }),
        )
      }
      cancelDifferent(c.key)
      await load()
      onChanged()
    } catch (err) {
      fail(c.key, err)
    } finally {
      setBusyKey(null)
    }
  }

  const openSame = (c: SkuConflict) => {
    // Pre-fill: the cheapest item is the base (price ≈ N × base is the usual shape of an offer).
    const base = [...c.variants].sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity))[0]!
    setSame(c)
    setBaseId(base.variantId)
    setCounts(Object.fromEntries(c.variants.map((v) => [v.variantId, suggestN(v, base)])))
    setMerge(true)
  }

  const changeBase = (c: SkuConflict, id: string) => {
    const base = c.variants.find((v) => v.variantId === id)!
    setBaseId(id)
    setCounts(Object.fromEntries(c.variants.map((v) => [v.variantId, suggestN(v, base)])))
  }

  const validN = (raw: string) => {
    const n = Number(raw)
    return Number.isInteger(n) && n >= 1 && n <= MAX_N
  }
  const sameOthers = same ? same.variants.filter((v) => v.variantId !== baseId) : []
  const sameValid = sameOthers.length > 0 && sameOthers.every((v) => validN(counts[v.variantId] ?? ''))

  const confirmSame = async () => {
    if (!same || !sameValid) return
    setBusyKey(same.key)
    try {
      const res = await resolveSkuConflictSame(token, {
        offers: sameOthers.map((v) => ({ variantId: v.variantId, baseVariantId: baseId, qty: Number(counts[v.variantId]) })),
        mergeStock: merge,
        multiplyByQuantity: true,
      })
      toast.success(t('skuc.same.done', { count: res.converted }))
      setSame(null)
      await load()
      onChanged()
    } catch (err) {
      fail(same.key, err)
    } finally {
      setBusyKey(null)
    }
  }

  const total = rows?.length ?? 0

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="mb-3 shrink-0">
        <h1 className={cn('text-[14px] font-semibold leading-none', dt.primary)}>{t('skuc.title')}</h1>
        <p className={cn('mt-1 text-[12px]', dt.secondary)}>{t('skuc.subtitle')}</p>
        {rows && total > 0 ? (
          <p className={cn('mt-1 text-[12px]', dt.secondary, dt.nums)}>{t('skuc.summary', { count: total })}</p>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-auto">
        {rows == null && !loadError ? (
          <SkuConflictsSkeleton />
        ) : loadError ? (
          <p className="p-4 text-[13px] text-red-600">{loadError}</p>
        ) : total === 0 ? (
          <div className={cn('rounded-xl border p-6', dt.headerLine, dt.surface)}>
            <EmptyState icon={ShieldCheck} title={t('skuc.empty.title')} description={t('skuc.empty.body')} size="compact" className="mx-auto max-w-xl" />
          </div>
        ) : (
          (rows ?? []).map((c) => {
            const values = editing[c.key]
            const busy = busyKey === c.key
            const canPush = c.variants.some((v) => v.channels.some((ch) => ch.canPushSku))
            const error = rowErrors[c.key]
            return (
              <article key={c.key} className={cn('rounded-xl border', dt.headerLine, dt.surface)}>
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 px-4 py-3 dark:border-white/[0.06]">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="rounded-md bg-neutral-100 px-2 py-0.5 font-mono text-[12px] font-medium text-neutral-800 dark:bg-white/10 dark:text-neutral-100">
                      {c.sku}
                    </span>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="inline-flex rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                          {t(`skuc.kind.${c.kind}` as MessageKey)}
                        </span>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-xs">{t(`skuc.kindTip.${c.kind}` as MessageKey)}</TooltipContent>
                    </Tooltip>
                    <span className={cn('text-[12px]', dt.secondary, dt.nums)}>{t('skuc.variantsCount', { count: c.variants.length })}</span>
                  </div>
                  {canManage && !values ? (
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => openSame(c)}>
                        {t('skuc.same')}
                      </Button>
                      <Button type="button" size="sm" disabled={busy} onClick={() => startDifferent(c)}>
                        {t('skuc.different')}
                      </Button>
                    </div>
                  ) : null}
                </header>

                <ul className="divide-y divide-neutral-100 dark:divide-white/[0.06]">
                  {c.variants.map((v) => (
                    <li key={v.variantId} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      {v.imageUrl ? (
                        <img src={v.imageUrl} alt="" className="size-11 shrink-0 rounded-lg object-cover" loading="lazy" />
                      ) : (
                        <span
                          role="img"
                          aria-label={t('skuc.noPhoto')}
                          className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-400 dark:bg-white/10"
                        >
                          <ImageOff className="size-4" />
                        </span>
                      )}
                      <div className="min-w-0 flex-1 basis-56">
                        <Button
                          type="button"
                          variant="link"
                          size="sm"
                          title={t('skuc.openProduct')}
                          onClick={() => navigate(`/app/products/${v.productId}`)}
                          className={cn('h-auto max-w-full justify-start truncate p-0 text-[13px] font-medium', dt.primary)}
                        >
                          {v.productTitle}
                        </Button>
                        <span className={cn('block truncate text-[12px]', dt.secondary)}>{v.variantTitle}</span>
                        {v.channels.length ? (
                          <span className="mt-1 flex flex-wrap gap-1">
                            {v.channels.map((ch) => (
                              <span
                                key={`${ch.connectionId}:${ch.externalVariantId}`}
                                className="inline-flex rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11px] text-neutral-600 dark:bg-white/10 dark:text-neutral-300"
                              >
                                {ch.connectionName}
                              </span>
                            ))}
                          </span>
                        ) : null}
                      </div>
                      <div className="w-24 shrink-0 text-[12px]">
                        <span className={cn('block', dt.secondary)}>{t('skuc.price')}</span>
                        <span className={cn(dt.primary, dt.nums)}>{v.price == null ? '—' : formatMoney(v.price)}</span>
                      </div>
                      <div className="w-36 shrink-0 text-[12px]">
                        <span className={cn('block', dt.secondary)}>{t('skuc.stock')}</span>
                        <span className={cn(dt.primary, dt.nums)}>{t('skuc.stockValue', { onHand: v.onHand, available: v.available })}</span>
                      </div>
                      {values ? (
                        <Input
                          value={values[v.variantId] ?? v.sku}
                          onChange={(e) =>
                            setEditing((prev) => ({ ...prev, [c.key]: { ...prev[c.key], [v.variantId]: e.target.value } }))
                          }
                          aria-label={t('skuc.different.skuLabel')}
                          disabled={busy}
                          className="h-8 w-44 font-mono text-[13px]"
                        />
                      ) : null}
                    </li>
                  ))}
                </ul>

                {values ? (
                  <footer className="space-y-2 border-t border-neutral-100 px-4 py-3 dark:border-white/[0.06]">
                    <p className={cn('text-[12px]', dt.secondary)}>{t('skuc.different.body')}</p>
                    {canPush ? (
                      <label className="flex items-start gap-2 text-[12px]">
                        <Checkbox
                          checked={Boolean(push[c.key])}
                          onCheckedChange={(on) => setPush((prev) => ({ ...prev, [c.key]: Boolean(on) }))}
                          disabled={busy}
                          aria-label={t('skuc.different.push')}
                        />
                        <span>
                          <span className={dt.primary}>{t('skuc.different.push')}</span>
                          <span className={cn('block', dt.secondary)}>{t('skuc.different.pushHint')}</span>
                        </span>
                      </label>
                    ) : null}
                    {error ? <p className="text-[12px] text-red-600 dark:text-red-400">{error}</p> : null}
                    <div className="flex items-center justify-end gap-2">
                      <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => cancelDifferent(c.key)}>
                        {t('skuc.different.cancel')}
                      </Button>
                      <Button type="button" size="sm" loading={busy} onClick={() => void saveDifferent(c)}>
                        {t('skuc.different.save')}
                      </Button>
                    </div>
                  </footer>
                ) : error ? (
                  <p className="border-t border-neutral-100 px-4 py-2 text-[12px] text-red-600 dark:border-white/[0.06] dark:text-red-400">{error}</p>
                ) : null}
              </article>
            )
          })
        )}
      </div>

      <Dialog open={same != null} onOpenChange={(next) => !next && busyKey == null && setSame(null)}>
        <DialogContent className="max-w-lg bg-surface-2">
          <div className="min-h-0 space-y-3 overflow-y-auto p-4">
            <DialogTitle className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100">
              {t('skuc.same.title')}
            </DialogTitle>
            <DialogDescription className="text-[12px] leading-relaxed text-neutral-500">{t('skuc.same.body')}</DialogDescription>
            {same ? (
              <>
                <div className="space-y-1">
                  <span className={cn('block text-[12px] font-medium', dt.primary)}>{t('skuc.same.base')}</span>
                  <FilterSelect
                    className="h-8 w-full rounded-lg border border-neutral-200 bg-white px-2.5 text-[13px] dark:border-white/10 dark:bg-white/[0.04]"
                    value={baseId}
                    onValueChange={(id) => changeBase(same, id)}
                    aria-label={t('skuc.same.base')}
                  >
                    {same.variants.map((v) => (
                      <FilterSelectItem key={v.variantId} value={v.variantId}>
                        {v.productTitle} · {v.variantTitle}
                      </FilterSelectItem>
                    ))}
                  </FilterSelect>
                </div>
                <ul className="space-y-2">
                  {sameOthers.map((v) => {
                    const raw = counts[v.variantId] ?? ''
                    return (
                      <li key={v.variantId} className="flex items-center justify-between gap-3">
                        <span className={cn('min-w-0 flex-1 truncate text-[13px]', dt.primary)}>
                          {t('skuc.same.offerOf', { title: `${v.productTitle} · ${v.variantTitle}` })}
                        </span>
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={MAX_N}
                          value={raw}
                          onChange={(e) => setCounts((prev) => ({ ...prev, [v.variantId]: e.target.value }))}
                          aria-label={t('skuc.same.n')}
                          aria-invalid={!validN(raw)}
                          className={cn('h-8 w-20 text-[13px]', dt.nums)}
                        />
                      </li>
                    )
                  })}
                </ul>
                {!sameValid ? <p className="text-[12px] text-red-600">{t('skuc.same.invalid', { max: MAX_N })}</p> : null}
                <label className="flex items-start gap-2 text-[12px]">
                  <Checkbox checked={merge} onCheckedChange={(on) => setMerge(Boolean(on))} aria-label={t('skuc.same.merge')} />
                  <span className={dt.primary}>{t('skuc.same.merge')}</span>
                </label>
                {rowErrors[same.key] ? <p className="text-[12px] text-red-600">{rowErrors[same.key]}</p> : null}
              </>
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setSame(null)} disabled={busyKey != null}>
              {t('skuc.different.cancel')}
            </Button>
            <Button type="button" onClick={() => void confirmSame()} loading={busyKey != null} disabled={!sameValid}>
              {t('skuc.same.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
