import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Layers } from 'lucide-react'
import { SkeletonTable, toast } from '@afterlead/ui'

import { Button } from '@/components/ui/button'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldHelp,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import {
  applyQuantityOffers,
  fetchQuantityOffers,
  removeQuantityOffer,
  type QuantityOffersOverview,
} from '@/lib/inventory-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

type Row = { offer: boolean; baseId: string; qty: string }

/** Setup helper: mark variants as « Offre ×N » of a base variant, optionally merging their stock. */
export function QuantityOffersDialog({
  open,
  onClose,
  token,
  productId,
  onApplied,
}: {
  open: boolean
  onClose: () => void
  token: string
  productId: string
  onApplied: () => void | Promise<void>
}) {
  const { t } = useI18n()
  const [overview, setOverview] = useState<QuantityOffersOverview | null>(null)
  const [rows, setRows] = useState<Record<string, Row>>({})
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // null = untouched: merging is the default whenever a variant that becomes (or is) an offer holds stock.
  const [mergeChoice, setMergeChoice] = useState<boolean | null>(null)
  const [multiply, setMultiply] = useState(true)
  const [initialRows, setInitialRows] = useState('')
  const [confirmClose, setConfirmClose] = useState(false)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    setError(null)
    setMergeChoice(null)
    setMultiply(true)
    setConfirmClose(false)
    void fetchQuantityOffers(token, productId)
      .then((res) => {
        if (cancelled) return
        setOverview(res)
        const proposed = new Map(res.proposal.items.map((i) => [i.variantId, i]))
        const next: Record<string, Row> = {}
        for (const v of res.variants) {
          if (v.isPack) continue
          if (v.isQuantityOffer && v.baseVariantId && v.qty) {
            next[v.id] = { offer: true, baseId: v.baseVariantId, qty: String(v.qty) }
            continue
          }
          const p = proposed.get(v.id)
          next[v.id] =
            p?.role === 'offer' && p.baseVariantId && p.qty
              ? { offer: true, baseId: p.baseVariantId, qty: String(p.qty) }
              : { offer: false, baseId: '', qty: '' }
        }
        setRows(next)
        setInitialRows(JSON.stringify(next))
      })
      .catch((err: Error) => !cancelled && setError(err.message || t('qoffers.loadError')))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, token, productId])

  const variants = useMemo(() => (overview?.variants ?? []).filter((v) => !v.isPack), [overview])
  const externalBases = overview?.externalBases ?? []
  const titleOf = (id: string) =>
    variants.find((v) => v.id === id)?.title ?? externalBases.find((b) => b.id === id)?.title ?? id
  const patchRow = (id: string, patch: Partial<Row>) =>
    setRows((prev) => ({ ...prev, [id]: { ...prev[id]!, ...patch } }))

  function toggleOffer(id: string, on: boolean) {
    const row = rows[id]
    if (!row) return
    if (!on) return patchRow(id, { offer: false })
    const firstBase = variants.find((v) => v.id !== id && !rows[v.id]?.offer)
    patchRow(id, { offer: true, baseId: row.baseId || firstBase?.id || '', qty: row.qty || '2' })
  }

  const offerEntries = variants.filter((v) => rows[v.id]?.offer)
  // Stock sitting on variants that are about to become offers, or on offers saved earlier without merging.
  const mergeable = offerEntries.filter((v) => v.sellable > 0)
  const mergeOn = mergeable.length > 0 && (mergeChoice ?? true)
  const dirty = !loading && overview != null && JSON.stringify(rows) !== initialRows
  const strandedUnits = mergeable.reduce((sum, v) => sum + v.sellable, 0)

  /** Cancel / ✕ / outside click / Esc: never lose edits silently. */
  function requestClose() {
    if (busy) return
    if (dirty) return setConfirmClose(true)
    onClose()
  }
  const mergeLines = mergeable.map((v) => {
    const r = rows[v.id]!
    const n = Math.trunc(Number(r.qty)) || 0
    const units = v.sellable
    return { id: v.id, title: v.title, units, added: multiply ? units * n : units, base: titleOf(r.baseId) }
  })

  async function submit() {
    if (!overview) return
    const max = overview.maxQuantity
    const offers = offerEntries.map((v) => {
      const r = rows[v.id]!
      return { variantId: v.id, baseVariantId: r.baseId, qty: Math.trunc(Number(r.qty)) }
    })
    const invalid = offers.some(
      (o) =>
        !o.baseVariantId ||
        o.baseVariantId === o.variantId ||
        rows[o.baseVariantId]?.offer ||
        !Number.isFinite(o.qty) ||
        o.qty < 1 ||
        o.qty > max,
    )
    if (invalid) return setError(t('qoffers.error.invalid', { max }))
    const reverted = variants.filter((v) => v.isQuantityOffer && !rows[v.id]?.offer)
    if (!offers.length && !reverted.length) return setError(t('qoffers.error.nothing'))
    setBusy(true)
    setError(null)
    try {
      for (const v of reverted) await removeQuantityOffer(token, v.id)
      if (offers.length) {
        const res = await applyQuantityOffers(token, productId, {
          offers,
          mergeStock: mergeOn,
          multiplyByQuantity: multiply,
        })
        const added = res.merged.reduce((s, m) => s + m.baseUnitsAdded, 0)
        toast.success(t('qoffers.applied'))
        if (added > 0) toast.success(t('qoffers.mergedToast', { count: added }))
      } else {
        toast.success(t('qoffers.removed'))
      }
      await onApplied()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('qoffers.loadError'))
    } finally {
      setBusy(false)
    }
  }

  const openOrders = overview?.openOrders ?? []

  return (
    <>
    <Modal open={open} onOpenChange={(next) => !next && requestClose()}>
      <ModalContent size="lg">
        <ModalHeader
          icon={<Layers className="size-4" strokeWidth={2} />}
          title={t('qoffers.title')}
          onClose={requestClose}
        />
        <ModalBody>
          <p className="text-[13px] leading-relaxed text-neutral-500">{t('qoffers.subtitle')}</p>

          {loading || !overview ? (
            <div className="mt-4">
              {error ? <p className="text-[12px] text-red-600">{error}</p> : <SkeletonTable rows={4} columns={4} />}
            </div>
          ) : (
            <>
              <p className="mt-3 text-[12px] text-neutral-600 dark:text-neutral-300">
                {overview.proposal.detected ? t('qoffers.detected') : t('qoffers.notDetected')}
              </p>

              <div className="mt-3 overflow-x-auto rounded-xl border border-neutral-200 dark:border-white/[0.08]">
                <table className="w-full min-w-[620px] text-left text-[13px]">
                  <thead className="border-b border-neutral-200 bg-[#fafafa] text-[11px] font-medium uppercase tracking-wide text-neutral-500 dark:border-white/[0.08] dark:bg-white/[0.03]">
                    <tr>
                      <th className="px-3 py-2.5">{t('qoffers.col.variant')}</th>
                      <th className="px-3 py-2.5">{t('qoffers.col.stock')}</th>
                      <th className="px-3 py-2.5">{t('qoffers.col.offer')}</th>
                      <th className="px-3 py-2.5">{t('qoffers.col.base')}</th>
                      <th className="px-3 py-2.5">{t('qoffers.col.qty')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {variants.map((v) => {
                      const r = rows[v.id]
                      if (!r) return null
                      return (
                        <tr key={v.id} className="border-t border-neutral-100 align-top dark:border-white/[0.06]">
                          <td className="px-3 py-2.5 font-medium">
                            {v.title}
                            {v.sku ? <div className="text-[11px] font-normal text-neutral-500">{v.sku}</div> : null}
                          </td>
                          <td className="px-3 py-2.5 tabular-nums">
                            {v.isQuantityOffer ? (
                              v.sellable > 0 ? (
                                <span className="text-amber-700 dark:text-amber-300">
                                  {t('qoffers.orphanStock', { units: v.sellable })}
                                </span>
                              ) : (
                                t('qoffers.noOwnStock')
                              )
                            ) : (
                              v.sellable
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <Switch
                              checked={r.offer}
                              disabled={busy}
                              onCheckedChange={(on) => toggleOffer(v.id, on)}
                              aria-label={t('qoffers.offerSwitch')}
                            />
                          </td>
                          {r.offer ? (
                            <>
                              <td className="px-3 py-2.5">
                                <Select
                                  value={r.baseId || undefined}
                                  onValueChange={(next) => patchRow(v.id, { baseId: next })}
                                >
                                  <SelectTrigger className="h-9 w-full max-w-[220px]">
                                    <SelectValue placeholder={t('qoffers.pickBase')} />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {variants
                                      .filter((b) => b.id !== v.id && !rows[b.id]?.offer)
                                      .map((b) => (
                                        <SelectItem key={b.id} value={b.id}>
                                          {b.title}
                                        </SelectItem>
                                      ))}
                                    {externalBases.map((b) => (
                                      <SelectItem key={b.id} value={b.id}>
                                        {b.title} · {b.productTitle}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </td>
                              <td className="px-3 py-2.5">
                                <Input
                                  type="number"
                                  inputMode="numeric"
                                  min={1}
                                  max={overview.maxQuantity}
                                  step={1}
                                  className="h-9 w-20"
                                  aria-label={t('qoffers.col.qty')}
                                  value={r.qty}
                                  disabled={busy}
                                  onChange={(e) => patchRow(v.id, { qty: e.target.value })}
                                />
                              </td>
                            </>
                          ) : (
                            <td className="px-3 py-2.5 text-neutral-500" colSpan={2}>
                              {t('qoffers.stockItem')}
                            </td>
                          )}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {overview.parcelOnly && offerEntries.length > 0 ? (
                <p className="mt-3 rounded-xl border border-neutral-200 p-3 text-[12px] leading-relaxed text-neutral-500 dark:border-white/[0.08]">
                  {t('qoffers.parcel.help')}
                </p>
              ) : null}

              {mergeable.length > 0 ? (
                <div className="mt-3 space-y-2 rounded-xl border border-neutral-200 p-3 dark:border-white/[0.08]">
                  <label className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold">{t('qoffers.merge.title')}</span>
                      <span className="mt-0.5 block text-[12px] leading-relaxed text-neutral-500">
                        {t('qoffers.merge.help')}
                      </span>
                    </span>
                    <Switch checked={mergeOn} disabled={busy} onCheckedChange={setMergeChoice} />
                  </label>
                  {!mergeOn ? (
                    <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                      {t('qoffers.merge.keepWarn', {
                        units: strandedUnits,
                        title: mergeable.map((v) => v.title).join(', '),
                      })}
                    </p>
                  ) : null}
                  {mergeOn ? (
                    <>
                      <div className="flex flex-wrap gap-2">
                        {([true, false] as const).map((m) => (
                          <button
                            key={String(m)}
                            type="button"
                            disabled={busy}
                            onClick={() => setMultiply(m)}
                            className={cn(
                              'rounded-lg border px-2.5 py-1.5 text-[12px]',
                              multiply === m
                                ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900'
                                : 'border-neutral-200 text-neutral-700 dark:border-white/10 dark:text-neutral-300',
                            )}
                          >
                            {m ? t('qoffers.merge.multiply') : t('qoffers.merge.asIs')}
                          </button>
                        ))}
                      </div>
                      <ul className="space-y-0.5 text-[12px] text-neutral-700 dark:text-neutral-300">
                        {mergeLines.map((l) => (
                          <li key={l.id}>
                            {t('qoffers.merge.line', { title: l.title, units: l.units, added: l.added, base: l.base })}
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : null}
                </div>
              ) : null}

              {openOrders.length > 0 ? (
                <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                  {t('qoffers.openOrders', {
                    count: openOrders.length,
                    numbers: openOrders
                      .slice(0, 5)
                      .map((o) => o.externalNumber ?? o.id.slice(-6))
                      .join(', '),
                  })}
                </p>
              ) : null}
              {error ? <ModalFieldHelp error>{error}</ModalFieldHelp> : null}
            </>
          )}
        </ModalBody>
        <ModalFooter
          cancelLabel={t('qoffers.cancel')}
          onCancel={requestClose}
          confirmLabel={t('qoffers.apply')}
          confirmDisabled={loading || !overview}
          confirmLoading={busy}
          onConfirm={() => void submit()}
        />
      </ModalContent>
    </Modal>
    <Modal open={open && confirmClose} onOpenChange={(next) => !next && setConfirmClose(false)}>
      <ModalContent size="sm">
        <ModalHeader
          icon={<AlertTriangle className="size-4" strokeWidth={2.25} />}
          tone="danger"
          title={t('qoffers.unsaved.title')}
          onClose={() => setConfirmClose(false)}
        />
        <ModalBody>
          <p className="text-[13px] leading-relaxed text-neutral-500">{t('qoffers.unsaved.body')}</p>
        </ModalBody>
        <ModalFooter>
          <Button type="button" variant="ghost" onClick={() => setConfirmClose(false)} disabled={busy}>
            {t('qoffers.unsaved.keep')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setConfirmClose(false)
              onClose()
            }}
            disabled={busy}
          >
            {t('qoffers.unsaved.discard')}
          </Button>
          <Button
            type="button"
            loading={busy}
            onClick={() => {
              setConfirmClose(false)
              void submit()
            }}
          >
            {t('qoffers.apply')}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
    </>
  )
}
