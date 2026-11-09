import { useCallback, useEffect, useState } from 'react'
import { Loader2, Printer } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import {
  fetchWarehouses,
  fetchWmsTree,
  printWmsLocationLabels,
  printWmsProductLabels,
  type WarehouseRow,
} from '@/lib/inventory-api'
import { downloadPdfBlob } from '@/lib/shipping-api'
import { cn } from '@/lib/utils'

/**
 * Impression d’étiquettes WMS : emplacements (50×30) ou produits (50×30 / 100×150).
 */
export function WmsLabelsPage() {
  const { token } = useAuth()
  const { t } = useI18n()
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([])
  const [warehouseId, setWarehouseId] = useState('')
  const [locRows, setLocRows] = useState<Array<{ id: string; code: string; zone: string }>>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [variantIdsRaw, setVariantIdsRaw] = useState('')
  const [format, setFormat] = useState<'50x30' | '100x150'>('50x30')
  const [locFormat, setLocFormat] = useState<'50x30' | '50x25' | '100x50' | 'A4'>('50x30')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    void fetchWarehouses(token)
      .then((whs) => {
        const internal = whs.filter(
          (w) => w.kind !== 'EXTERNAL_FULFILLMENT' && !w.archivedAt,
        )
        setWarehouses(internal)
        setWarehouseId((prev) => prev || internal.find((w) => w.isDefault)?.id || internal[0]?.id || '')
      })
      .catch((e) => setError(e instanceof Error ? e.message : t('common.error')))
      .finally(() => setLoading(false))
  }, [token, t])

  const loadTree = useCallback(async () => {
    if (!token || !warehouseId) {
      setLocRows([])
      return
    }
    try {
      const tree = await fetchWmsTree(token, warehouseId)
      setLocRows(
        tree.zones.flatMap((z) =>
          z.locations.map((l) => ({ id: l.id, code: l.code, zone: z.name || z.type })),
        ),
      )
      setSelected(new Set())
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('common.error'))
      setLocRows([])
    }
  }, [token, warehouseId, t])

  useEffect(() => {
    void loadTree()
  }, [loadTree])

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const printLocations = async () => {
    if (!token || selected.size === 0) return
    setBusy(true)
    try {
      const blob = await printWmsLocationLabels(token, [...selected], locFormat)
      downloadPdfBlob(blob, 'etiquettes-emplacements.pdf')
    } catch (e) {
      setError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  const printProducts = async () => {
    if (!token) return
    const ids = variantIdsRaw
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (ids.length === 0) return
    setBusy(true)
    try {
      const blob = await printWmsProductLabels(token, ids, format)
      downloadPdfBlob(blob, 'etiquettes-produits.pdf')
    } catch (e) {
      setError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 md:p-6">
      <header>
        <h1 className="text-xl font-semibold text-neutral-900 dark:text-neutral-50">
          {t('wms.labels.title')}
        </h1>
        <p className="mt-1 text-sm text-neutral-500">{t('wms.labels.subtitle')}</p>
      </header>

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
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-700 dark:bg-neutral-900">
            <h2 className="text-[15px] font-semibold">{t('wms.labels.location')}</h2>
            <label className="mt-3 block text-[12px] text-neutral-500">
              {t('nav.warehouse.locations')}
              <select
                className="mt-1 h-9 w-full rounded-md border border-neutral-200 bg-transparent px-2 text-sm dark:border-neutral-700"
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
            <ul className="mt-3 max-h-64 space-y-1 overflow-auto text-sm">
              {locRows.map((l) => (
                <li key={l.id}>
                  <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-neutral-50 dark:hover:bg-neutral-800">
                    <input
                      type="checkbox"
                      checked={selected.has(l.id)}
                      onChange={() => toggle(l.id)}
                    />
                    <span className="font-mono text-[12px]">{l.code}</span>
                    <span className="truncate text-[11px] text-neutral-500">{l.zone}</span>
                  </label>
                </li>
              ))}
              {locRows.length === 0 ? (
                <li className="px-2 py-6 text-center text-neutral-500">{t('wms.locations.empty')}</li>
              ) : null}
            </ul>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12px] text-neutral-500">
                {selected.size} / {locRows.length}
              </span>
              <div className="flex items-center gap-2">
                <select
                  className="h-9 rounded-md border border-neutral-200 bg-transparent px-2 text-sm dark:border-neutral-700"
                  value={locFormat}
                  onChange={(e) =>
                    setLocFormat(e.target.value as '50x30' | '50x25' | '100x50' | 'A4')
                  }
                >
                  <option value="50x30">50×30</option>
                  <option value="50x25">50×25</option>
                  <option value="100x50">100×50</option>
                  <option value="A4">{t('wms.st.labels.a4')}</option>
                </select>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || selected.size === 0}
                  onClick={() => void printLocations()}
                >
                  <Printer className="size-3.5" />
                  {t('wms.labels.printLocations')}
                </Button>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-700 dark:bg-neutral-900">
            <h2 className="text-[15px] font-semibold">{t('wms.labels.product')}</h2>
            <label className="mt-3 block text-[12px] text-neutral-500">
              {t('wms.st.labels.variantIds')}
              <textarea
                className={cn(
                  'mt-1 min-h-[120px] w-full rounded-md border border-neutral-200 bg-transparent px-2 py-2 font-mono text-[12px]',
                  'dark:border-neutral-700',
                )}
                value={variantIdsRaw}
                onChange={(e) => setVariantIdsRaw(e.target.value)}
                placeholder="uuid…"
              />
            </label>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select
                className="h-9 rounded-md border border-neutral-200 bg-transparent px-2 text-sm dark:border-neutral-700"
                value={format}
                onChange={(e) => setFormat(e.target.value as '50x30' | '100x150')}
              >
                <option value="50x30">50×30</option>
                <option value="100x150">100×150</option>
              </select>
              <Button
                type="button"
                size="sm"
                disabled={busy || !variantIdsRaw.trim()}
                onClick={() => void printProducts()}
              >
                <Printer className="size-3.5" />
                {t('wms.labels.printProducts')}
              </Button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
