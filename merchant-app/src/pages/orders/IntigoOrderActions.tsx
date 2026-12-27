import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { ConfirmDialog } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import { FilterSelect, FilterSelectItem } from '@afterlead/ui'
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

import {
  classifyIntigoCancel,
  intigoCancelOutcomeKey,
  parseIntigoStatusCode,
} from './intigo-cancel-policy'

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
  'h-9 w-full rounded-lg border border-surface-border bg-white px-2.5 text-body-md font-normal text-content outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-content'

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
  exchangeStatusLabel?: string | null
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
  exchangeStatusLabel,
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

  const code = parseIntigoStatusCode(carrierStatusRaw)
  const cancelPolicy = classifyIntigoCancel(code)
  const cancelOutcome = t(intigoCancelOutcomeKey(cancelPolicy))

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

  const menuActions: ActionId[] = []
  if (uiStatus === 'deliveryFailed' || code === 2100 || code === 2001) menuActions.push('relance')
  menuActions.push('reportDelay', 'changeAddress', 'changePhone', 'changePrice')
  if (code === 1000) menuActions.push('patch')
  if (code === 2001 || code === 2100 || code === 6000) menuActions.push('reroute')
  if (uiStatus === 'delivered' || uiStatus === 'paid') menuActions.push('exchange')
  const nonCancelActions = menuActions

  function pickAction(id: ActionId) {
    setNotice(null)
    if (id === 'relance') {
      onRelance(false)
      return
    }
    setAction(id)
  }

  return (
    <div className="mt-4 rounded-xl border-0 bg-info-soft/60 p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-body-xs uppercase tracking-wide text-info-strong">
          {t('orders.intigo.section')}
        </span>
        <code className="rounded bg-white px-1.5 py-0.5 font-mono text-body-xs text-content-secondary dark:bg-fill dark:text-content-secondary">
          {trackingNumber}
        </code>
        {carrierStatusRaw ? (
          <span className="text-body-xs text-content-secondary">
            {t('orders.intigo.statusCode')} : {carrierStatusRaw}
          </span>
        ) : null}
        {districtFallback ? (
          <span className="rounded-full bg-warning-soft px-2 py-0.5 text-body-xs text-warning-strong">
            {t('orders.intigo.districtFallback')}
          </span>
        ) : null}
      </div>
      <dl className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-body-sm text-content-secondary">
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
        {exchangeStatusLabel ? (
          <span>
            {t('orders.intigo.exchangeReturn')} : {exchangeStatusLabel}
          </span>
        ) : null}
      </dl>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" size="sm" variant="secondary" className="gap-1" disabled={busy}>
            {t('orders.intigo.actionsMenu')}
            <ChevronDown className="size-3.5 opacity-70" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-[14rem]">
          {nonCancelActions.map((id) => (
            <DropdownMenuItem key={id} disabled={busy} onSelect={() => pickAction(id)}>
              {t(ACTION_LABEL[id])}
            </DropdownMenuItem>
          ))}
          {cancelPolicy.cancellable ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" disabled={busy} onSelect={() => pickAction('cancel')}>
                {t(ACTION_LABEL.cancel)}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <p className="mt-2 text-body-sm text-content-secondary">{cancelOutcome}</p>
      {notice ? (
        <p
          className={cn(
            'mt-2 rounded-lg px-2.5 py-1.5 text-body-sm',
            notice.tone === 'ok'
              ? 'bg-success-soft text-success-strong'
              : 'bg-critical-soft text-critical-strong',
          )}
          role="status"
        >
          {notice.text}
        </p>
      ) : null}

      <Modal open={feePrompt !== null} onOpenChange={(open) => !open && setFeePrompt(null)}>
        <ModalContent size="sm">
          <ModalHeader
            title={t('orders.intigo.relanceFeeTitle')}
            description={t('orders.intigo.relanceFeeBody', {
              fee: feePrompt?.fee != null ? formatMoney(Number(feePrompt.fee)) : t('orders.intigo.relanceFeeUnknown'),
            })}
            onClose={() => setFeePrompt(null)}
          />
          <ModalFooter
            cancelLabel={t('common.cancel')}
            onCancel={() => setFeePrompt(null)}
            confirmLabel={t('orders.intigo.relanceSend')}
            confirmLoading={busy}
            onConfirm={() => {
              setFeePrompt(null)
              onRelance(true, feePrompt?.fee)
            }}
          />
        </ModalContent>
      </Modal>

      <ConfirmDialog
        open={action === 'cancel'}
        onOpenChange={(open) => !open && setAction(null)}
        title={t(ACTION_LABEL.cancel)}
        description={cancelOutcome}
        cancelLabel={t('common.cancel')}
        confirmLabel={
          cancelPolicy.kind === 'warehouse' ? t('orders.intigo.cancelConfirmReturn') : t(ACTION_LABEL.cancel)
        }
        loading={busy}
        destructive
        onConfirm={() => submit()}
      />

      <Modal open={action !== null && action !== 'cancel'} onOpenChange={(open) => !open && setAction(null)}>
        {action && action !== 'cancel' ? (
          <ModalContent size="sm">
            <ModalHeader title={t(ACTION_LABEL[action])} onClose={() => setAction(null)} />
            <ModalBody>
              {action === 'changeAddress' || action === 'patch' || action === 'reroute' ? (
                <div>
                  <ModalFieldLabel>{t('orders.intigo.newAddress')}</ModalFieldLabel>
                  <input
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className={inputClass}
                  />
                </div>
              ) : null}
              {action === 'patch' || action === 'reroute' || action === 'exchange' ? (
                <div>
                  <ModalFieldLabel>
                    {action === 'exchange' ? t('orders.intigo.description') : t('orders.intigo.recipient')}
                  </ModalFieldLabel>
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
                </div>
              ) : null}
              {action === 'changePhone' || action === 'patch' || action === 'reroute' ? (
                <div>
                  <ModalFieldLabel>{t('orders.intigo.newPhone')}</ModalFieldLabel>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className={inputClass}
                    inputMode="tel"
                  />
                </div>
              ) : null}
              {action === 'changePrice' || action === 'patch' || action === 'reroute' ? (
                <div>
                  <ModalFieldLabel>{t('orders.intigo.newPrice')}</ModalFieldLabel>
                  <input
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    className={inputClass}
                    inputMode="decimal"
                  />
                </div>
              ) : null}
              {action === 'reroute' ? (
                <div>
                  <ModalFieldLabel>{t('orders.intigo.city')}</ModalFieldLabel>
                  <FilterSelect
                    className="w-full"
                    value={form.cityId || '__none__'}
                    onValueChange={(v) => setForm({ ...form, cityId: v === '__none__' ? '' : v })}
                    aria-label={t('orders.intigo.city')}
                  >
                    <FilterSelectItem value="__none__">{t('orders.intigo.city')}</FilterSelectItem>
                    {cities.map((c) => (
                      <FilterSelectItem key={c.id} value={c.externalId}>
                        {c.name}
                      </FilterSelectItem>
                    ))}
                  </FilterSelect>
                </div>
              ) : null}
              {action === 'patch' ? (
                <>
                  <div>
                    <ModalFieldLabel>{t('orders.intigo.description')}</ModalFieldLabel>
                    <input
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <label className="flex items-center gap-2 text-[12.5px] font-medium text-content">
                    <input
                      type="checkbox"
                      checked={form.canOpen}
                      onChange={(e) => setForm({ ...form, canOpen: e.target.checked })}
                      className="size-4 accent-inverse"
                    />
                    {t('orders.intigo.canOpen')}
                  </label>
                </>
              ) : null}
              {action === 'exchange' ? (
                <div>
                  <ModalFieldLabel>{t('orders.intigo.newPrice')}</ModalFieldLabel>
                  <input
                    value={form.exchangePrice}
                    onChange={(e) => setForm({ ...form, exchangePrice: e.target.value })}
                    className={inputClass}
                    inputMode="decimal"
                  />
                </div>
              ) : null}
              {notice?.tone === 'err' ? (
                <p className="rounded-lg bg-critical-soft px-2.5 py-1.5 text-body-sm text-critical-strong" role="alert">
                  {notice.text}
                </p>
              ) : null}
            </ModalBody>
            <ModalFooter
              cancelLabel={t('common.cancel')}
              onCancel={() => setAction(null)}
              confirmLabel={action === 'exchange' ? t('orders.intigo.create') : t('orders.intigo.apply')}
              confirmLoading={busy}
              onConfirm={() => submit()}
            />
          </ModalContent>
        ) : null}
      </Modal>
    </div>
  )
}