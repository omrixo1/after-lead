import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Loader2 } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { fetchProductDetail } from '@/lib/inventory-api'

export function ProductDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { token } = useAuth()
  const [data, setData] = useState<Record<string, unknown> | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token || !id) return
    void fetchProductDetail(token, id)
      .then(setData)
      .catch((err: Error) => setError(err.message))
  }, [token, id])

  if (error) return <p className="p-6 text-red-600">{error}</p>
  if (!data) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Chargement…
      </div>
    )
  }

  const variants = (data.variants as Array<Record<string, unknown>>) ?? []

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-4 md:p-6">
      <div>
        <Link to="/app/products" className="text-[12px] text-teal-700 underline">
          ← Produits
        </Link>
        <h1 className="text-xl font-semibold">{String(data.title ?? '')}</h1>
      </div>
      <div className="min-h-0 flex-1 overflow-auto rounded-xl border">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-muted/60 text-[11px] uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Variante</th>
              <th className="px-3 py-2">SKU</th>
              <th className="px-3 py-2">Prix</th>
              <th className="px-3 py-2">Dispo / Rés. / Stock</th>
              <th className="px-3 py-2">Mappings</th>
            </tr>
          </thead>
          <tbody>
            {variants.map((v) => {
              const level = Array.isArray(v.levels) ? (v.levels[0] as Record<string, number>) : null
              const onHand = level?.onHand ?? 0
              const reserved = level?.reserved ?? 0
              const mappings = (v.mappings as Array<Record<string, unknown>>) ?? []
              return (
                <tr key={String(v.id)} className="border-t">
                  <td className="px-3 py-2 font-medium">{String(v.title ?? '')}</td>
                  <td className="px-3 py-2 font-mono text-[12px]">{String(v.sku ?? '—')}</td>
                  <td className="px-3 py-2 tabular-nums">{String(v.price ?? 0)}</td>
                  <td className="px-3 py-2 tabular-nums">
                    {onHand - reserved} / {reserved} / {onHand}
                  </td>
                  <td className="px-3 py-2 text-[12px] text-muted-foreground">
                    {mappings
                      .map((m) => {
                        const c = m.connection as { name?: string } | undefined
                        return c?.name ?? m.externalVariantId
                      })
                      .join(', ') || '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
