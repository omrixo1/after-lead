import { useEffect, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  fetchIntigoRegions,
  intigoCancel,
  intigoChangeAddress,
  intigoChangePhone,
  intigoChangePrice,
  intigoExchange,
  intigoPatchParcel,
  intigoRelance,
  intigoReportDelay,
  intigoReroute,
  type IntigoRegion,
} from '@/lib/intigo-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { formatMoney } from '@/lib/money'
import { cn } from '@/lib/utils'

type ActionId =
  | 'relance'
  | 'reportDelay'
  | 'changeAddress'
  | 'changePhone'
  | 'changePrice'
  | 'patch'
  | 'reroute'
  | 'exchange'
  | 'cancel'

const ACTION_LABEL: Record<ActionId, MessageKey> = {
  relance: 'orders.intigo.relance',
  reportDelay: 'orders.intigo.reportDelay',
  changeAddress: 'orders.intigo.changeAddress',
  changePhone: 'orders.intigo.changePhone',
  changePrice: 'orders.intigo.changePrice',
  patch: 'orders.intigo.fullUpdate',
  reroute: 'orders.intigo.reroute',
  exchange: 'orders.intigo.exchange',
  cancel: 'orders.intigo.cancel',
}

const inputClass =
  'h-9 w-full rounded-lg border border-neutral-200 bg-white px-2.5 text-[13px] font-normal text-neutral-900 outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-100'

type Props = {
  orderId: string
  trackingNumber: string | null
  carrierStatusRaw?: string | null
  /** Last carrier poll / sync timestamp (ISO). */
  carrierUpdatedAt?: string | null
  uiStatus: string
  districtFallback?: string | null
  deliveryFee?: number | null
  deliveryAttempts?: number
  onDone?: () => void
}

/**
 * Actions transporteur Intigo (drawer commande + file Relance livraison).
 * Chaque action écrit un événement + un audit côté serveur.
 */
export function IntigoOrderActions({
  orderId,
  trackingNumber,
  carrierStatusRaw,
  carrierUpdatedAt,
  uiStatus,
  districtFallback,
  deliveryFee,
  deliveryAttempts,
  onDone,
}: Props) {
  const { t, formatDate } = useI18n()
  const { token } = useAuth()
  const [action, setAction] = useState<ActionId | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null)
  const [feePrompt, setFeePrompt] = useState<{ fee: number | null } | null>(null)
  const [cities, setCities] = useState<IntigoRegion[]>([])
  const [form, setForm] = useState({
    address: '',
    phone: '',
    price: '',
    recipient: '',
    description: '',
    canOpen: true,
    cityId: '',
    exchangePrice: '',
  })

  const code = carrierStatusRaw ? Number(carrierStatusRaw) : null

  useEffect(() => {
    if (!token || action !== 'reroute') return
    fetchIntigoRegions(token, 'city')
      .then((res) => setCities(res.items))
      .catch(() => setCities([]))
  }, [token, action])

  if (!trackingNumber) return null

  async function run(fn: () => Promise<{ message?: string }>, closeOnOk = true) {
    if (!token || busy) return
    setBusy(true)
    setNotice(null)
    try {
      const res = await fn()
      setNotice({ tone: 'ok', text: res.message || t('orders.intigo.done') })
      if (closeOnOk) setAction(null)
      onDone?.()
    } catch (err) {
      setNotice({ tone: 'err', text: err instanceof Error ? err.message : t('common.error') })
    } finally {
      setBusy(false)
    }
  }

  function onRelance(acceptFee: boolean, acceptedFee?: number | null) {
    if (!token) return
    setBusy(true)
    intigoRelance(token, orderId, acceptFee, acceptedFee)
      .then((res) => {
        if (res.needsFee) {
          setFeePrompt({ fee: res.fee ?? null })
          return
        }
        setNotice({ tone: 'ok', text: res.message || t('orders.intigo.done') })
        onDone?.()
      })
      .catch((err: Error) => setNotice({ tone: 'err', text: err.message }))
      .finally(() => setBusy(false))
  }

  function submit() {
    if (!token || !action) return
    switch (action) {
      case 'cancel':
        void run(() => intigoCancel(token, orderId))
        return
      case 'reportDelay':
        void run(() => intigoReportDelay(token, orderId))
        return
      case 'changeAddress':
        void run(() => intigoChangeAddress(token, orderId, { address: form.address.trim() }))
        return
      case 'changePhone':
        void run(() => intigoChangePhone(token, orderId, form.phone.trim()))
        return
      case 'changePrice':
        void run(() => intigoChangePrice(token, orderId, Number(form.price)))
        return
      case 'patch':
        void run(() =>
          intigoPatchParcel(token, orderId, {
            recipient_name: form.recipient.trim() || undefined,
            phone1: form.phone.trim() || undefined,
            destination_address: form.address.trim() || undefined,
            price: form.price ? Number(form.price) : undefined,
            description: form.description.trim() || undefined,
            can_open: form.canOpen,
          }),
        )
        return
      case 'reroute':
        void run(() =>
          intigoReroute(token, orderId, {
            client_name: form.recipient.trim(),
            client_phone: form.phone.trim(),
            address: form.address.trim(),
            city_id: Number(form.cityId),
            price: Number(form.price),
          }),
        )
        return
      case 'exchange':
        void run(async () => {
          const res = await intigoExchange(token, orderId, {
            exchange_price: Number(form.exchangePrice),
            description: form.description.trim(),
          })
          return {
            message: res.exchangeNid
              ? t('orders.intigo.exchangeCreated', { nid: res.exchangeNid })
              : res.message,
          }
        })
        return
      default:
        return
    }
  }

  const actions: ActionId[] = []
  if (uiStatus === 'deliveryFailed' || code === 2100 || code === 2001) actions.push('relance')
  actions.push('reportDelay', 'changeAddress', 'changePhone', 'changePrice')
  if (code === 1000) actions.push('patch')
  if (code === 2001 || code === 2100 || code === 6000) actions.push('reroute')
  if (uiStatus === 'delivered' || uiStatus === 'paid') actions.push('exchange')
  actions.push('cancel')

  return (
    <div className="mt-4 rounded-xl border border-violet-200 bg-violet-50/60 p-3 dark:border-violet-500/20 dark:bg-violet-500/[0.06]">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-violet-700 dark:text-violet-300">
          {t('orders.intigo.section')}
        </span>
        <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
          {trackingNumber}
        </code>
        {carrierStatusRaw ? (
          <span className="text-[11px] text-neutral-500">
            {t('orders.intigo.statusCode')} : {carrierStatusRaw}
          </span>
        ) : null}
        {districtFallback ? (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
            {t('orders.intigo.districtFallback')}
          </span>
        ) : null}
      </div>
      <dl className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-neutral-600 dark:text-neutral-300">
        <span>
          {t('orders.intigo.attempts')} : {deliveryAttempts ?? 0}
        </span>
        {deliveryFee != null ? (
          <span>
            {t('orders.intigo.deliveryFee')} : {formatMoney(Number(deliveryFee))}
          </span>
        ) : null}
        {carrierUpdatedAt ? (
          <span>
            {t('orders.intigo.lastSync')} : {formatDate(carrierUpdatedAt)}
          </span>
        ) : null}
      </dl>
      <div className="flex flex-wrap gap-1.5">
        {actions.map((id) =>
          id === 'relance' ? (
            <Button
              key={id}
              type="button"
              size="sm"
              variant="primary"
              loading={busy}
              onClick={() => onRelance(false)}
            >
              {t(ACTION_LABEL[id])}
            </Button>
          ) : (
            <Button
              key={id}
              type="button"
              size="sm"
              variant={id === 'cancel' ? 'destructive' : 'secondary'}
              disabled={busy}
              onClick={() => {
                setNotice(null)
                setAction(id)
              }}
            >
              {t(ACTION_LABEL[id])}
            </Button>
          ),
        )}
      </div>
      {notice ? (
        <p
          className={cn(
            'mt-2 rounded-lg px-2.5 py-1.5 text-[12px]',
            notice.tone === 'ok'
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200'
              : 'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-200',
          )}
          role="status"
        >
          {notice.text}
        </p>
      ) : null}

      <Dialog open={feePrompt !== null} onOpenChange={(open) => !open && setFeePrompt(null)}>
        <DialogContent className="gap-4 sm:max-w-[420px]">
          <DialogHeader className="px-5 pt-5">
            <DialogTitle>{t('orders.intigo.relanceFeeTitle')}</DialogTitle>
            <DialogDescription>
              {t('orders.intigo.relanceFeeBody', {
                fee: feePrompt?.fee != null ? formatMoney(Number(feePrompt.fee)) : t('orders.intigo.relanceFeeUnknown'),
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              size="sm"
              loading={busy}
              onClick={() => {
                setFeePrompt(null)
                onRelance(true, feePrompt?.fee)
              }}
            >
              {t('orders.intigo.relanceSend')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={action !== null} onOpenChange={(open) => !open && setAction(null)}>
        {action ? (
          <DialogContent className="gap-4 sm:max-w-[440px]">
            <DialogHeader className="px-5 pt-5">
              <DialogTitle>{t(ACTION_LABEL[action])}</DialogTitle>
              {action === 'cancel' ? (
                <DialogDescription>{t('orders.intigo.cancelConfirm')}</DialogDescription>
              ) : null}
            </DialogHeader>
            <div className="px-5 grid gap-3 py-1">
              {action === 'changeAddress' || action === 'patch' || action === 'reroute' ? (
                <label className="grid gap-1 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200">
                  {t('orders.intigo.newAddress')}
                  <input
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className={inputClass}
                  />
                </label>
              ) : null}
              {action === 'patch' || action === 'reroute' || action === 'exchange' ? (
                <label className="grid gap-1 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200">
                  {action === 'exchange' ? t('orders.intigo.description') : t('orders.intigo.recipient')}
                  {action === 'exchange' ? (
                    <input
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      className={inputClass}
                    />
                  ) : (
                    <input
                      value={form.recipient}
                      onChange={(e) => setForm({ ...form, recipient: e.target.value })}
                      className={inputClass}
                    />
                  )}
                </label>
              ) : null}
              {action === 'changePhone' || action === 'patch' || action === 'reroute' ? (
                <label className="grid gap-1 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200">
                  {t('orders.intigo.newPhone')}
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className={inputClass}
                    inputMode="tel"
                  />
                </label>
              ) : null}
              {action === 'changePrice' || action === 'patch' || action === 'reroute' ? (
                <label className="grid gap-1 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200">
                  {t('orders.intigo.newPrice')}
                  <input
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    className={inputClass}
                    inputMode="decimal"
                  />
                </label>
              ) : null}
              {action === 'reroute' ? (
                <label className="grid gap-1 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200">
                  {t('orders.intigo.city')}
                  <select
                    value={form.cityId}
                    onChange={(e) => setForm({ ...form, cityId: e.target.value })}
                    className={inputClass}
                    aria-label={t('orders.intigo.city')}
                  >
                    <option value="">{t('orders.intigo.city')}</option>
                    {cities.map((c) => (
                      <option key={c.id} value={c.externalId}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {action === 'patch' ? (
                <>
                  <label className="grid gap-1 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200">
                    {t('orders.intigo.description')}
                    <input
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      className={inputClass}
                    />
                  </label>
                  <label className="flex items-center gap-2 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200">
                    <input
                      type="checkbox"
                      checked={form.canOpen}
                      onChange={(e) => setForm({ ...form, canOpen: e.target.checked })}
                      className="size-4 accent-neutral-900"
                    />
                    {t('orders.intigo.canOpen')}
                  </label>
                </>
              ) : null}
              {action === 'exchange' ? (
                <label className="grid gap-1 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200">
                  {t('orders.intigo.newPrice')}
                  <input
                    value={form.exchangePrice}
                    onChange={(e) => setForm({ ...form, exchangePrice: e.target.value })}
                    className={inputClass}
                    inputMode="decimal"
                  />
                </label>
              ) : null}
              {notice?.tone === 'err' ? (
                <p className="rounded-lg bg-red-100 px-2.5 py-1.5 text-[12px] text-red-800 dark:bg-red-500/15 dark:text-red-200" role="alert">
                  {notice.text}
                </p>
              ) : null}
            </div>
            <DialogFooter>
              <Button
                type="button"
                size="sm"
                variant={action === 'cancel' ? 'destructive' : 'primary'}
                loading={busy}
                onClick={submit}
              >
                {action === 'exchange' ? t('orders.intigo.create') : t('orders.intigo.apply')}
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  )
}
