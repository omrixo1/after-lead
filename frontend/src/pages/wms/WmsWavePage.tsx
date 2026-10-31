import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ChevronLeft, Loader2, ScanBarcode } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { fetchWmsWaveConsolidated, fetchWmsWaveSort } from '@/lib/inventory-api'

/** Vague : quantités consolidées par emplacement + écran tri → commande. */
export function WmsWavePage({ mode }: { mode?: 'sort' }) {
  const { token } = useAuth()
  const { waveId } = useParams<{ waveId: string }>()
  const isSort = mode === 'sort'
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [lines, setLines] = useState<
    Awaited<ReturnType<typeof fetchWmsWaveConsolidated>>['lines']
  >([])
  const [scan, setScan] = useState('')
  const [sortResult, setSortResult] = useState<Awaited<
    ReturnType<typeof fetchWmsWaveSort>
  > | null>(null)

  const reload = useCallback(async () => {
    if (!token || !waveId || isSort) return
    setLoading(true)
    try {
      const res = await fetchWmsWaveConsolidated(token, waveId)
      setLines(res.lines)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur')
    } finally {
      setLoading(false)
    }
  }, [token, waveId, isSort])

  useEffect(() => {
    if (isSort) {
      setLoading(false)
      return
    }
    void reload()
  }, [isSort, reload])

  const onSortScan = async () => {
    if (!token || !waveId || !scan.trim()) return
    setLoading(true)
    try {
      setSortResult(await fetchWmsWaveSort(token, waveId, scan.trim()))
      setScan('')
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Scan échoué')
      setSortResult(null)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-lg flex-col bg-background px-4 pb-8 pt-4">
      <header className="mb-4 flex items-center gap-2">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/app/wms/pick">
            <ChevronLeft className="size-5" />
          </Link>
        </Button>
        <div>
          <h1 className="text-lg font-semibold tracking-tight">
            {isSort ? 'Tri → commande' : 'Vague consolidée'}
          </h1>
          <p className="text-xs text-muted-foreground">
            {waveId ? `Vague ${waveId.slice(-8)}` : ''}
          </p>
        </div>
      </header>

      {error ? (
        <p className="mb-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {isSort ? (
        <div className="flex flex-col gap-4">
          <div className="relative">
            <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              className="h-12 w-full rounded-md border bg-background pl-9 pr-3 text-base"
              placeholder="Scanner le produit…"
              value={scan}
              onChange={(e) => setScan(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void onSortScan()
              }}
              autoFocus
            />
          </div>
          <Button onClick={() => void onSortScan()} disabled={loading || !scan.trim()}>
            {loading ? <Loader2 className="size-4 animate-spin" /> : 'Résoudre'}
          </Button>
          {sortResult ? (
            <div className="rounded-xl border bg-card p-4">
              <p className="font-medium">{sortResult.variant.title}</p>
              <p className="text-xs text-muted-foreground">
                {sortResult.variant.sku ?? sortResult.variant.barcode}
              </p>
              <ul className="mt-3 space-y-2">
                {sortResult.targets.length === 0 ? (
                  <li className="text-sm text-muted-foreground">Aucune commande pour cet article</li>
                ) : (
                  sortResult.targets.map((t) => (
                    <li
                      key={t.taskId}
                      className="flex items-center justify-between rounded-md bg-muted/40 px-3 py-3"
                    >
                      <div>
                        <p className="font-mono text-lg font-semibold">{t.binLabel}</p>
                        <p className="text-xs text-muted-foreground">{t.customerName}</p>
                      </div>
                      <p className="text-sm">
                        encore {t.qtyStillNeeded}
                        <span className="text-muted-foreground"> · pické {t.qtyPicked}</span>
                      </p>
                    </li>
                  ))
                )}
              </ul>
            </div>
          ) : null}
        </div>
      ) : loading ? (
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <ul className="space-y-2">
          {lines.map((l) => (
            <li
              key={`${l.locationId}-${l.variantId}`}
              className="rounded-lg border bg-card px-4 py-3 text-sm"
            >
              <div className="flex justify-between">
                <span className="font-mono text-base font-semibold">{l.location?.code}</span>
                <span>
                  {l.qtyPicked}/{l.qtyExpected}
                </span>
              </div>
              <p className="mt-1">{l.variant?.title}</p>
              {l.fifoHint ? (
                <p className="mt-1 text-xs text-amber-800 dark:text-amber-200">{l.fifoHint}</p>
              ) : null}
              <p className="mt-1 text-xs text-muted-foreground">
                {l.orderIds.length} commande{l.orderIds.length > 1 ? 's' : ''}
              </p>
            </li>
          ))}
          {lines.length === 0 ? (
            <li className="text-center text-sm text-muted-foreground">Aucune ligne</li>
          ) : null}
        </ul>
      )}
    </div>
  )
}
