import { formatMoney, formatMoneyAmount } from '@afterlead/shared'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { MapPin, Phone } from 'lucide-react'

import {
  fetchCourierManifest,
  type CourierManifestView,
} from '@/lib/scan-api'
import { Button } from '@/components/ui/button'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useGovernorateLabel } from '@/lib/governorate-labels'
import { cn } from '@/lib/utils'

function useStatusLabel() {
  const { t } = useI18n()
  return (status: string) => (t(`workflow.status.${status}` as MessageKey) as string | undefined) ?? status
}

export function CourierManifestPage() {
  const { t } = useI18n()
  const govLabel = useGovernorateLabel()
  const statusLabel = useStatusLabel()
  const { token } = useParams<{ token: string }>()
  const [data, setData] = useState<CourierManifestView | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    fetchCourierManifest(token)
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : t('courierUi.error')))
  }, [token, t])

  if (error) {
    return <div className="p-6 text-center text-red-600">{error}</div>
  }
  if (!data) {
    return <div className="p-6 text-center text-neutral-500">{t('courierUi.loading')}</div>
  }

  return (
    <div className="mx-auto min-h-dvh max-w-lg bg-surface-1 pb-10">
      <header className="sticky top-0 z-10 border-b border-neutral-200 bg-surface-2 px-4 py-3 dark:border-white/10">
        <p className="text-[11px] uppercase tracking-wide text-neutral-500">{t('courierUi.route')}</p>
        <h1 className="text-[18px] font-semibold">{data.code}</h1>
        <p className="text-[13px] text-neutral-500">
          {data.carrier ?? t('courierUi.deliveryFallback')} ·{' '}
          {t('courierUi.parcelsCount', { count: data.items.length })}
        </p>
      </header>
      <ul className="divide-y divide-neutral-200 dark:divide-white/10">
        {data.items.map((it) => (
          <li key={it.orderId}>
            <Link
              to={`/courier/m/${token}/o/${it.orderId}`}
              className={cn(
                'block px-4 py-3 active:bg-neutral-100 dark:active:bg-white/5',
                it.cancelled && 'bg-red-50 dark:bg-red-950/30',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium text-neutral-900 dark:text-neutral-50">
                    {it.customerName}
                  </p>
                  <p className="text-[13px] text-neutral-500">
                    #{it.ref ?? it.orderId.slice(-6)} · {govLabel(it.gov) || it.city}
                  </p>
                </div>
                <div className="text-end">
                  {it.cancelled ? (
                    <span className="text-[11px] font-bold text-red-600">{t('courierUi.cancelledBadge')}</span>
                  ) : (
                    <span className="text-[13px] font-semibold text-red-700 tabular-nums">
                      {formatMoney(it.total, it.currency)}
                    </span>
                  )}
                  <p className="text-[11px] text-neutral-400">{statusLabel(it.status)}</p>
                </div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function CourierOrderPage() {
  const { t } = useI18n()
  const govLabel = useGovernorateLabel()
  const { token, orderId } = useParams<{ token: string; orderId: string }>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [cancelled, setCancelled] = useState(false)
  const [order, setOrder] = useState<CourierManifestView['items'][number] | null>(null)
  const [busy, setBusy] = useState(false)
  const [reason, setReason] = useState('')
  const [callbackAt, setCallbackAt] = useState('')
  const [done, setDone] = useState<string | null>(null)

  useEffect(() => {
    if (!token || !orderId) return
    setLoading(true)
    import('@/lib/scan-api')
      .then(({ fetchCourierOrder }) => fetchCourierOrder(token, orderId))
      .then((res) => {
        if (res.cancelled) {
          setCancelled(true)
          setError(res.message || t('courierUi.cancelledDoNotDeliver'))
        }
        setOrder({
          orderId: res.order.id || orderId,
          ref: res.order.ref ?? null,
          status: res.order.status,
          cancelled: res.cancelled,
          customerName: res.order.customerName,
          phone: res.order.phone,
          city: res.order.city,
          gov: res.order.gov,
          address: res.order.address,
          total: res.order.total,
          currency: res.order.currency,
          isCod: res.order.isCod,
          trackingNumber: res.order.trackingNumber,
        })
      })
      .catch((e) => setError(e instanceof Error ? e.message : t('courierUi.error')))
      .finally(() => setLoading(false))
  }, [token, orderId, t])

  async function submit(outcome: 'delivered' | 'failed' | 'postponed') {
    if (!token || !orderId || busy) return
    setBusy(true)
    try {
      const { postCourierOutcome } = await import('@/lib/scan-api')
      const res = await postCourierOutcome(token, orderId, {
        outcome,
        amount: order?.total,
        reason: reason || undefined,
        callbackAt: outcome === 'postponed' && callbackAt ? callbackAt : undefined,
      })
      setDone(res.status)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('courierUi.error'))
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <div className="p-6 text-center text-neutral-500">{t('courierUi.loading')}</div>

  if (cancelled) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-red-600 p-6 text-center text-white">
        <div>
          <p className="text-3xl font-bold">{t('courierUi.cancelledBadge')}</p>
          <p className="mt-2 text-lg">{t('courierUi.doNotDeliver')}</p>
          <Link to={`/courier/m/${token}`} className="mt-8 inline-block underline">
            {t('courierUi.backToRoute')}
          </Link>
        </div>
      </div>
    )
  }

  if (!order) {
    return <div className="p-6 text-center text-red-600">{error || t('courierUi.notFound')}</div>
  }

  const mapsQ = encodeURIComponent(
    [order.address, order.city, order.gov].filter(Boolean).join(', '),
  )

  return (
    <div className="mx-auto min-h-dvh max-w-lg bg-white pb-10 dark:bg-neutral-950">
      <div className="border-b border-neutral-200 px-4 py-4 dark:border-white/10">
        <Link to={`/courier/m/${token}`} className="text-[12px] text-neutral-500">
          ← {order.ref ? `#${order.ref}` : t('courierUi.route')}
        </Link>
        <h1 className="mt-1 text-[22px] font-semibold leading-tight">{order.customerName}</h1>
        <p className="mt-1 text-[28px] font-bold tabular-nums tracking-tight">{order.phone}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="lg" asChild>
            <a href={`tel:${order.phone.replace(/\s/g, '')}`}>
              <Phone className="size-4" />
              {t('courierUi.call')}
            </a>
          </Button>
          <Button size="lg" variant="secondary" asChild>
            <a href={`https://maps.google.com/?q=${mapsQ}`} target="_blank" rel="noreferrer">
              <MapPin className="size-4" />
              {t('courierUi.maps')}
            </a>
          </Button>
        </div>
        <p className="mt-3 text-[14px] text-neutral-600 dark:text-neutral-300">
          {[order.address, order.city, govLabel(order.gov)].filter(Boolean).join(' · ')}
        </p>
        <p className="mt-2 text-[20px] font-bold">
          <span className="text-red-700">
            {t('courierUi.cod', { amount: formatMoneyAmount(order.total), currency: order.currency })}
          </span>
        </p>
      </div>

      {done ? (
        <div className="p-6 text-center">
          <p className="text-[16px] font-semibold text-emerald-700">
            {t('courierUi.updated', { status: (t(`workflow.status.${done}` as MessageKey) as string | undefined) ?? done })}
          </p>
          <Link to={`/courier/m/${token}`} className="mt-4 inline-block text-[14px] underline">
            {t('courierUi.nextParcel')}
          </Link>
        </div>
      ) : (
        <div className="space-y-3 p-4">
          {error ? <p className="text-[13px] text-red-600">{error}</p> : null}
          <button
            type="button"
            disabled={busy}
            onClick={() => void submit('delivered')}
            className="flex h-12 w-full items-center justify-center rounded-xl bg-emerald-600 text-[15px] font-semibold text-white disabled:opacity-50"
          >
            {t('courierUi.delivered')}
          </button>
          <div className="space-y-2 rounded-xl border border-neutral-200 p-3 dark:border-white/10">
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('courierUi.failReasonPh')}
              className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-[13px] dark:border-white/10 dark:bg-transparent"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void submit('failed')}
              className="flex h-11 w-full items-center justify-center rounded-xl bg-red-600 text-[14px] font-semibold text-white disabled:opacity-50"
            >
              {t('courierUi.failed')}
            </button>
          </div>
          <div className="space-y-2 rounded-xl border border-neutral-200 p-3 dark:border-white/10">
            <input
              type="datetime-local"
              value={callbackAt}
              onChange={(e) => setCallbackAt(e.target.value)}
              className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-[13px] dark:border-white/10 dark:bg-transparent"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void submit('postponed')}
              className="flex h-11 w-full items-center justify-center rounded-xl border border-neutral-300 text-[14px] font-semibold dark:border-white/20"
            >
              {t('courierUi.postponed')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
