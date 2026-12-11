import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Pencil, RotateCcw, Truck, X, XCircle } from 'lucide-react'

import { Button, Input, Spinner, toast } from '@afterlead/ui'
import { formatMoney } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import { BrandChip } from '@/components/BrandChip'
import { AddressFields, addressLabelCls } from '@/components/address/AddressFields'
import { addressIssues, EMPTY_ADDRESS, zoneEditInvalid, type AddressValue } from '@/components/address/address-model'
import { useI18n } from '@/lib/i18n'
import { patchScanItem, type ScanItem } from '@/lib/scan-dispatch-api'
import { cn } from '@/lib/utils'
import {
  bagsFormat,
  cleanRef,
  isFixable,
  isShipperProductIssue,
  issueText,
  oneLine,
  SHIPPER_PRODUCTS_PATH,
  type CarrierGroup,
  type ScanTone,
} from '@/pages/orders/label-scan-view'

export const TONE_PANEL: Record<ScanTone, string> = {
  ok: 'border-transparent bg-success-soft text-success-strong',
  warn: 'border-transparent bg-warning-soft text-warning-strong',
  err: 'border-transparent bg-critical-soft text-critical-strong',
}

/** One section per carrier: its name, the number of parcels and the COD total, then its lines. */
export function CarrierSection({
  group,
  count,
  cod,
  children,
}: {
  group: CarrierGroup
  /** Override of the headline numbers (e.g. only the parcels to send). */
  count?: number
  cod?: number
  children?: React.ReactNode
}) {
  const { t } = useI18n()
  return (
    <section className="space-y-2" aria-label={group.name ?? t('scanDispatch.group.none')}>
      <header
        className={cn(
          'flex flex-wrap items-baseline justify-between gap-x-3 rounded-lg px-3 py-2',
          group.name
            ? 'bg-inverse text-on-inverse'
            : 'bg-critical-strong text-on-inverse',
        )}
      >
        <h4 className="flex items-center gap-2 text-heading-lg tracking-tight">
          <Truck className="size-4" aria-hidden />
          {group.name ?? t('scanDispatch.group.none')}
        </h4>
        <span className="text-body-md font-semibold tabular-nums opacity-90">
          {t('scanDispatch.group.meta', {
            count: count ?? group.count,
            amount: formatMoney(cod ?? group.cod),
          })}
        </span>
      </header>
      {children}
    </section>
  )
}

export function ScanLineRow({
  item,
  recent,
  fixing,
  onRemove,
  onRetry,
  onFix,
  onFixed,
  readOnly,
  flat = false,
}: {
  item: ScanItem
  /** Table row inside a card (Expédition): neutral row, the tone stays on the icon and the reason. */
  flat?: boolean
  recent?: boolean
  fixing?: boolean
  onRemove?: () => void
  onRetry?: () => void
  onFix?: () => void
  onFixed?: (item: ScanItem, opts?: { settled?: boolean; reverted?: boolean }) => void
  readOnly?: boolean
}) {
  const { t } = useI18n()
  const carrierName = item.carrier?.name ?? ''
  const failed = item.status === 'FAILED'
  const sent = item.status === 'SENT'
  const sendingNow = item.status === 'SENDING'
  const error = failed || item.issue?.severity === 'error'
  const warn = !error && item.issue?.severity === 'warn'
  const tone: ScanTone = error ? 'err' : warn ? 'warn' : 'ok'
  const reason = failed
    ? t('scanDispatch.failed.line', { carrier: carrierName, reason: oneLine(item.lastError ?? '') })
    : item.issue
      ? issueText(t, item.issue, carrierName)
      : null
  const fixable = failed || isFixable(item.issue)

  return (
    <div
      className={cn(
        flat
          ? cn('border-b border-surface-border-subtle text-body-md last:border-b-0', recent && 'bg-[var(--dt-selected)]')
          : cn(
              'rounded-lg border text-body-md',
              sent ? 'border-surface-border bg-white dark:border-surface-border dark:bg-surface-2' : TONE_PANEL[tone],
              recent && 'ring-2 ring-emerald-500',
            ),
      )}
    >
      <div className="flex items-center gap-3 px-3 py-2">
        {sendingNow ? (
          <Spinner className="size-5 shrink-0 text-content-secondary" />
        ) : error ? (
          <XCircle className="size-5 shrink-0 text-critical-strong" aria-hidden />
        ) : warn ? (
          <AlertTriangle className="size-5 shrink-0 text-warning-strong" aria-hidden />
        ) : (
          <CheckCircle2 className="size-5 shrink-0 text-success-strong" aria-hidden />
        )}
        <span className="w-16 shrink-0 font-mono font-medium">#{cleanRef(item.ref)}</span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-medium">{item.customerName}</span>
            <BrandChip boutique={item.boutique} className="shrink-0" />
          </div>
          <div className="truncate text-body-sm opacity-70">
            {item.governorate ?? '—'}
            {sendingNow ? ` · ${t('scanDispatch.line.sending', { carrier: carrierName })}` : ''}
            {sent && item.trackingNumber ? ` · ${t('scanDispatch.line.tracking', { tracking: item.trackingNumber })}` : ''}
          </div>
        </div>
        <span className={cn('shrink-0 font-medium', recent ? 'text-xl' : 'text-body-sm')}>{bagsFormat(t, item.bags)}</span>
        <span className="min-w-28 shrink-0 whitespace-nowrap text-end font-medium tabular-nums">
          {item.cod > 0 ? t('scanDispatch.line.cod', { amount: formatMoney(item.cod) }) : t('scanDispatch.line.noCod')}
        </span>
        {!readOnly && !sent && onRemove ? (
          <button
            type="button"
            className="shrink-0 rounded p-1 opacity-70 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
            aria-label={t('scanDispatch.remove')}
            title={t('scanDispatch.remove')}
            onClick={onRemove}
          >
            <X className="size-4" aria-hidden />
          </button>
        ) : (
          <span className="size-6 shrink-0" aria-hidden />
        )}
      </div>
      {reason ? (
        <div
          className={cn(
            'flex flex-wrap items-center gap-2 px-3 py-2',
            flat ? cn('-mt-1 pt-0 ps-11', error ? 'text-critical-strong' : 'text-warning-strong') : 'border-t border-current/15',
          )}
        >
          <span className="min-w-0 flex-1 text-body-md">{reason}</span>
          {!readOnly && fixable && onFix ? (
            <Button type="button" size="sm" variant="secondary" onClick={onFix}>
              <Pencil />
              {t('scanDispatch.fix')}
            </Button>
          ) : null}
          {!readOnly && isShipperProductIssue(item.issue) ? (
            <Button asChild size="sm" variant="secondary">
              <Link to={SHIPPER_PRODUCTS_PATH}>{t('scanDispatch.issue.shipperLink')}</Link>
            </Button>
          ) : null}
          {!readOnly && failed && onRetry ? (
            <Button type="button" size="sm" variant="secondary" onClick={onRetry}>
              <RotateCcw />
              {t('scanDispatch.retry')}
            </Button>
          ) : null}
        </div>
      ) : null}
      {!readOnly && fixing && fixable && onFix && onFixed ? <FixForm item={item} onSaved={onFixed} onCancel={onFix} /> : null}
    </div>
  )
}

/** Fix what is wrong (phone, address, zone) without leaving the modal. */
export function FixForm({
  item,
  onSaved,
  onCancel,
}: {
  item: ScanItem
  onSaved: (item: ScanItem, opts?: { settled?: boolean; reverted?: boolean }) => void
  onCancel: () => void
}) {
  const { t } = useI18n()
  const { token } = useAuth()
  const [phone, setPhone] = useState(item.customerPhone)
  const [address, setAddress] = useState<AddressValue>({
    ...EMPTY_ADDRESS,
    shippingGov: item.governorate ?? '',
    shippingCity: item.city ?? '',
    shippingAddress: item.address,
  })
  const requireDelegation =
    item.issue?.code === 'delegation' || item.issue?.code === 'delegation_mismatch' || item.carrier?.carrierKey === 'shipper'
  const issues = addressIssues(address, { requireDelegation })
  const first = issues.first

  // Optimistic: the line turns green and the form closes at once; the server answer replaces it, a refusal restores it.
  const saveBlocked =
    issues.wrongGovernorate != null ||
    zoneEditInvalid(
      { ...EMPTY_ADDRESS, shippingGov: item.governorate ?? '', shippingCity: item.city ?? '', shippingAddress: item.address },
      address,
    )

  function save() {
    if (!token || saveBlocked) return
    const next = {
      phone: phone.trim(),
      gov: address.shippingGov,
      city: address.shippingCity.trim(),
      address: address.shippingAddress.trim(),
    }
    onSaved({
      ...item,
      customerPhone: next.phone,
      governorate: next.gov || null,
      city: next.city || null,
      address: next.address,
      issue: null,
    })
    toast.success(t('scanDispatch.fix.saved'))
    void patchScanItem(token, item.orderId, {
      customerPhone: next.phone,
      shippingGov: next.gov,
      shippingCity: next.city,
      shippingAddress: next.address,
    })
      .then((res) => onSaved(res.item, { settled: true }))
      .catch((e) => {
        onSaved(item, { settled: true, reverted: true })
        toast.error(e instanceof Error && e.message ? e.message : t('scanDispatch.fix.error'))
      })
  }

  return (
    <form
      className="grid gap-3 border-t border-current/15 bg-surface-2/70 p-3 text-content"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          onCancel()
        }
      }}
    >
      <p className="text-body-sm">{t('scanDispatch.fix.title', { ref: cleanRef(item.ref) })}</p>
      <label className="grid gap-1 sm:max-w-[50%] sm:pe-1.5">
        <span className={addressLabelCls}>{t('scanDispatch.fix.phone')}</span>
        <Input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          inputMode="tel"
          dir="ltr"
          autoFocus={item.issue?.code === 'phone'}
        />
      </label>
      <AddressFields
        value={address}
        onChange={setAddress}
        requireDelegation={requireDelegation}
        details={false}
        focusField={item.issue?.code === 'phone' ? null : first}
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          {t('scanDispatch.fix.cancel')}
        </Button>
        <Button
          type="submit"
          disabled={saveBlocked}
        >
          {t('scanDispatch.fix.save')}
        </Button>
      </div>
    </form>
  )
}
