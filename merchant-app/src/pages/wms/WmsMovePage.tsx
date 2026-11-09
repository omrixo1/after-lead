import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRightLeft, ChevronLeft, Loader2, ScanBarcode } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import {
  fetchWmsTree,
  fetchWarehouses,
  resolveWmsBarcode,
  wmsMoveStock,
} from '@/lib/inventory-api'
import { scanBeep } from '@/lib/scan-sounds'

/**
 * Déplacer : scan emplacement source → produit → qty → emplacement cible.
 */
export function WmsMovePage() {
  const { token } = useAuth()
  const { t } = useI18n()
  const [step, setStep] = useState<'from' | 'product' | 'qty' | 'to'>('from')
  const [scan, setScan] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [okMsg, setOkMsg] = useState<string | null>(null)
  const [fromLoc, setFromLoc] = useState<{ id: string; code: string } | null>(null)
  const [toLoc, setToLoc] = useState<{ id: string; code: string } | null>(null)
  const [variant, setVariant] = useState<{
    id: string
    title: string
    sku: string | null
  } | null>(null)
  const [qty, setQty] = useState(1)
  const [params] = useSearchParams()

  useEffect(() => {
    if (!token) return
    const from = params.get('from')
    const sku = params.get('sku')
    const q = Number(params.get('qty') || '')
    if (Number.isFinite(q) && q > 0) setQty(q)
    if (!from && !sku) return
    let cancelled = false
    void (async () => {
      if (from) {
        const loc = await resolveLocation(from)
        if (!cancelled && loc) {
          setFromLoc(loc)
          setStep('product')
        }
      }
      if (sku) {
        const { variant: v } = await resolveWmsBarcode(token, sku)
        if (!cancelled && v) {
          setVariant({ id: v.id, title: v.title, sku: v.sku })
          setStep('to')
        }
      }
    })()
    return () => {
      cancelled = true
    }
    // Prefill once from the removal dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const resolveLocation = async (code: string) => {
    if (!token) return null
    const whs = await fetchWarehouses(token)
    for (const wh of whs.filter((w) => w.kind !== 'EXTERNAL_FULFILLMENT')) {
      const tree = await fetchWmsTree(token, wh.id)
      for (const z of tree.zones) {
        const hit = z.locations.find(
          (l) =>
            l.code.toUpperCase() === code.toUpperCase() ||
            l.barcode?.toUpperCase() === code.toUpperCase(),
        )
        if (hit) return { id: hit.id, code: hit.code }
      }
    }
    return null
  }

  const onScan = async () => {
    if (!token || !scan.trim()) return
    const raw = scan.trim()
    setScan('')
    setBusy(true)
    setError(null)
    setOkMsg(null)
    try {
      if (step === 'from' || step === 'to') {
        const loc = await resolveLocation(raw)
        if (!loc) {
          scanBeep('err')
          setError('Emplacement inconnu')
          return
        }
        scanBeep('ok')
        if (step === 'from') {
          setFromLoc(loc)
          setStep('product')
        } else {
          setToLoc(loc)
          setStep('qty')
        }
      } else if (step === 'product') {
        const { variant: v } = await resolveWmsBarcode(token, raw)
        if (!v) {
          scanBeep('err')
          setError('Produit inconnu')
          return
        }
        scanBeep('ok')
        setVariant({ id: v.id, title: v.title, sku: v.sku })
        setStep('to')
      }
    } catch (e) {
      scanBeep('err')
      setError(e instanceof Error ? e.message : 'Erreur')
    } finally {
      setBusy(false)
    }
  }

  const confirmMove = async () => {
    if (!token || !fromLoc || !toLoc || !variant) return
    setBusy(true)
    try {
      const res = await wmsMoveStock(token, {
        fromLocationId: fromLoc.id,
        toLocationId: toLoc.id,
        variantId: variant.id,
        qty,
      })
      scanBeep('ok')
      setOkMsg(`${res.qty}× déplacé ${res.from} → ${res.to}`)
      setFromLoc(null)
      setToLoc(null)
      setVariant(null)
      setQty(1)
      setStep('from')
    } catch (e) {
      scanBeep('err')
      setError(e instanceof Error ? e.message : 'Échec déplacement')
    } finally {
      setBusy(false)
    }
  }

  const stepLabel =
    step === 'from'
      ? 'Scanner emplacement source'
      : step === 'product'
        ? 'Scanner produit'
        : step === 'to'
          ? 'Scanner emplacement cible'
          : 'Confirmer quantité'

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-lg flex-col bg-background px-4 pb-8 pt-4">
      <header className="mb-4 flex items-center gap-2">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/app/products/locations">
            <ChevronLeft className="size-5" />
          </Link>
        </Button>
        <div>
          <h1 className="text-lg font-semibold tracking-tight">{t('wms.move.title')}</h1>
          <p className="text-xs text-muted-foreground">{stepLabel}</p>
        </div>
      </header>

      {error ? (
        <p className="mb-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {okMsg ? (
        <p className="mb-3 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm">
          {okMsg}
        </p>
      ) : null}

      <div className="rounded-xl border bg-card p-4 shadow-sm">
        <ul className="mb-4 space-y-1 text-sm">
          <li>
            De : <span className="font-mono font-semibold">{fromLoc?.code ?? '—'}</span>
          </li>
          <li>
            Produit : <span className="font-medium">{variant?.title ?? '—'}</span>
          </li>
          <li>
            Vers : <span className="font-mono font-semibold">{toLoc?.code ?? '—'}</span>
          </li>
        </ul>

        {step === 'qty' || (fromLoc && variant && toLoc) ? (
          <div className="mb-3 flex items-center gap-2">
            <label className="text-sm">Qté</label>
            <input
              type="number"
              min={1}
              className="h-10 w-24 rounded-md border px-2"
              value={qty}
              onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
            />
            <Button disabled={busy || !toLoc} onClick={() => void confirmMove()}>
              <ArrowRightLeft className="size-4" />
              Confirmer
            </Button>
          </div>
        ) : null}

        <div className="relative">
          <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            className="h-12 w-full rounded-md border bg-background pl-9 pr-3 text-base"
            placeholder="Scanner…"
            value={scan}
            onChange={(e) => setScan(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void onScan()
            }}
            autoFocus
            disabled={busy}
          />
        </div>
        {busy ? <Loader2 className="mt-3 size-5 animate-spin text-muted-foreground" /> : null}
      </div>
    </div>
  )
}
