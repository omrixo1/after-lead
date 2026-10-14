import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Loader2, Package, RefreshCw } from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { fetchOrderSources } from '@/lib/orders-api'
import {
  fetchProducts,
  syncCatalog,
  type ProductListItem,
} from '@/lib/inventory-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export function ProductsPage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const canManage = canManageApps(user)
  const [items, setItems] = useState<ProductListItem[]>([])
  const [total, setTotal] = useState(0)
  const [q, setQ] = useState('')
  const [lowStock, setLowStock] = useState(false)
  const [outOfStock, setOutOfStock] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [connections, setConnections] = useState<Array<{ id: string; name: string; provider: string }>>([])
  const [syncId, setSyncId] = useState('')
  const [importStock, setImportStock] = useState(false)
  const [busy, setBusy] = useState(false)

  async function reload() {
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetchProducts(token, {
        q: q.trim() || undefined,
        lowStock,
        outOfStock,
        pageSize: 50,
      })
      setItems(res.items)
      setTotal(res.total)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, lowStock, outOfStock])

  useEffect(() => {
    if (!token) return
    void fetchOrderSources(token)
      .then((res) =>
        setConnections(
          res.connections
            .filter((c) => c.provider === 'shopify')
            .map((c) => ({ id: c.id, name: c.name, provider: c.provider })),
        ),
      )
      .catch(() => undefined)
  }, [token])

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            {t('nav.products')}
          </h1>
          <p className="text-[13px] text-muted-foreground">{total} produit(s)</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/app/products/unmapped"
            className="text-[13px] text-teal-700 underline-offset-2 hover:underline"
          >
            Produits à lier
          </Link>
          {canManage && connections.length ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border px-2 py-1.5">
              <select
                className="h-8 rounded border bg-background px-2 text-[13px]"
                value={syncId || connections[0]?.id}
                onChange={(e) => setSyncId(e.target.value)}
              >
                {connections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1 text-[12px] text-muted-foreground">
                <input
                  type="checkbox"
                  checked={importStock}
                  onChange={(e) => setImportStock(e.target.checked)}
                />
                Importer stock Shopify
              </label>
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => {
                  if (!token) return
                  setBusy(true)
                  syncCatalog(token, syncId || connections[0]!.id, importStock)
                    .then((r) => {
                      setError(null)
                      void reload()
                      alert(`Catalogue synchronisé : ${r.upserted} variante(s)`)
                    })
                    .catch((err: Error) => setError(err.message))
                    .finally(() => setBusy(false))
                }}
              >
                <RefreshCw className={cn('size-3.5', busy && 'animate-spin')} />
                Sync catalogue
              </Button>
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void reload()
          }}
          placeholder="Rechercher nom / SKU…"
          className="h-9 min-w-[220px] flex-1 rounded-lg border bg-background px-3 text-[13px]"
        />
        <Button type="button" variant="outline" size="sm" onClick={() => void reload()}>
          Chercher
        </Button>
        <label className="flex items-center gap-1.5 text-[13px]">
          <input type="checkbox" checked={lowStock} onChange={(e) => setLowStock(e.target.checked)} />
          Stock bas
        </label>
        <label className="flex items-center gap-1.5 text-[13px]">
          <input
            type="checkbox"
            checked={outOfStock}
            onChange={(e) => setOutOfStock(e.target.checked)}
          />
          Rupture
        </label>
      </div>

      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700">
          {error}
        </p>
      ) : null}

      {loading ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Chargement…
        </div>
      ) : !items.length ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed text-muted-foreground">
          <Package className="size-8 opacity-50" />
          <p className="text-sm">{t('products.empty')}</p>
          <p className="max-w-sm text-center text-[12px]">
            Synchronisez une boutique Shopify pour importer le catalogue.
          </p>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto rounded-xl border">
          <table className="w-full text-left text-[13px]">
            <thead className="sticky top-0 bg-muted/80 text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Produit</th>
                <th className="px-3 py-2 font-medium">SKU</th>
                <th className="px-3 py-2 font-medium">Dispo</th>
                <th className="px-3 py-2 font-medium">Réservé</th>
                <th className="px-3 py-2 font-medium">En stock</th>
                <th className="px-3 py-2 font-medium">Canaux</th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id} className="border-t hover:bg-muted/40">
                  <td className="px-3 py-2">
                    <Link to={`/app/products/${p.id}`} className="flex items-center gap-2 font-medium">
                      {p.imageUrl ? (
                        <img src={p.imageUrl} alt="" className="size-8 rounded object-cover" />
                      ) : (
                        <span className="flex size-8 items-center justify-center rounded bg-muted">
                          <Package className="size-3.5 opacity-50" />
                        </span>
                      )}
                      <span>
                        {p.title}
                        {p.lowStock ? (
                          <AlertTriangle className="ms-1 inline size-3.5 text-amber-500" />
                        ) : null}
                        <span className="ms-1 text-[11px] font-normal text-muted-foreground">
                          {p.variantsCount} var.
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td className="px-3 py-2 font-mono text-[12px]">{p.skus.join(', ') || '—'}</td>
                  <td
                    className={cn(
                      'px-3 py-2 tabular-nums',
                      p.available <= 0 && 'font-semibold text-red-600',
                      p.lowStock && p.available > 0 && 'text-amber-600',
                    )}
                  >
                    {p.available}
                  </td>
                  <td className="px-3 py-2 tabular-nums text-muted-foreground">{p.reserved}</td>
                  <td className="px-3 py-2 tabular-nums">{p.onHand}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {p.channels.map((c) => (
                        <span
                          key={c.id}
                          className="rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] dark:bg-neutral-800"
                          title={c.name}
                        >
                          {c.provider === 'shopify' ? 'Shopify' : c.provider}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
