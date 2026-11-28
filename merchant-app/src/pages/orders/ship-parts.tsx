import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Pencil, RotateCcw, Truck, X, XCircle } from 'lucide-react'

import { Button, FilterSelect, FilterSelectItem, Input, Spinner, toast } from '@afterlead/ui'
import { formatMoney } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { fetchShipperDivisions } from '@/lib/shipper-api'
import { patchScanItem, type ScanItem } from '@/lib/scan-dispatch-api'
import { TN_GOVERNORATES } from '@/lib/tn-governorates'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { bagsFormat, cleanRef, isFixable, issueText, oneLine, type CarrierGroup, type ScanTone } from '@/pages/orders/label-scan-view'

export const TONE_PANEL: Record<ScanTone, string> = {
  ok: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100',
  warn: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100',
  err: 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100',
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
            ? 'bg-neutral-900 text-white dark:bg-neutral-50 dark:text-neutral-900'
            : 'bg-red-600 text-white',
        )}
      >
        <h4 className="flex items-center gap-2 text-[15px] font-extrabold tracking-tight">
          <Truck className="size-4" aria-hidden />
          {group.name ?? t('scanDispatch.group.none')}
        </h4>
        <span className="text-[13px] font-semibold tabular-nums opacity-90">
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
}: {
  item: ScanItem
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
        'rounded-lg border text-[13px]',
        sent ? 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900' : TONE_PANEL[tone],
        recent && 'ring-2 ring-emerald-500',
      )}
    >
      <div className="flex items-center gap-3 px-3 py-2">
        {sendingNow ? (
          <Spinner className="size-5 shrink-0 text-neutral-500" />
        ) : error ? (
          <XCircle className="size-5 shrink-0 text-red-600" aria-hidden />
        ) : warn ? (
          <AlertTriangle className="size-5 shrink-0 text-amber-600" aria-hidden />
        ) : (
          <CheckCircle2 className="size-5 shrink-0 text-emerald-600" aria-hidden />
        )}
        <span className="w-16 shrink-0 font-mono font-semibold">#{cleanRef(item.ref)}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{item.customerName}</div>
          <div className="truncate text-[12px] opacity-70">
            {item.governorate ?? '—'}
            {sendingNow ? ` · ${t('scanDispatch.line.sending', { carrier: carrierName })}` : ''}
            {sent && item.trackingNumber ? ` · ${t('scanDispatch.line.tracking', { tracking: item.trackingNumber })}` : ''}
          </div>
        </div>
        <span className={cn('shrink-0 font-bold', recent ? 'text-xl' : 'text-[12px]')}>{bagsFormat(t, item.bags)}</span>
        <span className="w-28 shrink-0 text-end font-medium tabular-nums">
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
        <div className="flex flex-wrap items-center gap-2 border-t border-current/15 px-3 py-2">
          <span className="min-w-0 flex-1 text-[13px] font-semibold">{reason}</span>
          {!readOnly && fixable && onFix ? (
            <Button type="button" size="sm" variant="secondary" onClick={onFix}>
              <Pencil />
              {t('scanDispatch.fix')}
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
  const [gov, setGov] = useState(item.governorate ?? '')
  const [city, setCity] = useState(item.city ?? '')
  const [address, setAddress] = useState(item.address)
  const scope = useQueryScope()
  // Délégation suggestions: the carrier's divisions, filtered by the chosen gouvernorat (as on the confirmation screen).
  const divisionsQ = useQuery({
    queryKey: scope ? queryKeys.config.settings(scope, 'shipperDivisions') : ['config', 'shipperDivisions', 'idle'],
    queryFn: () => fetchShipperDivisions(token!),
    enabled: Boolean(token && scope),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  })
  const divisions = divisionsQ.data
  const parent = divisions?.level1.find((r) => r.name.toLowerCase() === gov.trim().toLowerCase())
  const delegationOptions = divisions
    ? (parent ? divisions.level2.filter((r) => r.parent_id === parent.id) : divisions.level2).map((r) => r.name)
    : []
  const listId = `scan-fix-delegations-${item.orderId}`

  // Optimistic: the line turns green and the form closes at once; the server answer replaces it, a refusal restores it.
  function save() {
    if (!token) return
    const next = { phone: phone.trim(), gov, city: city.trim(), address: address.trim() }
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
    <div className="grid gap-3 border-t border-current/15 bg-white/70 p-3 text-neutral-900 dark:bg-neutral-900/70 dark:text-neutral-100 sm:grid-cols-2">
      <p className="text-[12px] font-semibold sm:col-span-2">{t('scanDispatch.fix.title', { ref: cleanRef(item.ref) })}</p>
      <label className="space-y-1 text-[12px] font-medium">
        {t('scanDispatch.fix.phone')}
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
      </label>
      <div className="space-y-1 text-[12px] font-medium">
        {t('scanDispatch.fix.gov')}
        <FilterSelect className="w-full text-[13px]" aria-label={t('scanDispatch.fix.gov')} value={gov} onValueChange={setGov}>
          {TN_GOVERNORATES.map((g) => (
            <FilterSelectItem key={g} value={g}>
              {g}
            </FilterSelectItem>
          ))}
        </FilterSelect>
      </div>
      <label className="space-y-1 text-[12px] font-medium">
        {t('scanDispatch.fix.city')}
        <Input
          value={city}
          onChange={(e) => setCity(e.target.value)}
          list={delegationOptions.length ? listId : undefined}
          dir="auto"
        />
        {delegationOptions.length ? (
          <datalist id={listId}>
            {delegationOptions.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        ) : null}
      </label>
      <label className="space-y-1 text-[12px] font-medium">
        {t('scanDispatch.fix.address')}
        <Input value={address} onChange={(e) => setAddress(e.target.value)} />
      </label>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          {t('scanDispatch.fix.cancel')}
        </Button>
        <Button type="button" size="sm" onClick={save}>
          {t('scanDispatch.fix.save')}
        </Button>
      </div>
    </div>
  )
}
