import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Info, PackageCheck } from 'lucide-react'
import { EmptyState, FilterSelect, FilterSelectItem, SkeletonTable, toast } from '@afterlead/ui'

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
import { apiMessageText } from '@/lib/api-text'
import {
  confirmOfferCandidates,
  fetchOfferCandidates,
  ignoreOfferCandidates,
  resetIgnoredOfferCandidates,
  type OfferCandidateItem,
  type OfferCandidateRow,
  type OfferCandidates,
} from '@/lib/inventory-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const MAX_N = 50

type Row = { item: OfferCandidateItem; product: OfferCandidateRow }
type Edit = { baseId?: string; n?: string }

const validN = (raw: string) => {
  const n = Number(raw)
  return Number.isInteger(n) && n >= 1 && n <= MAX_N
}

/**
 * Catalog › Offres de quantité: every candidate variant (SKU rules) with its pre-filled base, N and source.
 * Nothing is converted until the merchant confirms; unconfirmed rows stay normal products; "Ignorer" is remembered.
 */
export function QuantityOffersReviewPage({
  token,
  canManage,
  onChanged,
}: {
  token: string
  canManage: boolean
  /** Candidates or products changed: the tab badge and the catalog reload. */
  onChanged: () => void
}) {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const [data, setData] = useState<OfferCandidates | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [edits, setEdits] = useState<Record<string, Edit>>({})
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [initialized, setInitialized] = useState(false)
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({})
  const [confirming, setConfirming] = useState<Row[] | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetchOfferCandidates(token)
      setData(res)
      setLoadError(null)
      const rows = res.items.flatMap((p) => p.items)
      setSelected((prev) =>
        initialized
          ? new Set([...prev].filter((id) => rows.some((r) => r.variantId === id)))
          : new Set(rows.filter((r) => r.status === 'ready' && !r.blocked).map((r) => r.variantId)),
      )
      setInitialized(true)
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t('qcand.loadError'))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, initialized])

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const rows: Row[] = useMemo(
    () => (data?.items ?? []).flatMap((product) => product.items.map((item) => ({ item, product }))),
    [data],
  )
  const baseOf = (r: Row) => edits[r.item.variantId]?.baseId ?? r.item.baseVariantId
  const nRaw = (r: Row) => edits[r.item.variantId]?.n ?? String(r.item.n)
  const patch = (id: string, p: Edit) => setEdits((prev) => ({ ...prev, [id]: { ...prev[id], ...p } }))
  const confirmable = (r: Row) => !r.item.blocked && validN(nRaw(r))
  const readyRows = rows.filter((r) => r.item.status === 'ready' && confirmable(r))
  const selectedRows = rows.filter((r) => selected.has(r.item.variantId) && confirmable(r))
  const reviewCount = rows.filter((r) => r.item.status === 'review').length
  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  const allSelected = rows.length > 0 && rows.filter((r) => !r.item.blocked).every((r) => selected.has(r.item.variantId))

  const mergedUnits = (list: Row[]) => list.reduce((sum, r) => sum + r.item.offerUnits * (Number(nRaw(r)) || 0), 0)

  async function ignoreRow(r: Row) {
    setBusy(true)
    try {
      await ignoreOfferCandidates(token, [r.item.variantId])
      toast.success(t('qcand.ignored'))
      await load()
      onChanged()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('qcand.error'))
    } finally {
      setBusy(false)
    }
  }

  async function resetIgnored() {
    setBusy(true)
    try {
      const res = await resetIgnoredOfferCandidates(token)
      toast.success(t('qcand.resetDone', { count: res.restored }))
      setInitialized(false)
      await load()
      onChanged()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('qcand.error'))
    } finally {
      setBusy(false)
    }
  }

  async function confirm() {
    if (!confirming?.length) return
    setBusy(true)
    setRowErrors({})
    try {
      const byProduct = new Map<string, Array<{ variantId: string; baseVariantId: string; n: number }>>()
      for (const r of confirming) {
        const list = byProduct.get(r.product.productId) ?? []
        list.push({ variantId: r.item.variantId, baseVariantId: baseOf(r), n: Number(nRaw(r)) })
        byProduct.set(r.product.productId, list)
      }
      const res = await confirmOfferCandidates(
        token,
        [...byProduct.entries()].map(([productId, offers]) => ({ productId, offers })),
      )
      const merged = res.converted.reduce((sum, c) => sum + c.mergedUnits, 0)
      if (res.converted.length) {
        toast.success(
          merged > 0
            ? t('qcand.doneMerged', { count: res.converted.length, units: merged })
            : t('qcand.done', { count: res.converted.length }),
        )
      }
      if (res.mergeSkipped) toast.info(t('qcand.mergeSkipped'))
      if (res.failed.length) {
        setRowErrors(
          Object.fromEntries(
            res.failed.map((f) => [
              f.productId,
              apiMessageText({ message: f.reason, messageCode: f.reasonCode, messageParams: f.reasonParams }, locale, t) || f.reason,
            ]),
          ),
        )
        toast.error(t('qcand.partial', { count: res.failed.length }))
      }
      setConfirming(null)
      await load()
      onChanged()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('qcand.error'))
    } finally {
      setBusy(false)
    }
  }

  const loading = data == null && loadError == null

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="mb-3 flex shrink-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className={cn('flex items-center gap-1.5 text-[14px] font-semibold leading-none', dt.primary)}>
            {t('qcand.title')}
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label={t('qcand.helpLabel')}
                  className="inline-flex size-5 items-center justify-center rounded-full text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                >
                  <Info className="size-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent className="max-w-xs">{t('qcand.help')}</TooltipContent>
            </Tooltip>
          </h1>
          <p className={cn('mt-1 text-[12px]', dt.secondary)}>{t('qcand.subtitle')}</p>
          {data && rows.length ? (
            <p className={cn('mt-1 text-[12px]', dt.secondary, dt.nums)}>
              {t('qcand.summary', { total: rows.length, review: reviewCount })}
            </p>
          ) : null}
        </div>
        {canManage && data ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {data.ignored > 0 ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void resetIgnored()}
                className={cn('text-[12px] font-medium underline-offset-2 hover:underline', dt.secondary)}
              >
                {t('qcand.resetIgnored', { count: data.ignored })}
              </button>
            ) : null}
            {rows.length ? (
              <>
                <Button type="button" size="sm" variant="secondary" disabled={busy || readyRows.length === 0} onClick={() => setConfirming(readyRows)}>
                  {t('qcand.confirmAll', { count: readyRows.length })}
                </Button>
                <Button type="button" size="sm" disabled={busy || selectedRows.length === 0} onClick={() => setConfirming(selectedRows)}>
                  {t('qcand.confirmSelected', { count: selectedRows.length })}
                </Button>
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className={cn('min-h-0 flex-1 overflow-auto rounded-xl border', dt.headerLine, dt.surface)}>
        {loading ? (
          <div className="p-3">
            <SkeletonTable rows={6} columns={6} />
          </div>
        ) : loadError ? (
          <p className="p-4 text-[13px] text-red-600">{loadError}</p>
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState icon={PackageCheck} title={t('qcand.empty.title')} description={t('qcand.empty.body')} size="compact" className="mx-auto max-w-xl" />
            <p className={cn('mx-auto mt-3 max-w-xl text-center text-[12px]', dt.secondary)}>{t('qcand.help')}</p>
          </div>
        ) : (
          <table className="w-full min-w-[860px] text-start text-[13px]">
            <thead className="sticky top-0 z-10 border-b border-neutral-200 bg-[#fafafa] text-[11px] font-medium uppercase tracking-wide text-neutral-500 dark:border-white/[0.08] dark:bg-[#141414]">
              <tr>
                <th className="w-10 px-3 py-2.5">
                  {canManage ? (
                    <Checkbox
                      checked={allSelected}
                      onCheckedChange={(v) =>
                        setSelected(v ? new Set(rows.filter((r) => !r.item.blocked).map((r) => r.item.variantId)) : new Set())
                      }
                      aria-label={t('qcand.selectAllRows')}
                    />
                  ) : null}
                </th>
                <th className="px-3 py-2.5 text-start">{t('qcand.col.product')}</th>
                <th className="px-3 py-2.5 text-start">{t('qcand.col.base')}</th>
                <th className="w-20 px-3 py-2.5 text-start">{t('qcand.col.n')}</th>
                <th className="px-3 py-2.5 text-start">{t('qcand.col.source')}</th>
                <th className="px-3 py-2.5 text-start">{t('qcand.col.stock')}</th>
                <th className="px-3 py-2.5 text-start">{t('qcand.col.check')}</th>
                <th className="w-24 px-3 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-white/[0.06]">
              {rows.map((r) => {
                const id = r.item.variantId
                const n = nRaw(r)
                const nOk = validN(n)
                const base = baseOf(r)
                const baseOptions = r.product.baseOptions.filter((o) => o.id !== id)
                const error = rowErrors[r.product.productId]
                return (
                  <tr key={id} className={cn(r.item.blocked && 'opacity-70')}>
                    <td className="px-3 py-2.5 align-top">
                      {canManage ? (
                        <Checkbox
                          checked={selected.has(id) && !r.item.blocked}
                          disabled={r.item.blocked}
                          onCheckedChange={(v) => toggle(id, Boolean(v))}
                          aria-label={t('qcand.selectRow', { title: `${r.product.productTitle} ${r.item.variantTitle}` })}
                        />
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5 align-top">
                      <button
                        type="button"
                        onClick={() => navigate(`/app/products/${r.product.productId}`)}
                        title={t('qcand.openProduct')}
                        className={cn('block max-w-[240px] truncate text-start font-medium underline-offset-2 hover:underline', dt.primary)}
                      >
                        {r.product.productTitle}
                      </button>
                      <span className={cn('block max-w-[240px] truncate text-[12px]', dt.secondary)}>
                        {r.item.variantTitle}
                        {r.item.sku ? ` · ${r.item.sku}` : ''}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 align-top">
                      {canManage && baseOptions.length > 1 ? (
                        <FilterSelect
                          className="h-8 max-w-[220px] rounded-lg border border-neutral-200 bg-white px-2.5 text-[13px] dark:border-white/10 dark:bg-white/[0.04]"
                          value={base}
                          onValueChange={(next) => patch(id, { baseId: next })}
                          aria-label={t('qcand.baseLabel')}
                        >
                          {baseOptions.map((o) => (
                            <FilterSelectItem key={o.id} value={o.id}>
                              {o.title}
                              {o.sku ? ` · ${o.sku}` : ''}
                            </FilterSelectItem>
                          ))}
                        </FilterSelect>
                      ) : (
                        <>
                          <span className={cn('block max-w-[220px] truncate', dt.primary)}>{r.item.baseTitle}</span>
                          <span className={cn('block max-w-[220px] truncate text-[12px]', dt.secondary)}>
                            {r.item.baseProductId !== r.product.productId ? `${r.item.baseProductTitle} · ` : ''}
                            {r.item.baseSku ?? ''}
                          </span>
                        </>
                      )}
                    </td>
                    <td className="px-3 py-2.5 align-top">
                      {canManage ? (
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={MAX_N}
                          value={n}
                          onChange={(e) => patch(id, { n: e.target.value })}
                          aria-label={t('qcand.nLabel')}
                          aria-invalid={!nOk}
                          className={cn('h-8 w-16 px-2 text-[13px]', !nOk && 'border-red-400')}
                        />
                      ) : (
                        <span className={dt.nums}>×{n}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 align-top">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="inline-flex rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-700 dark:bg-white/10 dark:text-neutral-200">
                            {t(`qcand.source.${r.item.source}` as MessageKey)}
                          </span>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-xs">{t(`qcand.sourceTip.${r.item.source}` as MessageKey)}</TooltipContent>
                      </Tooltip>
                    </td>
                    <td className={cn('px-3 py-2.5 align-top', dt.nums)} title={t('qcand.mergeTip')}>
                      {r.item.offerUnits > 0 && nOk ? t('qcand.mergeUnits', { units: r.item.offerUnits * Number(n) }) : '—'}
                    </td>
                    <td className="px-3 py-2.5 align-top">
                      <span
                        className={cn(
                          'inline-flex rounded-md px-1.5 py-0.5 text-[11px] font-medium',
                          r.item.status === 'ready'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
                        )}
                      >
                        {t(`qcand.status.${r.item.status}` as MessageKey)}
                      </span>
                      {r.item.reason ? (
                        <span className="mt-0.5 block text-[11px] text-amber-700 dark:text-amber-300">
                          {t(`qcand.reason.${r.item.reason}` as MessageKey, { ratio: r.item.ratio ?? '' })}
                        </span>
                      ) : null}
                      {r.item.blocked ? <span className="mt-0.5 block text-[11px] text-amber-700 dark:text-amber-300">{t('qcand.blocked')}</span> : null}
                      {error ? <span className="mt-0.5 block text-[11px] text-red-600 dark:text-red-400">{t('qcand.rowError', { reason: error })}</span> : null}
                    </td>
                    <td className="px-3 py-2.5 text-end align-top">
                      {canManage ? (
                        <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => void ignoreRow(r)}>
                          {t('qcand.ignore')}
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      <Dialog open={confirming != null} onOpenChange={(next) => !next && !busy && setConfirming(null)}>
        <DialogContent className="max-w-lg bg-surface-2">
          <div className="min-h-0 overflow-y-auto p-4">
            <DialogTitle className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100">
              {t('qcand.confirm.title', { count: confirming?.length ?? 0 })}
            </DialogTitle>
            <DialogDescription className="mt-1 text-[12px] leading-relaxed text-neutral-500">{t('qcand.confirm.body')}</DialogDescription>
            <p className="mt-3 text-[12px] font-medium text-neutral-800 dark:text-neutral-200">
              {confirming && mergedUnits(confirming) > 0
                ? t('qcand.confirm.merge', { units: mergedUnits(confirming) })
                : t('qcand.confirm.noMerge')}
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setConfirming(null)} disabled={busy}>
              {t('qcand.confirm.cancel')}
            </Button>
            <Button type="button" onClick={() => void confirm()} loading={busy}>
              {t('qcand.confirm.ok')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
