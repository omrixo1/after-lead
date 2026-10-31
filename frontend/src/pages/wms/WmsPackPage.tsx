import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Check, Loader2, RotateCcw, ScanBarcode } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { WmsOfflineBanner } from '@/components/wms/WmsOfflineBanner'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import {
  completeWmsPack,
  markWmsPackMissing,
  resetWmsPack,
  scanWmsPack,
  startWmsPack,
  type WmsPackVerification,
} from '@/lib/inventory-api'
import { scanBeep } from '@/lib/scan-sounds'
import { cn } from '@/lib/utils'

const MISSING_LABELS = {
  RUPTURE: 'Rupture',
  DAMAGED: 'Endommagé',
  NOT_FOUND: 'Introuvable',
} as const

/**
 * Station colisage : scanner chaque article de la commande
 * avant passage en Prêt à expédier (si wmsPackVerify).
 */
export function WmsPackPage() {
  const { token } = useAuth()
  const { t } = useI18n()
  const [params, setParams] = useSearchParams()
  const orderId = params.get('orderId')?.trim() || ''
  const [inputOrder, setInputOrder] = useState(orderId)
  const [pack, setPack] = useState<WmsPackVerification | null>(null)
  const [scan, setScan] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [okMsg, setOkMsg] = useState<string | null>(null)
  const [wrongFlash, setWrongFlash] = useState(false)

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
    setWrongFlash(false)
    try {
      const res = await scanWmsPack(token, orderId, scan.trim())
      setPack(res.pack)
      setScan('')
      if (res.ok) {
        scanBeep('ok')
        setOkMsg('Scan OK')
      } else {
        scanBeep('err')
        setWrongFlash(res.code === 'WRONG_ITEM')
        setError(res.message)
      }
    } catch (e) {
      scanBeep('err')
      setError(e instanceof Error ? e.message : 'Scan refusé')
    } finally {
      setBusy(false)
    }
  }

  const onMissing = async (lineId: string, reason: keyof typeof MISSING_LABELS) => {
    if (!token || !orderId) return
    setBusy(true)
    try {
      setPack(await markWmsPackMissing(token, orderId, lineId, reason))
      setOkMsg(`Manquant : ${MISSING_LABELS[reason]}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur manquant')
    } finally {
      setBusy(false)
    }
  }

  const onComplete = async () => {
    if (!token || !orderId) return
    setBusy(true)
    setError(null)
    try {
      const v = await completeWmsPack(token, orderId)
      setPack(v)
      if (v.status === 'PASSED') {
        scanBeep('ok')
        setOkMsg('Colisage validé')
      } else {
        scanBeep('err')
        setOkMsg('Échec — quantités incorrectes')
      }
    } catch (e) {
      scanBeep('warn')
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
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-1">
          <Link to="/app/orders?stage=packing">← En préparation</Link>
        </Button>
        <h1 className="text-lg font-semibold tracking-tight">{t('wms.pack.title')}</h1>
        <p className="text-xs text-muted-foreground">{t('wms.pack.subtitle')}</p>
      </header>

      {!orderId ? (
        <div className="flex gap-2">
          <input
            className="h-11 flex-1 rounded-md border bg-background px-3"
            placeholder="ID / réf commande"
            value={inputOrder}
            onChange={(e) => setInputOrder(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && inputOrder.trim()) void load(inputOrder.trim())
            }}
          />
          <Button disabled={busy || !inputOrder.trim()} onClick={() => void load(inputOrder.trim())}>
            Ouvrir
          </Button>
        </div>
      ) : null}

      <WmsOfflineBanner />

      {error ? (
        <p
          className={cn(
            'mb-3 rounded-md border px-3 py-2 text-sm',
            wrongFlash
              ? 'border-red-600 bg-red-600 text-white'
              : 'border-destructive/40 bg-destructive/10 text-destructive',
          )}
        >
          {error}
        </p>
      ) : null}
      {okMsg ? (
        <p className="mb-3 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-800 dark:text-emerald-200">
          {okMsg}
        </p>
      ) : null}

      {pack ? (
        <div className="flex flex-1 flex-col gap-4">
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
              disabled={pack.status === 'PASSED'}
            />
          </div>

          <ul className="space-y-2">
            {pack.lines.map((l) => {
              const done = l.qtyScanned >= l.qtyExpected || Boolean(l.missingReason)
              return (
                <li
                  key={l.id}
                  className={cn(
                    'rounded-lg border px-3 py-3 text-sm',
                    done ? 'bg-emerald-500/10' : 'bg-card',
                  )}
                >
                  <div className="flex justify-between gap-2">
                    <span className="font-medium">{l.variant?.title ?? l.variantId}</span>
                    <span className="font-mono">
                      {l.qtyScanned}/{l.qtyExpected}
                    </span>
                  </div>
                  {l.missingReason ? (
                    <p className="mt-1 text-xs text-amber-800 dark:text-amber-200">
                      Manquant ·{' '}
                      {MISSING_LABELS[l.missingReason as keyof typeof MISSING_LABELS] ??
                        l.missingReason}
                    </p>
                  ) : null}
                  {!done ? (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {(Object.keys(MISSING_LABELS) as Array<keyof typeof MISSING_LABELS>).map(
                        (r) => (
                          <Button
                            key={r}
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => void onMissing(l.id, r)}
                          >
                            {MISSING_LABELS[r]}
                          </Button>
                        ),
                      )}
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>

          <div className="flex gap-2">
            <Button
              className="flex-1"
              disabled={busy || pack.status === 'PASSED' || !pack.allDone}
              onClick={() => void onComplete()}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              Valider colisage
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => void onReset()}>
              <RotateCcw className="size-4" />
            </Button>
          </div>
          {pack.status === 'PASSED' ? (
            <p className="text-center text-sm font-medium text-emerald-700 dark:text-emerald-300">
              PASSED — prêt pour le lot / Prêt à expédier
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
