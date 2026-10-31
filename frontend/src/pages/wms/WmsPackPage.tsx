import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Check, Loader2, RotateCcw, ScanBarcode } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  completeWmsPack,
  resetWmsPack,
  scanWmsPack,
  startWmsPack,
  type WmsPackVerification,
} from '@/lib/inventory-api'
import { cn } from '@/lib/utils'

/**
 * Station colisage : scanner chaque article de la commande
 * avant passage en Prêt à expédier (si wmsPackVerify).
 */
export function WmsPackPage() {
  const { token } = useAuth()
  const [params, setParams] = useSearchParams()
  const orderId = params.get('orderId')?.trim() || ''
  const [inputOrder, setInputOrder] = useState(orderId)
  const [pack, setPack] = useState<WmsPackVerification | null>(null)
  const [scan, setScan] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [okMsg, setOkMsg] = useState<string | null>(null)

  const load = useCallback(
    async (id: string) => {
      if (!token || !id) return
      setBusy(true)
      setError(null)
      try {
        const v = await startWmsPack(token, id)
        setPack(v)
        setParams({ orderId: id })
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Erreur')
        setPack(null)
      } finally {
        setBusy(false)
      }
    },
    [token, setParams],
  )

  useEffect(() => {
    if (orderId) void load(orderId)
  }, [orderId, load])

  const onScan = async () => {
    if (!token || !orderId || !scan.trim()) return
    setBusy(true)
    setError(null)
    setOkMsg(null)
    try {
      const v = await scanWmsPack(token, orderId, scan.trim())
      setPack(v)
      setScan('')
      setOkMsg('Scan OK')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Scan refusé')
    } finally {
      setBusy(false)
    }
  }

  const onComplete = async () => {
    if (!token || !orderId) return
    setBusy(true)
    try {
      const v = await completeWmsPack(token, orderId)
      setPack(v)
      setOkMsg(v.status === 'PASSED' ? 'Colisage validé' : 'Échec — quantités incorrectes')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur clôture')
    } finally {
      setBusy(false)
    }
  }

  const onReset = async () => {
    if (!token || !orderId) return
    setBusy(true)
    try {
      setPack(await resetWmsPack(token, orderId))
      setOkMsg('Réinitialisé')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur reset')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-lg flex-col bg-background px-4 pb-8 pt-4">
      <header className="mb-4">
        <h1 className="text-lg font-semibold tracking-tight">Colisage</h1>
        <p className="text-xs text-muted-foreground">
          Vérifiez chaque article · Réception → … → Colisage → Lot → Expédition
        </p>
      </header>

      <form
        className="mb-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (inputOrder.trim()) void load(inputOrder.trim())
        }}
      >
        <input
          className="h-11 flex-1 rounded-md border bg-background px-3 text-base"
          placeholder="ID commande…"
          value={inputOrder}
          onChange={(e) => setInputOrder(e.target.value)}
        />
        <Button type="submit" disabled={busy}>
          Ouvrir
        </Button>
      </form>

      {error ? (
        <p className="mb-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {okMsg ? (
        <p className="mb-3 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-800 dark:text-emerald-100">
          {okMsg}
        </p>
      ) : null}

      {busy && !pack ? (
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : pack ? (
        <div className="flex flex-1 flex-col gap-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-mono text-muted-foreground">{pack.orderId.slice(-8)}</span>
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-xs font-medium',
                pack.status === 'PASSED' && 'bg-emerald-500/15 text-emerald-700',
                pack.status === 'FAILED' && 'bg-destructive/15 text-destructive',
                pack.status === 'OPEN' && 'bg-muted text-muted-foreground',
              )}
            >
              {pack.status}
            </span>
          </div>

          {pack.status === 'OPEN' ? (
            <div className="relative">
              <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                className="h-12 w-full rounded-md border bg-background pl-9 pr-3 text-base"
                placeholder="Scanner article…"
                value={scan}
                onChange={(e) => setScan(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void onScan()
                }}
                autoFocus
                disabled={busy}
              />
            </div>
          ) : null}

          <ul className="space-y-2">
            {pack.lines.map((l) => {
              const done = l.qtyScanned >= l.qtyExpected
              return (
                <li
                  key={l.id}
                  className={cn(
                    'flex items-center justify-between rounded-lg border px-3 py-3 text-sm',
                    done && 'border-emerald-500/40 bg-emerald-500/5',
                  )}
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{l.variant?.title ?? l.variantId}</p>
                    <p className="text-xs text-muted-foreground">
                      {l.variant?.sku ?? l.variant?.barcode ?? ''}
                    </p>
                  </div>
                  <span className="font-mono tabular-nums">
                    {l.qtyScanned}/{l.qtyExpected}
                    {done ? <Check className="ml-1 inline size-4 text-emerald-600" /> : null}
                  </span>
                </li>
              )
            })}
          </ul>

          <div className="mt-auto flex flex-col gap-2">
            {pack.status === 'OPEN' ? (
              <Button
                size="lg"
                disabled={busy || !pack.allDone}
                onClick={() => void onComplete()}
              >
                Valider le colisage
              </Button>
            ) : null}
            {pack.status === 'PASSED' ? (
              <p className="text-center text-sm text-emerald-700 dark:text-emerald-200">
                Commande prête pour Lot / Expédition
              </p>
            ) : null}
            {pack.status !== 'OPEN' ? (
              <Button variant="outline" disabled={busy} onClick={() => void onReset()}>
                <RotateCcw className="size-4" />
                Recommencer
              </Button>
            ) : null}
            <Button variant="ghost" asChild>
              <Link to="/app/orders">Retour commandes</Link>
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-center text-sm text-muted-foreground">
          Saisissez ou scannez l’ID commande pour démarrer.
        </p>
      )}
    </div>
  )
}
