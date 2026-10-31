import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, MapPin, Printer, Rows3 } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  bulkCreateWmsLocations,
  fetchInventorySettings,
  fetchWarehouses,
  fetchWmsLocationStock,
  fetchWmsTree,
  printWmsLocationLabels,
  type WarehouseRow,
  type WmsTreeZone,
} from '@/lib/inventory-api'
import { downloadPdfBlob } from '@/lib/shipping-api'
import { cn } from '@/lib/utils'

export function WmsLocationsPage() {
  const { token } = useAuth()
  const { t } = useI18n()
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([])
  const [warehouseId, setWarehouseId] = useState('')
  const [zones, setZones] = useState<WmsTreeZone[]>([])
  const [loading, setLoading] = useState(true)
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

  useEffect(() => {
    if (!token) return
    void Promise.all([fetchWarehouses(token), fetchInventorySettings(token)])
      .then(([whs, settings]) => {
        const internal = whs.filter(
          (w) => (!w.kind || w.kind === 'WAREHOUSE') && !w.archivedAt,
        )
        setWarehouses(internal)
        const def = settings.defaultWarehouse?.id ?? internal[0]?.id ?? ''
        setWarehouseId(def)
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Erreur'))
  }, [token])

  const reload = useCallback(async () => {
    if (!token || !warehouseId) return
    setLoading(true)
    try {
      const tree = await fetchWmsTree(token, warehouseId)
      setZones(tree.zones)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur arbre')
      setZones([])
    } finally {
      setLoading(false)
    }
  }, [token, warehouseId])

  useEffect(() => {
    void reload()
  }, [reload])

  const flat = useMemo(
    () =>
      zones.flatMap((z) =>
        z.locations.map((l) => ({
          ...l,
          zoneName: z.name || z.type,
          zoneType: z.type,
        })),
      ),
    [zones],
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
      setError(e instanceof Error ? e.message : 'Stock indisponible')
    }
  }

  const printSelected = async () => {
    if (!token || selected.size === 0) return
    setBusy(true)
    try {
      const blob = await printWmsLocationLabels(token, [...selected])
      downloadPdfBlob(blob, 'etiquettes-emplacements.pdf')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impression échouée')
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
      setError(e instanceof Error ? e.message : 'Création échouée')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t('wms.locations.title')}</h1>
          <p className="text-sm text-muted-foreground">{t('wms.locations.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link to="/app/wms/move">Déplacer</Link>
          </Button>
          <Button variant="outline" onClick={() => setBulkOpen(true)}>
            <Rows3 className="size-4" />
            Plage
          </Button>
          <Button disabled={busy || selected.size === 0} onClick={() => void printSelected()}>
            <Printer className="size-4" />
            Étiquettes ({selected.size})
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm text-muted-foreground">Entrepôt</label>
        <select
          className="h-9 rounded-md border bg-background px-2 text-sm"
          value={warehouseId}
          onChange={(e) => setWarehouseId(e.target.value)}
        >
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
          <aside className="rounded-lg border bg-card p-3 text-sm">
            <p className="mb-2 text-xs font-medium uppercase text-muted-foreground">Arbre</p>
            <ul className="space-y-3">
              {zones.map((z) => (
                <li key={z.id}>
                  <p className="font-medium">{z.name || z.type}</p>
                  <ul className="mt-1 space-y-0.5 border-l pl-2">
                    {z.locations.map((l) => (
                      <li key={l.id}>
                        <button
                          type="button"
                          className={cn(
                            'font-mono text-xs hover:underline',
                            selected.has(l.id) && 'font-semibold text-primary',
                          )}
                          onClick={() => toggle(l.id)}
                          onDoubleClick={() => void openStock(l.id)}
                        >
                          {l.code}
                        </button>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </aside>

          <div className="overflow-auto rounded-lg border">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 w-8" />
                  <th className="px-3 py-2">Code</th>
                  <th className="px-3 py-2">Zone</th>
                  <th className="px-3 py-2">Barcode</th>
                  <th className="px-3 py-2">Pickable</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {flat.map((l) => (
                  <tr key={l.id} className="border-b last:border-0">
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={selected.has(l.id)}
                        onChange={() => toggle(l.id)}
                      />
                    </td>
                    <td className="px-3 py-2 font-mono font-medium">{l.code}</td>
                    <td className="px-3 py-2">{l.zoneName}</td>
                    <td className="px-3 py-2 font-mono text-xs text-muted-foreground">
                      {l.barcode ?? '—'}
                    </td>
                    <td className="px-3 py-2">{l.pickable ? 'Oui' : 'Non'}</td>
                    <td className="px-3 py-2">
                      <Button size="sm" variant="ghost" onClick={() => void openStock(l.id)}>
                        <MapPin className="size-3.5" />
                        Stock
                      </Button>
                    </td>
                  </tr>
                ))}
                {flat.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-10 text-center text-muted-foreground">
                      Aucun emplacement — créez une plage.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog open={Boolean(stockLocId)} onOpenChange={(o) => !o && setStockLocId(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Stock · {stock?.location.code ?? '…'}</DialogTitle>
          </DialogHeader>
          <ul className="max-h-80 space-y-2 overflow-auto text-sm">
            {(stock?.levels ?? []).map((lv) => (
              <li key={lv.id} className="flex justify-between gap-2 rounded-md bg-muted/40 px-3 py-2">
                <span className="truncate">{lv.variant.title}</span>
                <span className="font-mono shrink-0">
                  {lv.onHand}
                  {lv.reserved ? ` (−${lv.reserved})` : ''}
                </span>
              </li>
            ))}
            {stock && stock.levels.length === 0 ? (
              <li className="text-muted-foreground">Vide</li>
            ) : null}
          </ul>
        </DialogContent>
      </Dialog>

      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Créer une plage d’emplacements</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <label className="col-span-2">
              Allée
              <input
                className="mt-1 h-9 w-full rounded-md border px-2"
                value={bulk.aisle}
                onChange={(e) => setBulk((b) => ({ ...b, aisle: e.target.value }))}
              />
            </label>
            <label>
              Rack de
              <input
                type="number"
                className="mt-1 h-9 w-full rounded-md border px-2"
                value={bulk.rackFrom}
                onChange={(e) => setBulk((b) => ({ ...b, rackFrom: Number(e.target.value) }))}
              />
            </label>
            <label>
              Rack à
              <input
                type="number"
                className="mt-1 h-9 w-full rounded-md border px-2"
                value={bulk.rackTo}
                onChange={(e) => setBulk((b) => ({ ...b, rackTo: Number(e.target.value) }))}
              />
            </label>
            <label>
              Niveau de
              <input
                type="number"
                className="mt-1 h-9 w-full rounded-md border px-2"
                value={bulk.levelFrom}
                onChange={(e) => setBulk((b) => ({ ...b, levelFrom: Number(e.target.value) }))}
              />
            </label>
            <label>
              Niveau à
              <input
                type="number"
                className="mt-1 h-9 w-full rounded-md border px-2"
                value={bulk.levelTo}
                onChange={(e) => setBulk((b) => ({ ...b, levelTo: Number(e.target.value) }))}
              />
            </label>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setBulkOpen(false)}>
              Annuler
            </Button>
            <Button disabled={busy} onClick={() => void runBulk()}>
              Créer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
