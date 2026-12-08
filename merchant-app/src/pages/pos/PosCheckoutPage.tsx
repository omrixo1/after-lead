import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { formatPosAmount, formatPosMoney } from '@/lib/pos-money'
import {
  clearPosCart,
  finalizePosSale,
  getPosRegister,
  hydratePosCart,
  loadPosCart,
  type PosCartState,
} from '@/lib/pos-api'
import { printPosReceipt } from '@/print/pos-receipt'
import { cn } from '@/lib/utils'
import { usePosDeviceKey } from '@/pages/pos/pos-device'

export function PosCheckoutPage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const navigate = useNavigate()
  const { online } = useOutletContext<{ online: boolean }>()
  const deviceKey = usePosDeviceKey()
  const cartScope =
    user?.id && user?.tenantId ? { userId: user.id, tenantId: user.tenantId } : null
  const [cart, setCart] = useState<PosCartState | null>(() => loadPosCart(cartScope))

  useEffect(() => {
    if (!cartScope) {
      setCart(null)
      return
    }
    let cancelled = false
    void hydratePosCart(cartScope).then((next) => {
      if (!cancelled) setCart(next)
    })
    return () => {
      cancelled = true
    }
  }, [cartScope?.tenantId, cartScope?.userId])

  const [method, setMethod] = useState<'CASH' | 'OTHER'>('CASH')
  const [otherNote, setOtherNote] = useState('')
  const [cashReceived, setCashReceived] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const subtotal = useMemo(
    () => (cart?.lines ?? []).reduce((s, l) => s + l.quantity * l.unitPrice, 0),
    [cart],
  )
  const discountAmount = useMemo(() => {
    if (!cart?.discountKind || cart.discountValue == null || cart.discountValue <= 0) return 0
    if (cart.discountKind === 'percent') {
      return Math.round(((subtotal * Math.min(100, cart.discountValue)) / 100) * 1000) / 1000
    }
    return Math.min(subtotal, cart.discountValue)
  }, [cart, subtotal])
  const total = Math.max(0, subtotal - discountAmount)
  const received = cashReceived ?? total
  const change = Math.max(0, received - total)

  if (!cart || cart.lines.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6">
        <p className="text-sm text-neutral-500">{t('pos.cart.empty')}</p>
        <Button type="button" variant="secondary" onClick={() => navigate('/app/pos')}>
          {t('pos.backToSell')}
        </Button>
      </div>
    )
  }

  async function finalize() {
    if (!token || !online) return
    setBusy(true)
    setError(null)
    try {
      const sale = await finalizePosSale(token, {
        deviceKey,
        lines: cart!.lines.map((l) => ({
          title: l.title,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          variantId: l.variantId,
          variantTitle: l.variantTitle,
          sku: l.sku,
          imageUrl: l.imageUrl,
          custom: l.custom,
        })),
        customerName: cart!.customerName,
        customerPhone: cart!.customerPhone,
        discountKind: cart!.discountKind,
        discountValue: cart!.discountValue,
        paymentMethod: method,
        otherNote: method === 'OTHER' ? otherNote : null,
        cashReceived: method === 'CASH' ? received : null,
      })
      clearPosCart(cartScope)
      const reg = await getPosRegister(token, deviceKey).catch(() => null)
      if (reg?.printReceipt) {
        void printPosReceipt(sale, { storeName: reg.boutiqueName, documentLocale: reg.documentLocale })
      }
      navigate(`/app/pos/ventes/${sale.id}`, { replace: true })
    } catch (e) {
      setError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-5 p-6">
      <button
        type="button"
        className="self-start text-button text-neutral-500 hover:text-neutral-800"
        onClick={() => navigate('/app/pos')}
      >
        ← {t('pos.backToSell')}
      </button>

      <div className="rounded-2xl border border-surface-border bg-surface-2 shadow-card p-5">
        <p className="text-body-md text-neutral-500">{t('pos.checkout.due')}</p>
        <p className="mt-1 text-display-md tabular-nums tracking-tight">
          {formatPosMoney(total)}
        </p>

        <div className="mt-5 grid grid-cols-2 gap-2">
          {(['CASH', 'OTHER'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMethod(m)}
              className={cn(
                'min-h-10 rounded-xl border-2 px-3 py-2 text-body-md',
                method === m
                  ? 'border-primary bg-primary/5'
                  : 'border-neutral-200 dark:border-neutral-700',
              )}
            >
              {m === 'CASH' ? t('pos.pay.cash') : t('pos.pay.other')}
            </button>
          ))}
        </div>

        {method === 'OTHER' ? (
          <input
            className="mt-3 h-10 w-full rounded-xl border border-neutral-200 px-3 text-body-md dark:border-neutral-700 dark:bg-neutral-950"
            placeholder={t('pos.pay.otherNote')}
            value={otherNote}
            onChange={(e) => setOtherNote(e.target.value)}
          />
        ) : (
          <div className="mt-4 space-y-3">
            <label className="block">
              <span className="text-label-sm text-neutral-500">{t('pos.checkout.received')}</span>
              <input
                className="mt-1 h-11 w-full rounded-xl border border-neutral-200 px-3 text-heading-lg tabular-nums dark:border-neutral-700 dark:bg-neutral-950"
                type="number"
                step="0.001"
                value={received}
                onChange={(e) => setCashReceived(Number(e.target.value))}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {[total, 50, 100, 200].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  className="h-9 rounded-lg border border-neutral-200 px-3 text-body-md tabular-nums dark:border-neutral-700"
                  onClick={() => setCashReceived(amt === total ? total : amt)}
                >
                  {amt === total ? t('pos.checkout.exact') : formatPosAmount(amt)}
                </button>
              ))}
            </div>
            <div className="flex justify-between text-body-md">
              <span className="text-neutral-500">{t('pos.checkout.change')}</span>
              <span className="font-semibold tabular-nums">{formatPosMoney(change)}</span>
            </div>
          </div>
        )}

        {!online ? (
          <p className="mt-3 text-body-md text-amber-700">{t('pos.offlineBanner')}</p>
        ) : null}
        {error ? <p className="mt-3 text-button text-red-600">{error}</p> : null}

        <Button
          type="button"
          variant="primary"
          className="mt-5 h-12 w-full text-heading-lg"
          disabled={busy || !online || (method === 'OTHER' && !otherNote.trim())}
          onClick={() => void finalize()}
        >
          {busy ? t('common.saving') : t('pos.checkout.finalize')}
        </Button>
      </div>
    </div>
  )
}
