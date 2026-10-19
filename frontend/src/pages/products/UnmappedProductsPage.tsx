import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, Loader2 } from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { dt, dtFont } from '@/components/data-table'
import {
  fetchUnmapped,
  linkMapping,
  linkOrderLineGroup,
  searchVariants,
  type UnmappedPayload,
} from '@/lib/inventory-api'
import { fetchShipperUnmapped, linkShipperProduct } from '@/lib/shipper-api'
import { cn } from '@/lib/utils'
import { btnPrimary, btnSecondary } from '@/pages/products/products-ui'

type PickRow = { id: string; sku: string | null; title: string; product: { title: string } }

export function UnmappedProductsPage() {
  const { token, user } = useAuth()
  const canManage = canManageApps(user)
  const [data, setData] = useState<UnmappedPayload | null>(null)
  const [q, setQ] = useState<Record<string, string>>({})
  const [picks, setPicks] = useState<Record<string, PickRow[]>>({})
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [shipper, setShipper] = useState<
    Array<{ id: string; name: string | null; externalSku: string | null; externalVariantId: string }>
  >([])

  function reload() {
    if (!token) return
    setLoading(true)
    void fetchUnmapped(token)
      .then(setData)
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false))
    void fetchShipperUnmapped(token)
      .then((res) => setShipper(res.items))
      .catch(() => setShipper([]))
  }

  useEffect(() => {
    reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  async function search(key: string) {
    if (!token || !(q[key] ?? '').trim()) return
    const list = await searchVariants(token, q[key]!.trim())
    setPicks((prev) => ({ ...prev, [key]: list }))
  }

  return (
    <section
      className={cn(
        'relative flex h-full min-h-0 flex-col gap-3 bg-[#f7f7f7] px-4 py-3 antialiased dark:bg-[#1a1a1a]',
        dt.primary,
      )}
      style={dtFont}
    >
      <div>
        <Link to="/app/products" className={cn('inline-flex items-center gap-1 text-[12px]', dt.secondary)}>
          <ChevronLeft className="size-3.5" /> Produits
        </Link>
        <h1 className={cn('text-[15px] font-semibold', dt.primary)}>Produits à lier</h1>
        <p className={cn('text-[13px]', dt.secondary)}>
          Lignes de commandes non liées + mappings canal — relier recalcule le stock réservé
        </p>
      </div>

      {shipper.length ? (
        <div>
          <h2 className={cn('mb-2 text-[13px] font-semibold', dt.primary)}>Shipper ({shipper.length})</h2>
          <ul className={cn('divide-y overflow-hidden rounded-xl border', dt.surface, dt.headerLine)}>
            {shipper.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-2 px-4 py-3 text-[13px]">
                <span className="min-w-[180px]">{item.name || item.externalSku || item.externalVariantId}</span>
                <input
                  value={q[item.id] ?? ''}
                  onChange={(e) => setQ((prev) => ({ ...prev, [item.id]: e.target.value }))}
                  placeholder="SKU ou nom"
                  className="h-8 rounded-md border px-2 text-[12px]"
                />
                <button type="button" className={btnSecondary} onClick={() => void search(item.id)}>
                  Chercher
                </button>
                {(picks[item.id] ?? []).slice(0, 3).map((pick) => (
                  <button
                    key={pick.id}
                    type="button"
                    className={btnPrimary}
                    disabled={!canManage || !token}
                    onClick={() => {
                      if (!token) return
                      void linkShipperProduct(token, item.id, pick.id).then(() => reload())
                    }}
                  >
                    {pick.sku || pick.title}
                  </button>
                ))}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700">{error}</p>
      ) : null}

      {loading || !data ? (
        <div className={cn('flex flex-1 items-center justify-center gap-2 text-[13px]', dt.secondary)}>
          <Loader2 className="size-4 animate-spin" /> Chargement…
        </div>
      ) : !data.mappings.length && !data.orderLineGroups.length ? (
        <div className={cn('flex flex-1 items-center justify-center text-[13px]', dt.secondary)}>
          Aucun mapping / ligne en attente
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto">
          {data.orderLineGroups.length ? (
            <div>
              <h2 className={cn('mb-2 text-[13px] font-semibold', dt.primary)}>
                Lignes commandes ({data.orderLineGroups.length})
              </h2>
              <ul className={cn('divide-y overflow-hidden rounded-xl border', dt.surface, dt.headerLine)}>
                {data.orderLineGroups.map((g) => (
                  <li key={g.key} className="flex flex-wrap items-center gap-3 px-4 py-3 text-[13px]">
                    <div className="min-w-[200px]">
                      <p className={cn('font-medium', dt.primary)}>
                        {g.title}
                        {g.kind === 'custom' ? (
                          <span className="ms-2 rounded bg-amber-100 px-1.5 text-[10px] text-amber-800">
                            CUSTOM
                          </span>
                        ) : null}
                      </p>
                      <p className={cn('text-[12px]', dt.secondary)}>
                        {g.sku || g.externalVariantId || '—'} · {g.orderCount} commande
                        {g.orderCount > 1 ? 's' : ''}
                      </p>
                    </div>
                    {canManage ? (
                      <LinkPicker
                        rowKey={g.key}
                        q={q}
                        setQ={setQ}
                        picks={picks[g.key]}
                        onSearch={() => void search(g.key)}
                        onPick={(v) => {
                          if (!token) return
                          const run = g.mappingId
                            ? linkMapping(token, g.mappingId, v.id)
                            : linkOrderLineGroup(token, {
                                variantId: v.id,
                                connectionId: g.connectionId,
                                externalVariantId: g.externalVariantId,
                                sku: g.sku,
                                title: g.title,
                              })
                          void run.then(reload).catch((err: Error) => setError(err.message))
                        }}
                      />
                    ) : (
                      <span className={cn('text-[12px]', dt.secondary)}>Lecture seule</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {data.mappings.length ? (
            <div>
              <h2 className={cn('mb-2 text-[13px] font-semibold', dt.primary)}>
                Mappings canal ({data.mappings.length})
              </h2>
              <ul className={cn('divide-y overflow-hidden rounded-xl border', dt.surface, dt.headerLine)}>
                {data.mappings.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-[13px]">
                    <div className="min-w-[200px]">
                      <p className={cn('font-medium', dt.primary)}>
                        {r.connection.name} · {r.externalSku || r.externalVariantId}
                      </p>
                      <p className={cn('text-[12px]', dt.secondary)}>{r.connection.provider}</p>
                    </div>
                    {canManage ? (
                      <LinkPicker
                        rowKey={r.id}
                        q={q}
                        setQ={setQ}
                        picks={picks[r.id]}
                        onSearch={() => void search(r.id)}
                        onPick={(v) => {
                          if (!token) return
                          void linkMapping(token, r.id, v.id)
                            .then(reload)
                            .catch((err: Error) => setError(err.message))
                        }}
                      />
                    ) : (
                      <span className={cn('text-[12px]', dt.secondary)}>Lecture seule</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </section>
  )
}

function LinkPicker(props: {
  rowKey: string
  q: Record<string, string>
  setQ: React.Dispatch<React.SetStateAction<Record<string, string>>>
  picks?: PickRow[]
  onSearch: () => void
  onPick: (v: PickRow) => void
}) {
  const { rowKey, q, setQ, picks, onSearch, onPick } = props
  return (
    <div className="flex flex-1 flex-wrap items-center gap-2">
      <input
        className="h-8 min-w-[160px] flex-1 rounded-lg border border-neutral-200 px-2.5 text-[13px] dark:border-white/10 dark:bg-white/[0.04]"
        placeholder="Chercher SKU / nom"
        value={q[rowKey] ?? ''}
        onChange={(e) => setQ((prev) => ({ ...prev, [rowKey]: e.target.value }))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onSearch()
        }}
      />
      <button type="button" className={btnSecondary} onClick={onSearch}>
        Chercher
      </button>
      {(picks ?? []).map((v) => (
        <button key={v.id} type="button" className={btnPrimary} onClick={() => onPick(v)}>
          Lier {v.sku || v.product.title}
        </button>
      ))}
    </div>
  )
}
