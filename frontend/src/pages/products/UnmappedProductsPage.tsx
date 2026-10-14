import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2 } from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { fetchUnmapped, linkMapping, searchVariants } from '@/lib/inventory-api'

export function UnmappedProductsPage() {
  const { token, user } = useAuth()
  const canManage = canManageApps(user)
  const [rows, setRows] = useState<
    Array<{
      id: string
      externalVariantId: string
      externalSku: string | null
      connection: { name: string; provider: string }
    }>
  >([])
  const [q, setQ] = useState<Record<string, string>>({})
  const [picks, setPicks] = useState<
    Record<string, Array<{ id: string; sku: string | null; title: string; product: { title: string } }>>
  >({})
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    void fetchUnmapped(token)
      .then(setRows)
      .catch((err: Error) => setError(err.message))
  }, [token])

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-4 md:p-6">
      <div>
        <Link to="/app/products" className="text-[12px] text-teal-700 underline">
          ← Produits
        </Link>
        <h1 className="text-xl font-semibold">Produits à lier</h1>
        <p className="text-[13px] text-muted-foreground">
          Variantes canal sans variante ERP — mappez par SKU / nom
        </p>
      </div>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {!rows.length ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Aucun mapping en attente / chargement…
        </div>
      ) : (
        <ul className="divide-y rounded-xl border">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-[13px]">
              <div className="min-w-[200px]">
                <p className="font-medium">
                  {r.connection.name} · {r.externalSku || r.externalVariantId}
                </p>
                <p className="text-[12px] text-muted-foreground">{r.connection.provider}</p>
              </div>
              {canManage ? (
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  <input
                    className="h-8 min-w-[160px] flex-1 rounded border px-2"
                    placeholder="Chercher SKU / nom"
                    value={q[r.id] ?? ''}
                    onChange={(e) => setQ((prev) => ({ ...prev, [r.id]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && token && (q[r.id] ?? '').trim()) {
                        void searchVariants(token, q[r.id]!.trim()).then((list) =>
                          setPicks((prev) => ({ ...prev, [r.id]: list })),
                        )
                      }
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (!token || !(q[r.id] ?? '').trim()) return
                      void searchVariants(token, q[r.id]!.trim()).then((list) =>
                        setPicks((prev) => ({ ...prev, [r.id]: list })),
                      )
                    }}
                  >
                    Chercher
                  </Button>
                  {(picks[r.id] ?? []).map((v) => (
                    <Button
                      key={v.id}
                      type="button"
                      size="sm"
                      onClick={() => {
                        if (!token) return
                        void linkMapping(token, r.id, v.id)
                          .then(() => setRows((prev) => prev.filter((x) => x.id !== r.id)))
                          .catch((err: Error) => setError(err.message))
                      }}
                    >
                      Lier {v.sku || v.title}
                    </Button>
                  ))}
                </div>
              ) : (
                <span className="text-[12px] text-muted-foreground">Lecture seule (agent)</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
