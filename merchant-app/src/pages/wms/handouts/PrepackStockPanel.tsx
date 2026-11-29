import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { MoreHorizontal, PackageOpen } from 'lucide-react'
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  toast,
} from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { TablePageSkeleton } from '@/components/skeletons/page-skeletons'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import {
  clearLabelsToRemove,
  HANDOUT_DAMAGE_REASONS,
  unpackParcels,
  type HandoutDamageReason,
  type PrepackStockItem,
} from '@/lib/wms-handout-api'

import { usePrepackStock } from './handout-queries'
import { ErrorNote, Field, QtyInput } from './handout-ui'
import { bagKindLabel, control, errText } from './handout-utils'
import { useLocationsOff, useReturnLocations } from './use-return-locations'

/**
 * Colis prêts: ONE table. A row per product holding ready bags, a column per size (Unité, ×2, ×3… = that product's
 * offers). Cell = free bags (big) + « X réservés » (small); « Défaire » lives in the cell's ⋯ menu.
 */
export function PrepackStockPanel({ warehouseId, canManage }: { warehouseId: string | null; canManage: boolean }) {
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t } = useI18n()
  const { token } = useAuth()
  const q = usePrepackStock(warehouseId)
  const [unpack, setUnpack] = useState<{ cell: PrepackStockItem; product: string } | null>(null)

  async function labelsRemoved(cell: PrepackStockItem) {
    if (!token) return
    try {
      const res = await clearLabelsToRemove(token, { warehouseId: cell.warehouse.id, templateId: cell.template.id })
      toast.success(t('wmsHandout.stock.labelsRemovedDone', { n: res.cleared }))
      if (scope) void qc.invalidateQueries({ queryKey: queryKeys.orders.wmsHandouts(scope) })
    } catch (e) {
      toast.error(errText(e, t('common.error')))
    }
  }

  if (q.isLoading) return <TablePageSkeleton />
  const items = q.data?.items ?? []
  const sum = (k: 'parcels' | 'free' | 'reserved') => items.reduce((n, i) => n + i[k], 0)
  const grouped = groupPrepackStock(items, q.data?.formatSizes ?? [])
  const manyWarehouses = new Set(items.map((i) => i.warehouse.id)).size > 1

  return (
    <div className="flex flex-col gap-3">
      <p
        className="rounded-xl border border-surface-border bg-surface-2 px-3 py-2 text-[13px] text-neutral-600 shadow-card dark:text-neutral-300"
        data-testid="prepack-summary"
      >
        {t('wmsHandout.stock.summary', { total: sum('parcels'), free: sum('free'), reserved: sum('reserved') })}
      </p>
      {items.length === 0 ? (
        <EmptyState icon={PackageOpen} title={t('wmsHandout.stock.empty.title')} description={t('wmsHandout.stock.empty.body')} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-surface-border bg-surface-2 shadow-card">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="text-xs uppercase tracking-[0.04em] text-neutral-500">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t('wmsHandout.stock.col.product')}</th>
                {grouped.sizes.map((size) => (
                  <th key={size} className="px-3 py-2 text-center font-medium">
                    {bagKindLabel(t, size)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grouped.rows.map((row) => (
                <tr key={row.key} className="border-t border-neutral-100 dark:border-white/[0.06]">
                  <td className="px-3 py-2 font-medium">
                    {row.product}
                    {manyWarehouses ? <span className="block text-xs font-normal text-neutral-500">{row.warehouse}</span> : null}
                  </td>
                  {grouped.sizes.map((size) => {
                    const cell = row.cells.get(size)
                    return (
                      <td key={size} className="px-3 py-2 text-center tabular-nums" data-testid={`prepack-cell-${size}`}>
                        {cell ? (
                          <div className="relative inline-flex min-w-12 flex-col items-center">
                            <span className="text-lg font-semibold leading-tight">{cell.free}</span>
                            <span className={cn('text-xs', cell.reserved ? 'text-neutral-600 dark:text-neutral-300' : 'text-neutral-400')}>
                              {t('wmsHandout.stock.cell.reserved', { n: cell.reserved })}
                            </span>
                            {(cell.labelsToRemove ?? 0) > 0 ? (
                              <span
                                className="mt-0.5 rounded-full bg-amber-100 px-1.5 text-[11px] font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                                title={t('wmsHandout.stock.labelsHint')}
                                data-testid={`prepack-labels-${size}`}
                              >
                                {t('wmsHandout.stock.cell.labels', { n: cell.labelsToRemove ?? 0 })}
                              </span>
                            ) : null}
                            {canManage ? (
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    className="absolute -end-7 top-0 text-neutral-500"
                                    aria-label={t('wmsHandout.stock.cellActions')}
                                  >
                                    <MoreHorizontal className="size-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  <DropdownMenuItem
                                    disabled={cell.free <= 0}
                                    onSelect={() => setUnpack({ cell, product: row.product })}
                                  >
                                    {t('wmsHandout.stock.unpack')}
                                  </DropdownMenuItem>
                                  {(cell.labelsToRemove ?? 0) > 0 ? (
                                    <DropdownMenuItem onSelect={() => void labelsRemoved(cell)}>
                                      {t('wmsHandout.stock.labelsRemoved')}
                                    </DropdownMenuItem>
                                  ) : null}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-neutral-300">—</span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <UnpackDialog
        item={unpack}
        onClose={() => setUnpack(null)}
        onDone={() => {
          if (scope) void qc.invalidateQueries({ queryKey: queryKeys.orders.wmsHandouts(scope) })
        }}
      />
    </div>
  )
}

function UnpackDialog(props: { item: UnpackTarget | null; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open={props.item != null} onOpenChange={(v) => !v && !busy && props.onClose()}>
      <DialogContent className="max-w-md bg-surface-2">
        {props.item != null ? (
          <UnpackDialogBody key={`${props.item.cell.warehouse.id}:${props.item.cell.template.id}`} {...props} busy={busy} setBusy={setBusy} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function UnpackDialogBody({
  item,
  onClose,
  onDone,
  busy,
  setBusy,
}: {
  item: UnpackTarget | null
  onClose: () => void
  onDone: () => void
} & { busy: boolean; setBusy: (b: boolean) => void }) {
  const { token } = useAuth()
  const { t } = useI18n()
  const [parcels, setParcels] = useState(1)
  const [toLocationId, setToLocationId] = useState('')
  const [damaged, setDamaged] = useState(false)
  const [reason, setReason] = useState<HandoutDamageReason | ''>('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const locationsOff = useLocationsOff()
  const cell = item?.cell ?? null
  const unitsPerBag = cell ? cell.template.lines.reduce((n, l) => n + l.qty, 0) : 1
  const { locations } = useReturnLocations(cell?.warehouse.id, cell != null && !locationsOff)

  async function submit() {
    if (!token || !cell) return
    setBusy(true)
    setError(null)
    try {
      await unpackParcels(token, {
        warehouseId: cell.warehouse.id,
        templateId: cell.template.id,
        parcels,
        toLocationId: damaged || locationsOff ? null : toLocationId || null,
        damaged,
        reasonCode: damaged ? reason || null : null,
        note: note.trim() || null,
      })
      toast.success(t('wmsHandout.unpack.done', { n: parcels }))
      onDone()
      onClose()
    } catch (e) {
      setError(errText(e, t('common.error')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
    <DialogHeader className="px-4 pt-4">
      <DialogTitle>{t('wmsHandout.unpack.title')}</DialogTitle>
      <DialogDescription>{item?.product ?? null}</DialogDescription>
    </DialogHeader>
    <div className="flex flex-col gap-3 px-4 pb-4">
      <Field label={t('wmsHandout.unpack.parcels')} hint={t('wmsHandout.unpack.max', { n: cell?.free ?? 0 })}>
        <QtyInput
          label={t('wmsHandout.unpack.parcels')}
          value={parcels}
          min={1}
          max={cell?.free}
          invalid={cell != null && parcels > cell.free}
          onChange={setParcels}
        />
      </Field>
      {cell ? (
        <p className="rounded-lg bg-neutral-50 px-3 py-2 text-sm font-medium dark:bg-white/[0.05]" data-testid="unpack-confirm">
          {unpackSummary(t, parcels, unitsPerBag)}
        </p>
      ) : null}
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={damaged} onCheckedChange={(v) => setDamaged(v === true)} />
        {t('wmsHandout.unpack.damaged')}
      </label>
      {damaged ? (
        <Field label={t('wmsHandout.return.reason')}>
          <select className={control} value={reason} onChange={(e) => setReason(e.target.value as HandoutDamageReason)}>
            <option value="">{t('wmsHandout.return.reason')}</option>
            {HANDOUT_DAMAGE_REASONS.map((k) => (
              <option key={k} value={k}>
                {t(`wmsHandout.reason.${k}`)}
              </option>
            ))}
          </select>
        </Field>
      ) : locationsOff ? null : (
        <Field label={t('wmsHandout.unpack.to')}>
          <select className={control} value={toLocationId} onChange={(e) => setToLocationId(e.target.value)}>
            <option value="">{t('wmsHandout.return.defaultLocation')}</option>
            {locations
              .filter((l) => !l.isDefault)
              .map((l) => (
                <option key={l.id} value={l.id}>
                  {l.code}
                </option>
              ))}
          </select>
        </Field>
      )}
      <Field label={t('wmsHandout.return.note')}>
        <input className={control} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
    </div>
    <DialogFooter>
      <Button variant="secondary" onClick={onClose} disabled={busy}>
        {t('common.cancel')}
      </Button>
      <Button
        loading={busy}
        disabled={busy || !cell || parcels < 1 || parcels > cell.free || (damaged && !reason)}
        onClick={() => void submit()}
      >
        {t('wmsHandout.unpack.submit')}
      </Button>
    </DialogFooter>
    </>
  )
}

type UnpackTarget = { cell: PrepackStockItem; product: string }

type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string

/** « 2 sacs ×2 → 4 unités en vrac » — what unpacking does, in plain words. */
export function unpackSummary(t: Translate, bags: number, unitsPerBag: number): string {
  const kind = unitsPerBag === 1 ? t('wmsHandout.bag.unit') : t('wmsHandout.bag.short', { n: unitsPerBag })
  const units = bags * unitsPerBag
  return `${t(bags === 1 ? 'wmsHandout.unpack.bags.one' : 'wmsHandout.unpack.bags.other', { n: bags })} ${kind} → ${t(
    units === 1 ? 'wmsHandout.unpack.units.one' : 'wmsHandout.unpack.units.other',
    { n: units },
  )}`
}

/**
 * One table for every ready bag: a row per product (and warehouse), a column per size. The sizes are the offers of the
 * listed products (`formatSizes`) plus any size that holds bags; mixed packs sit in their own row, « Unité » column.
 */
export function groupPrepackStock(items: PrepackStockItem[], formatSizes: Array<{ variantId: string; sizes: number[] }> = []) {
  const rows = new Map<string, { key: string; product: string; warehouse: string; cells: Map<number, PrepackStockItem> }>()
  const sizes = new Set<number>([1])
  const offerSizes = new Map(formatSizes.map((f) => [f.variantId, f.sizes]))
  for (const i of items) {
    const line = i.template.lines.length === 1 ? i.template.lines[0]! : null
    const single = line != null && i.template.packQty != null
    const key = single ? `${i.warehouse.id}:${line.variantId}` : `${i.warehouse.id}:mixed:${i.template.id}`
    const row = rows.get(key) ?? {
      key,
      product: single ? (line.variant?.title ?? i.template.name) : i.template.name,
      warehouse: i.warehouse.name,
      cells: new Map<number, PrepackStockItem>(),
    }
    const size = single ? i.template.packQty! : 1
    row.cells.set(size, i)
    rows.set(key, row)
    sizes.add(size)
    if (single) for (const n of offerSizes.get(line.variantId) ?? []) sizes.add(n)
  }
  return {
    rows: [...rows.values()].sort((a, b) => a.product.localeCompare(b.product) || a.warehouse.localeCompare(b.warehouse)),
    sizes: [...sizes].sort((a, b) => a - b),
  }
}
