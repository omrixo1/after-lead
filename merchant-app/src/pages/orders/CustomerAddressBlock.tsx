import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { AlertTriangle, Pencil, Phone } from 'lucide-react'

import { statusTone } from '@/components/data-table'
import { useI18n } from '@/lib/i18n'
import { fetchShipperDivisions } from '@/lib/shipper-api'
import { cn } from '@/lib/utils'
import { addressGaps, blank } from '@/pages/orders/address-gaps'

export type AddressField = 'address' | 'gov' | 'city'
/** Patch sent to the API (same keys as the card). */
export type AddressPatch = Partial<{ shippingAddress: string; shippingGov: string; shippingCity: string }>
export type ShipperDivisions = {
  level1: Array<{ id: number; name: string }>
  level2: Array<{ id: number; name: string; parent_id: number | null }>
}

/** Orange chip, shown in the fixed top row of the customer block. */
export function AddressIncompleteChip() {
  const { t } = useI18n()
  return (
    <span
      data-testid="address-incomplete"
      className="inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold leading-none text-amber-600 dark:text-amber-400"
    >
      <AlertTriangle className="size-3.5" aria-hidden />
      {t('confirmationQueue.address.incomplete')}
    </span>
  )
}

// One failed/unconfigured divisions call is not retried on every order.
let divisionsTried = false

/**
 * Customer block: name + badges on one line, then the address, always visible and editable in place.
 * Fixed structure (name h-8 · address h-10 · gov/délégation h-8): view, edit and incomplete states have the same height.
 */
export function CustomerAddressBlock({
  token,
  order,
  governorates,
  govLabel,
  divisions,
  onDivisionsLoad,
  focusCityWhenMissing = false,
  onSave,
}: {
  token: string | null
  order: {
    customerName: string
    shippingAddress: string
    shippingGov: string | null
    shippingCity: string
    phone2?: string | null
    history: { count: number; highRisk?: boolean; returnRate?: number; items?: Array<{ status?: string }> }
    probableDuplicate?: boolean
    phoneOrdersIn48h?: { count: number } | null
    externalChangedAt?: string | null
    relatedCount?: number
  }
  governorates: string[]
  govLabel: (g: string | null | undefined) => string
  divisions: ShipperDivisions | null
  onDivisionsLoad: (d: ShipperDivisions) => void
  /** The order's carrier needs a délégation: the empty field takes the focus (no click needed). */
  focusCityWhenMissing?: boolean
  onSave: (patch: AddressPatch) => void
}) {
  const { t } = useI18n()
  const gaps = addressGaps(order)
  const [editing, setEditing] = useState<AddressField | null>(null)
  // `drafts` renders; the ref mirrors it for event handlers only (commit must be idempotent: Enter then blur).
  const [drafts, setDrafts] = useState<Partial<Record<AddressField, string>>>({})
  const draftsRef = useRef<Partial<Record<AddressField, string>>>({})

  // A missing street (else a missing délégation) is opened for the agent, no click needed.
  const forced: AddressField | null = gaps.street ? 'address' : gaps.city ? 'city' : null
  const isOpen = (f: AddressField) => editing === f || forced === f

  const stored: Record<AddressField, string> = {
    address: order.shippingAddress ?? '',
    gov: order.shippingGov ?? '',
    city: order.shippingCity ?? '',
  }
  const valueOf = (f: AddressField) => drafts[f] ?? stored[f]
  const setDraft = (f: AddressField, v: string) => {
    draftsRef.current = { ...draftsRef.current, [f]: v }
    setDrafts(draftsRef.current)
  }
  const clearDraft = (f: AddressField) => {
    const rest = { ...draftsRef.current }
    delete rest[f]
    draftsRef.current = rest
    setDrafts(rest)
  }

  function commit(f: AddressField, override?: string) {
    const draft = override ?? draftsRef.current[f]
    clearDraft(f)
    setEditing((cur) => (cur === f ? null : cur))
    if (draft === undefined) return
    const next = draft.trim()
    if (next === stored[f].trim()) return
    onSave({ [f === 'address' ? 'shippingAddress' : f === 'gov' ? 'shippingGov' : 'shippingCity']: next })
  }

  function cancel(f: AddressField) {
    clearDraft(f)
    setEditing((cur) => (cur === f ? null : cur))
  }

  function handleKey(e: KeyboardEvent, f: AddressField) {
    if (e.key === 'Enter') {
      e.preventDefault()
      commit(f)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      cancel(f)
    }
  }

  // Délégation suggestions come from the carrier's divisions; loaded once, only when that field is open.
  const cityOpen = isOpen('city')
  useEffect(() => {
    if (!token || divisions || divisionsTried || !cityOpen) return
    divisionsTried = true
    void fetchShipperDivisions(token)
      .then(onDivisionsLoad)
      .catch(() => undefined)
  }, [token, divisions, cityOpen, onDivisionsLoad])
  const parent = divisions?.level1.find((r) => r.name.toLowerCase() === valueOf('gov').trim().toLowerCase())
  const delegationOptions = divisions
    ? (parent ? divisions.level2.filter((r) => r.parent_id === parent.id) : divisions.level2).map((r) => r.name)
    : []

  const pencil = (
    <Pencil
      aria-hidden
      className="pointer-events-none absolute end-0 top-1 size-3 text-neutral-400 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
    />
  )
  const missing = (f: AddressField, label: string) => (
    <span className={cn('italic', f !== 'gov' && blank(stored[f]) ? 'text-amber-600 dark:text-amber-400' : 'text-neutral-400')}>
      {label}
    </span>
  )
  const inputCls = (f: AddressField, h: string) =>
    cn(
      'min-w-0 rounded-md border bg-transparent px-2 text-[14px] outline-none focus:border-neutral-400 dark:bg-white/[0.04]',
      h,
      (f === 'address' ? gaps.street : f === 'city' ? gaps.city : false) && blank(valueOf(f))
        ? 'border-amber-400 dark:border-amber-500'
        : 'border-neutral-200 dark:border-white/10',
    )
  const fieldBtn = (f: AddressField, className: string, children: ReactNode) => (
    // eslint-disable-next-line no-restricted-syntax -- inline text field (looks like text, edits in place), not a command button
    <button
      type="button"
      data-testid={`address-${f}`}
      onClick={() => setEditing(f)}
      title={t('confirmationQueue.address.editHint')}
      className={cn('group relative min-w-0 rounded-md text-start', className)}
      dir="auto"
    >
      {children}
      {pencil}
    </button>
  )

  const history = order.history
  const badge = 'inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-medium'
  const returns = (history.items ?? []).filter((h) => h.status === 'RETURNED').length
  const historyText =
    history.count > 0
      ? t('confirmationQueue.customer.returning', { orders: history.count, returns }) +
        (history.highRisk ? t('confirmationQueue.customer.returnRate', { rate: history.returnRate ?? 0 }) : '')
      : ''

  return (
    <div className="min-w-0" data-testid="customer-block">
      {/* Name + badges: one line, fixed height. */}
      <div className="flex h-8 items-center gap-2">
        <p className="min-w-0 shrink truncate text-[20px] font-semibold leading-tight text-neutral-900 dark:text-neutral-50" dir="auto">
          {order.customerName}
        </p>
        <div className="flex min-w-0 max-w-[65%] items-center gap-1.5 overflow-hidden">
          {history.count > 0 ? (
            <span
              title={historyText}
              className={cn(
                badge,
                'min-w-0 shrink truncate',
                history.highRisk
                  ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200'
                  : 'bg-neutral-100 text-neutral-700 dark:bg-white/[0.07] dark:text-neutral-200',
              )}
            >
              <span className="truncate">{historyText}</span>
            </span>
          ) : (
            <span className={cn(badge, 'bg-neutral-100 text-neutral-600 dark:bg-white/[0.07] dark:text-neutral-300')}>
              {t('confirmationQueue.customer.new')}
            </span>
          )}
          {order.probableDuplicate || (order.phoneOrdersIn48h?.count ?? 0) > 1 ? (
            <span className={cn(badge, 'bg-red-600 font-semibold text-white dark:bg-red-500')}>{t('orderDrawer.probableDuplicate')}</span>
          ) : null}
          {order.externalChangedAt ? (
            <span className={cn(badge, 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200')}>
              {t('orderDrawer.changedOnShop')}
            </span>
          ) : null}
          {(order.relatedCount ?? 0) > 0 ? (
            <span className={cn(badge, statusTone.amber)}>{t('confirmationQueue.customer.relatedCount', { count: order.relatedCount! + 1 })}</span>
          ) : null}
        </div>
      </div>

      {/* Street / area as received: 2 lines reserved, edit = one input of the same height. */}
      <div className="h-10">
        {isOpen('address') ? (
          <input
            data-testid="address-address-input"
            value={valueOf('address')}
            onChange={(e) => setDraft('address', e.target.value)}
            onBlur={() => commit('address')}
            onKeyDown={(e) => handleKey(e, 'address')}
            placeholder={t('confirmationQueue.address.address')}
            aria-label={t('confirmationQueue.address.address')}
            autoFocus={editing === 'address'}
            className={cn(inputCls('address', 'h-10'), 'w-full text-[15px]')}
            dir="auto"
          />
        ) : (
          fieldBtn(
            'address',
            'block h-10 w-full pe-5 text-[15px] leading-5 text-neutral-600 dark:text-neutral-300',
            <span className="line-clamp-2 break-words">{blank(stored.address) ? missing('address', t('confirmationQueue.address.address')) : stored.address}</span>,
          )
        )}
      </div>

      {/* Gouvernorat · Délégation (· phone 2): fixed height. */}
      <div className="mt-0.5 flex h-8 items-center gap-1.5 text-[14px] text-neutral-600 dark:text-neutral-300">
        {isOpen('gov') ? (
          <select
            data-testid="address-gov-input"
            value={valueOf('gov')}
            onChange={(e) => commit('gov', e.target.value)}
            onBlur={() => commit('gov')}
            onKeyDown={(e) => handleKey(e, 'gov')}
            aria-label={t('confirmationQueue.address.gov')}
            autoFocus
            className={cn(inputCls('gov', 'h-8'), 'max-w-[45%] bg-surface-2')}
          >
            <option value="">{t('confirmationQueue.address.gov')}</option>
            {[...new Set([valueOf('gov'), ...governorates].filter(Boolean))].map((g) => (
              <option key={g} value={g}>
                {govLabel(g)}
              </option>
            ))}
          </select>
        ) : (
          fieldBtn(
            'gov',
            'h-8 shrink-0 truncate pe-5 leading-8',
            blank(stored.gov) ? missing('gov', t('confirmationQueue.address.gov')) : govLabel(stored.gov),
          )
        )}
        <span aria-hidden className="shrink-0 text-neutral-300 dark:text-neutral-600">
          ·
        </span>
        {isOpen('city') ? (
          <>
            <input
              data-testid="address-city-input"
              value={valueOf('city')}
              onChange={(e) => setDraft('city', e.target.value)}
              onBlur={() => commit('city')}
              onKeyDown={(e) => handleKey(e, 'city')}
              placeholder={t('confirmationQueue.address.delegation')}
              aria-label={t('confirmationQueue.address.delegation')}
              list={delegationOptions.length ? 'address-delegations' : undefined}
              autoFocus={editing === 'city' || (focusCityWhenMissing && forced === 'city')}
              className={cn(inputCls('city', 'h-8'), 'w-40')}
              dir="auto"
            />
            {delegationOptions.length ? (
              <datalist id="address-delegations">
                {delegationOptions.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            ) : null}
          </>
        ) : (
          fieldBtn(
            'city',
            'h-8 truncate pe-5 leading-8',
            blank(stored.city) ? missing('city', t('confirmationQueue.address.delegation')) : stored.city,
          )
        )}
        {order.phone2 ? (
          <span
            data-testid="customer-phone2"
            className="ms-auto inline-flex shrink-0 items-center gap-1 font-mono text-[13px] text-neutral-500 tabular-nums dark:text-neutral-400"
            dir="ltr"
          >
            <Phone className="size-3" aria-hidden />
            {order.phone2}
          </span>
        ) : null}
      </div>
    </div>
  )
}
