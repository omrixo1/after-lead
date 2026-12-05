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
 return <div className="p-6 text-center text-tone-critical-fg">{error}</div>
 }
 if (!data) {
 return <div className="p-6 text-center text-ink-secondary">{t('courierUi.loading')}</div>
 }

 return (
 <div className="mx-auto min-h-dvh max-w-lg bg-surface-1 pb-10">
 <header className="sticky top-0 z-10 border-b border-default bg-surface-2 px-4 py-3 border-default">
 <p className="text-body-xs uppercase tracking-wide text-ink-secondary">{t('courierUi.route')}</p>
 <h1 className="text-heading-lg">{data.code}</h1>
 <p className="text-page-title text-ink-secondary">
 {data.carrier ?? t('courierUi.deliveryFallback')} ·{' '}
 {t('courierUi.parcelsCount', { count: data.items.length })}
 </p>
 </header>
 <ul className="divide-y divide-default dark:divide-white/10">
 {data.items.map((it) => (
 <li key={it.orderId}>
 <Link
 to={`/courier/m/${token}/o/${it.orderId}`}
 className={cn(
 'block px-4 py-3 active:bg-surface-hover active:bg-surface/5',
 it.cancelled && 'bg-tone-critical bg-tone-critical-fg/30',
 )}
 >
 <div className="flex items-start justify-between gap-2">
 <div>
 <p className="font-medium text-ink text-ink-disabled">
 {it.customerName}
 </p>
 <p className="text-body-md text-ink-secondary">
 #{it.ref ?? it.orderId.slice(-6)} · {govLabel(it.gov) || it.city}
 </p>
 </div>
 <div className="text-end">
 {it.cancelled ? (
 <span className="text-badge text-tone-critical-fg">{t('courierUi.cancelledBadge')}</span>
 ) : (
 <span className="text-body-md font-semibold text-tone-critical-fg tabular-nums">
 {formatMoney(it.total, it.currency)}
 </span>
 )}
 <p className="text-body-xs text-ink-disabled">{statusLabel(it.status)}</p>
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

 if (loading) return <div className="p-6 text-center text-ink-secondary">{t('courierUi.loading')}</div>

 if (cancelled) {
 return (
 <div className="flex min-h-dvh items-center justify-center bg-tone-critical-fg p-6 text-center text-ink">
 <div>
 <p className="text-3xl font-medium">{t('courierUi.cancelledBadge')}</p>
 <p className="mt-2 text-lg">{t('courierUi.doNotDeliver')}</p>
 <Link to={`/courier/m/${token}`} className="mt-8 inline-block underline">
 {t('courierUi.backToRoute')}
 </Link>
 </div>
 </div>
 )
 }

 if (!order) {
 return <div className="p-6 text-center text-tone-critical-fg">{error || t('courierUi.notFound')}</div>
 }

 const mapsQ = encodeURIComponent(
 [order.address, order.city, order.gov].filter(Boolean).join(', '),
 )

 return (
 <div className="mx-auto min-h-dvh max-w-lg bg-surface pb-10 bg-surface-0">
 <div className="border-b border-default px-4 py-4 border-default">
 <Link to={`/courier/m/${token}`} className="text-body-sm text-ink-secondary">
 ← {order.ref ? `#${order.ref}` : t('courierUi.route')}
 </Link>
 <h1 className="mt-1 text-page-title">{order.customerName}</h1>
 <p className="mt-1 text-display-sm tabular-nums tracking-tight">{order.phone}</p>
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
 <p className="mt-3 text-body-md text-ink text-ink-disabled">
 {[order.address, order.city, govLabel(order.gov)].filter(Boolean).join(' · ')}
 </p>
 <p className="mt-2 text-chart-value">
 <span className="text-tone-critical-fg">
 {t('courierUi.cod', { amount: formatMoneyAmount(order.total), currency: order.currency })}
 </span>
 </p>
 </div>

 {done ? (
 <div className="p-6 text-center">
 <p className="text-heading-lg text-tone-success-fg">
 {t('courierUi.updated', { status: (t(`workflow.status.${done}` as MessageKey) as string | undefined) ?? done })}
 </p>
 <Link to={`/courier/m/${token}`} className="mt-4 inline-block text-body-md underline">
 {t('courierUi.nextParcel')}
 </Link>
 </div>
 ) : (
 <div className="space-y-3 p-4">
 {error ? <p className="text-button text-tone-critical-fg">{error}</p> : null}
 <button
 type="button"
 disabled={busy}
 onClick={() => void submit('delivered')}
 className="flex h-12 w-full items-center justify-center rounded-xl bg-tone-success-fg text-heading-lg text-ink disabled:opacity-50"
 >
 {t('courierUi.delivered')}
 </button>
 <div className="space-y-2 rounded-xl border border-default p-3 border-default">
 <input
 value={reason}
 onChange={(e) => setReason(e.target.value)}
 placeholder={t('courierUi.failReasonPh')}
 className="h-10 w-full rounded-lg border border-default px-3 text-button border-default dark:bg-transparent"
 />
 <button
 type="button"
 disabled={busy}
 onClick={() => void submit('failed')}
 className="flex h-11 w-full items-center justify-center rounded-xl bg-tone-critical-fg text-body-md text-ink disabled:opacity-50"
 >
 {t('courierUi.failed')}
 </button>
 </div>
 <div className="space-y-2 rounded-xl border border-default p-3 border-default">
 <input
 type="datetime-local"
 value={callbackAt}
 onChange={(e) => setCallbackAt(e.target.value)}
 className="h-10 w-full rounded-lg border border-default px-3 text-button border-default dark:bg-transparent"
 />
 <button
 type="button"
 disabled={busy}
 onClick={() => void submit('postponed')}
 className="flex h-11 w-full items-center justify-center rounded-xl border border-default text-body-md border-default"
 >
 {t('courierUi.postponed')}
 </button>
 </div>
 </div>
 )}
 </div>
 )
}
