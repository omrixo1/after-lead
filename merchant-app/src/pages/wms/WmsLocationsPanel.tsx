import { useCallback, useEffect, useMemo, useState } from 'react'
import { MapPin, Printer, Rows3 } from 'lucide-react'
import { SkeletonTable } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Dialog, ModalBody, ModalContent, ModalFieldLabel, ModalFooter, ModalHeader } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/lib/i18n'
import { localizeLayoutName } from '@/pages/wms/layout/layout-names'
import {
  bulkCreateWmsLocations,
  fetchWmsLocationStock,
  fetchWmsTree,
  printWmsLocationLabels,
  type WarehouseRow,
  type WmsTreeZone,
} from '@/lib/inventory-api'
import { downloadPdfBlob } from '@/lib/shipping-api'
import { cn } from '@/lib/utils'

type Props = {
  warehouse: WarehouseRow | null
}

/** Panneau droit : arbre zones → emplacements + table (entrepôt interne). */
export function WmsLocationsPanel({ warehouse }: Props) {
  const { token } = useAuth()
  const { t } = useI18n()
  const warehouseId = warehouse?.id ?? ''
  const external = warehouse?.kind === 'EXTERNAL_FULFILLMENT'

  const [zones, setZones] = useState<WmsTreeZone[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [stockLocId, setStockLocId] = useState<string | null>(null)
  const [stock, setStock] = useState<Awaited<ReturnType<typeof fetchWmsLocationStock>> | null>(
    null,
  )
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulk, setBulk] = useState({
    aisle: 'A',
    rackFrom: 1,
    rackTo: 5,
    levelFrom: 1,
    levelTo: 3,
    zoneType: 'STORAGE',
  })
  const [busy, setBusy] = useState(false)

  const reload = useCallback(async () => {
    if (!token || !warehouseId || external) {
      setZones([])
      return
    }
    setLoading(true)
    try {
      const tree = await fetchWmsTree(token, warehouseId)
      setZones(tree.zones)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('common.error'))
      setZones([])
    } finally {
      setLoading(false)
    }
  }, [token, warehouseId, external, t])

  useEffect(() => {
    setSelected(new Set())
    void reload()
  }, [reload])

  const flat = useMemo(
    () =>
      zones.flatMap((z) =>
        z.locations.map((l) => ({
          ...l,
          zoneName: localizeLayoutName(z.name, t) || z.type,
        })),
      ),
    [zones, t],
  )

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const openStock = async (id: string) => {
    if (!token) return
    setStockLocId(id)
    try {
      setStock(await fetchWmsLocationStock(token, id))
    } catch (e) {
      setError(e instanceof Error ? e.message : t('common.error'))
    }
  }

  const printSelected = async () => {
    if (!token || selected.size === 0) return
    setBusy(true)
    try {
      const blob = await printWmsLocationLabels(token, [...selected])
      downloadPdfBlob(blob, 'etiquettes-emplacements.pdf')
    } catch (e) {
      setError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  const runBulk = async () => {
    if (!token || !warehouseId) return
    setBusy(true)
    try {
      await bulkCreateWmsLocations(token, {
        warehouseId,
        zoneType: bulk.zoneType,
        aisle: bulk.aisle,
        rackFrom: bulk.rackFrom,
        rackTo: bulk.rackTo,
        levelFrom: bulk.levelFrom,
        levelTo: bulk.levelTo,
      })
      setBulkOpen(false)
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  if (!warehouse) {
    return (
      <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-neutral-300 p-8 text-sm text-neutral-500 dark:border-neutral-600">
        {t('wms.locations.pickWarehouse')}
      </div>
    )
  }

  if (external) {
    return (
      <div className="rounded-xl border border-surface-border bg-surface-2 shadow-card p-5">
        <h3 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">
          {warehouse.name}
        </h3>
        <p className="mt-1 text-[13px] text-neutral-600 dark:text-neutral-300">
          {t('wms.locations.externalMirror')}
        </p>
        <dl className="mt-4 grid gap-2 text-[13px]">
          <div className="flex justify-between gap-3">
            <dt className="text-neutral-500">{t('products.locations.col.type')}</dt>
            <dd className="font-medium">
              {t('products.locations.type.external')}
              {warehouse.fulfillmentOrgName || warehouse.fulfillmentProvider
                ? ` · ${warehouse.fulfillmentOrgName ?? warehouse.fulfillmentProvider}`
                : ''}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-neutral-500">{t('products.locations.col.units')}</dt>
            <dd className="tabular-nums font-medium">{warehouse.stockUnits ?? 0}</dd>
          </div>
        </dl>
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">
            {warehouse.name}
          </h3>
          <p className="text-[12px] text-neutral-500">{t('wms.locations.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setBulkOpen(true)}>
            <Rows3 className="size-3.5" />
            {t('wms.locations.bulk')}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={busy || selected.size === 0}
            onClick={() => void printSelected()}
          >
            <Printer className="size-3.5" />
            {t('wms.labels.location')} ({selected.size})
          </Button>
        </div>
      </div>

      {error ? (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {loading ? (
        <SkeletonTable rows={8} />
      ) : (
        <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[220px_1fr]">
          <aside className="rounded-xl border border-surface-border bg-surface-2 shadow-card p-3 text-sm">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
              {t('wms.locations.tree')}
            </p>
            <ul className="space-y-0.5">
              {zones.map((z) => (
                <li key={z.id}>
                  <div className="flex items-center gap-1.5 py-1 font-medium text-neutral-800 dark:text-neutral-100">
                    <span className="size-1.5 shrink-0 rounded-full bg-neutral-400" />
                    {localizeLayoutName(z.name, t) || z.type}
                  </div>
                  <ul className="ms-2">
                    {z.locations.map((l, li) => {
                      const last = li === z.locations.length - 1
                      return (
                        <li key={l.id} className="relative flex min-h-[1.5rem] items-center ps-4">
                          <span
                            aria-hidden
                            className={cn(
                              'pointer-events-none absolute start-0 top-0 w-3 border-s border-neutral-300 dark:border-neutral-600',
                              last ? 'h-[0.75rem]' : 'bottom-0',
                            )}
                          />
                          <span
                            aria-hidden
                            className="pointer-events-none absolute start-0 top-[0.75rem] w-3 border-t border-neutral-300 dark:border-neutral-600"
                          />
                          <button
                            type="button"
                            className={cn(
                              'font-mono text-[12px] text-neutral-600 hover:text-primary dark:text-neutral-300',
                              selected.has(l.id) && 'font-semibold text-primary',
                            )}
                            onClick={() => toggle(l.id)}
                            onDoubleClick={() => void openStock(l.id)}
                          >
                            {l.code}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </li>
              ))}
              {zones.length === 0 ? (
                <li className="text-[12px] text-neutral-500">{t('wms.locations.empty')}</li>
              ) : null}
            </ul>
          </aside>

          <div className="overflow-auto rounded-xl border border-neutral-200 dark:border-neutral-700">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 border-b bg-neutral-50 text-[11px] uppercase text-neutral-500 dark:bg-neutral-900 dark:text-neutral-400">
                <tr>
                  <th className="w-8 px-3 py-2" />
                  <th className="px-3 py-2">{t('wms.structure.col.code')}</th>
                  <th className="px-3 py-2">{t('wms.structure.col.zone')}</th>
                  <th className="px-3 py-2">{t('wms.st.locations.barcode')}</th>
                  <th className="px-3 py-2">{t('wms.st.locations.pickable')}</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {flat.map((l) => (
                  <tr key={l.id} className="border-b border-neutral-100 last:border-0 dark:border-neutral-800">
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={selected.has(l.id)}
                        onChange={() => toggle(l.id)}
                      />
                    </td>
                    <td className="px-3 py-2 font-mono font-medium">{l.code}</td>
                    <td className="px-3 py-2">{l.zoneName}</td>
                    <td className="px-3 py-2 font-mono text-xs text-neutral-500">
                      {l.barcode ?? '—'}
                    </td>
                    <td className="px-3 py-2">{l.pickable ? t('wms.st.locations.yes') : t('wms.st.locations.no')}</td>
                    <td className="px-3 py-2">
                      <Button size="sm" variant="ghost" onClick={() => void openStock(l.id)}>
                        <MapPin className="size-3.5" />
                        {t('wms.st.locations.stock')}
                      </Button>
                    </td>
                  </tr>
                ))}
                {flat.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-10 text-center text-neutral-500">
                      {t('wms.locations.empty')}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog open={Boolean(stockLocId)} onOpenChange={(o) => !o && setStockLocId(null)}>
        <ModalContent size="md">
          <ModalHeader
            title={t('wms.st.locations.stockOf', { code: stock?.location.code ?? '…' })}
            description={t('wms.st.locations.stockOfDesc')}
            onClose={() => setStockLocId(null)}
          />
          <ModalBody className="overflow-visible pb-5">
            <ul className="max-h-80 space-y-2 overflow-auto text-sm">
              {(stock?.levels ?? []).map((lv) => (
                <li
                  key={lv.id}
                  className="flex justify-between gap-2 rounded-md bg-muted/40 px-3 py-2"
                >
                  <span className="truncate">{lv.variant.title}</span>
                  <span className="shrink-0 font-mono">
                    {lv.onHand}
                    {lv.reserved ? ` (−${lv.reserved})` : ''}
                  </span>
                </li>
              ))}
              {stock && stock.levels.length === 0 ? (
                <li className="text-muted-foreground">{t('wms.st.locations.empty')}</li>
              ) : null}
            </ul>
          </ModalBody>
        </ModalContent>
      </Dialog>

      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <ModalContent size="md">
          <ModalHeader
            title={t('wms.locations.bulkTitle')}
            description={t('wms.locations.bulkDesc')}
            onClose={() => setBulkOpen(false)}
          />
          <ModalBody className="grid grid-cols-2 gap-3 text-sm">
            <div className="col-span-2">
              <ModalFieldLabel htmlFor="bulk-aisle">{t('wms.st.locations.aisle')}</ModalFieldLabel>
              <Input
                id="bulk-aisle"
                value={bulk.aisle}
                onChange={(e) => setBulk((b) => ({ ...b, aisle: e.target.value }))}
              />
            </div>
            <div>
              <ModalFieldLabel htmlFor="bulk-rack-from">{t('wms.st.locations.rackFrom')}</ModalFieldLabel>
              <Input
                id="bulk-rack-from"
                type="number"
                value={bulk.rackFrom}
                onChange={(e) => setBulk((b) => ({ ...b, rackFrom: Number(e.target.value) }))}
              />
            </div>
            <div>
              <ModalFieldLabel htmlFor="bulk-rack-to">{t('wms.st.locations.rackTo')}</ModalFieldLabel>
              <Input
                id="bulk-rack-to"
                type="number"
                value={bulk.rackTo}
                onChange={(e) => setBulk((b) => ({ ...b, rackTo: Number(e.target.value) }))}
              />
            </div>
            <div>
              <ModalFieldLabel htmlFor="bulk-level-from">{t('wms.st.locations.levelFrom')}</ModalFieldLabel>
              <Input
                id="bulk-level-from"
                type="number"
                value={bulk.levelFrom}
                onChange={(e) => setBulk((b) => ({ ...b, levelFrom: Number(e.target.value) }))}
              />
            </div>
            <div>
              <ModalFieldLabel htmlFor="bulk-level-to">{t('wms.st.locations.levelTo')}</ModalFieldLabel>
              <Input
                id="bulk-level-to"
                type="number"
                value={bulk.levelTo}
                onChange={(e) => setBulk((b) => ({ ...b, levelTo: Number(e.target.value) }))}
              />
            </div>
          </ModalBody>
          <ModalFooter
            cancelLabel={t('common.cancel')}
            onCancel={() => setBulkOpen(false)}
            confirmLabel={t('common.save')}
            confirmDisabled={busy}
            onConfirm={() => void runBulk()}
          />
        </ModalContent>
      </Dialog>
    </div>
  )
}
