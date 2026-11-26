import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { PackageOpen } from 'lucide-react'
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
  KpiCard,
  toast,
} from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { TablePageSkeleton } from '@/components/skeletons/page-skeletons'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import {
  HANDOUT_DAMAGE_REASONS,
  unpackParcels,
  type HandoutDamageReason,
  type PrepackStockItem,
} from '@/lib/wms-handout-api'

import { usePrepackStock } from './handout-queries'
import { ErrorNote, Field, QtyInput } from './handout-ui'
import { bagKindLabel, control, errText, templateContents } from './handout-utils'
import { PackTemplatesPanel } from './PackTemplatesPanel'
import { useLocationsOff, useReturnLocations } from './use-return-locations'

/** Colis prêts en stock par modèle et entrepôt; « Défaire » remet les unités en rayon ou en Endommagé. */
export function PrepackStockPanel({ warehouseId, canManage }: { warehouseId: string | null; canManage: boolean }) {
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t } = useI18n()
  const q = usePrepackStock(warehouseId)
  const [unpack, setUnpack] = useState<PrepackStockItem | null>(null)

  if (q.isLoading) return <TablePageSkeleton />
  const items = q.data?.items ?? []
  const sum = (k: 'parcels' | 'free' | 'reserved') => items.reduce((n, i) => n + i[k], 0)
  const grouped = groupPrepackStock(items)

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2">
        <KpiCard label={t('wmsHandout.stock.totalParcels')} value={sum('parcels')} />
        <KpiCard label={t('wmsHandout.stock.totalFree')} value={sum('free')} />
        <KpiCard label={t('wmsHandout.stock.totalReserved')} value={sum('reserved')} />
      </div>
      {items.length === 0 ? (
        <EmptyState icon={PackageOpen} title={t('wmsHandout.stock.empty.title')} description={t('wmsHandout.stock.empty.body')} />
      ) : (
        <>
          {grouped.rows.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-surface-border bg-surface-2 shadow-card">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-xs uppercase tracking-[0.04em] text-neutral-500">
                  <tr>
                    <th className="px-3 py-2 text-start font-medium">{t('wmsHandout.stock.col.product')}</th>
                    <th className="px-3 py-2 text-start font-medium">{t('wmsHandout.stock.col.warehouse')}</th>
                    {grouped.sizes.map((size) => (
                      <th key={size} className="px-3 py-2 text-end font-medium">
                        {bagKindLabel(t, size)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {grouped.rows.map((row) => (
                    <tr key={row.key} className="border-t border-neutral-100 dark:border-white/[0.06]">
                      <td className="px-3 py-2 font-medium">{row.product}</td>
                      <td className="px-3 py-2 text-neutral-600 dark:text-neutral-300">{row.warehouse}</td>
                      {grouped.sizes.map((size) => {
                        const cell = row.cells.get(size)
                        return (
                          <td key={size} className="px-3 py-2 text-end tabular-nums">
                            {cell ? (
                              <div className="flex flex-col items-end gap-0.5">
                                <span className="font-semibold" title={cell.template.code}>
                                  {t('wmsHandout.stock.cell.free', { n: cell.free })}
                                </span>
                                <span className={cn('text-xs', cell.reserved ? 'text-neutral-600 dark:text-neutral-300' : 'text-neutral-400')}>
                                  {t('wmsHandout.stock.cell.reserved', { n: cell.reserved })}
                                </span>
                                {canManage ? (
                                  <Button size="sm" variant="secondary" disabled={cell.free <= 0} onClick={() => setUnpack(cell)}>
                                    {t('wmsHandout.stock.unpack')}
                                  </Button>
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
          ) : null}
          {grouped.mixed.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-surface-border bg-surface-2 shadow-card">
              <p className="px-3 pt-2 text-xs font-medium uppercase tracking-[0.04em] text-neutral-500">{t('wmsHandout.stock.mixed')}</p>
              <table className="w-full min-w-[720px] text-sm">
                <thead className="text-xs uppercase tracking-[0.04em] text-neutral-500">
                  <tr>
                    <th className="px-3 py-2 text-start font-medium">{t('wmsHandout.stock.col.template')}</th>
                    <th className="px-3 py-2 text-start font-medium">{t('wmsHandout.stock.col.warehouse')}</th>
                    <th className="px-3 py-2 text-end font-medium">{t('wmsHandout.stock.col.parcels')}</th>
                    <th className="px-3 py-2 text-end font-medium">{t('wmsHandout.stock.col.reserved')}</th>
                    <th className="px-3 py-2 text-end font-medium">{t('wmsHandout.stock.col.free')}</th>
                    {canManage ? <th className="px-3 py-2" /> : null}
                  </tr>
                </thead>
                <tbody>
                  {grouped.mixed.map((i) => (
                    <tr key={`${i.warehouse.id}:${i.template.id}`} className="border-t border-neutral-100 dark:border-white/[0.06]">
                      <td className="px-3 py-2">
                        <p className="font-medium">
                          <span className="font-mono">{i.template.code}</span> — {i.template.name}
                        </p>
                        <p className="text-xs text-neutral-500">{templateContents(i.template)}</p>
                      </td>
                      <td className="px-3 py-2 text-neutral-600 dark:text-neutral-300">{i.warehouse.name}</td>
                      <td className="px-3 py-2 text-end tabular-nums">{i.parcels}</td>
                      <td className={cn('px-3 py-2 text-end tabular-nums', !i.reserved && 'text-neutral-400')}>{i.reserved}</td>
                      <td className="px-3 py-2 text-end font-semibold tabular-nums">{i.free}</td>
                      {canManage ? (
                        <td className="px-3 py-2 text-end">
                          <Button size="sm" variant="secondary" disabled={i.free <= 0} onClick={() => setUnpack(i)}>
                            {t('wmsHandout.stock.unpack')}
                          </Button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      )}
      <UnpackDialog
        item={unpack}
        onClose={() => setUnpack(null)}
        onDone={() => {
          if (scope) void qc.invalidateQueries({ queryKey: queryKeys.orders.wmsHandouts(scope) })
        }}
      />
      <PackTemplatesPanel warehouseId={warehouseId} />
    </div>
  )
}

function UnpackDialog(props: { item: PrepackStockItem | null; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open={props.item != null} onOpenChange={(v) => !v && !busy && props.onClose()}>
      <DialogContent className="max-w-md bg-surface-2">
        {props.item != null ? (
          <UnpackDialogBody key={`${props.item.warehouse.id}:${props.item.template.id}`} {...props} busy={busy} setBusy={setBusy} />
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
  item: PrepackStockItem | null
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
  const { locations } = useReturnLocations(item?.warehouse.id, item != null && !locationsOff)

  async function submit() {
    if (!token || !item) return
    setBusy(true)
    setError(null)
    try {
      await unpackParcels(token, {
        warehouseId: item.warehouse.id,
        templateId: item.template.id,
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
      <DialogTitle>{t('wmsHandout.unpack.title', { code: item?.template.code ?? '' })}</DialogTitle>
      <DialogDescription>{item ? templateContents(item.template) : null}</DialogDescription>
    </DialogHeader>
    <div className="flex flex-col gap-3 px-4 pb-4">
      <Field label={t('wmsHandout.unpack.parcels')} hint={t('wmsHandout.unpack.max', { n: item?.free ?? 0 })}>
        <QtyInput
          label={t('wmsHandout.unpack.parcels')}
          value={parcels}
          min={1}
          max={item?.free}
          invalid={item != null && parcels > item.free}
          onChange={setParcels}
        />
      </Field>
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
        disabled={busy || !item || parcels < 1 || parcels > item.free || (damaged && !reason)}
        onClick={() => void submit()}
      >
        {t('wmsHandout.unpack.submit')}
      </Button>
    </DialogFooter>
    </>
  )
}

/** Single-product bags grouped by product (and warehouse) with one column per format; mixed packs apart. */
export function groupPrepackStock(items: PrepackStockItem[]) {
  const rows = new Map<string, { key: string; product: string; warehouse: string; cells: Map<number, PrepackStockItem> }>()
  const mixed: PrepackStockItem[] = []
  const sizes = new Set<number>([1, 2, 3])
  for (const i of items) {
    const line = i.template.lines.length === 1 ? i.template.lines[0]! : null
    if (!line || i.template.packQty == null) {
      mixed.push(i)
      continue
    }
    const key = `${i.warehouse.id}:${line.variantId}`
    const row = rows.get(key) ?? {
      key,
      product: line.variant?.title ?? i.template.name,
      warehouse: i.warehouse.name,
      cells: new Map<number, PrepackStockItem>(),
    }
    row.cells.set(i.template.packQty, i)
    rows.set(key, row)
    sizes.add(i.template.packQty)
  }
  return {
    rows: [...rows.values()].sort((a, b) => a.product.localeCompare(b.product) || a.warehouse.localeCompare(b.warehouse)),
    sizes: [...sizes].sort((a, b) => a - b),
    mixed,
  }
}
