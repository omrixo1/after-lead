import { useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { MapPin } from 'lucide-react'
import { delegationLabel, governorateLabel } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  coverageOfPlace,
  fetchGeoCarrierCoverage,
  type GeoCoverage,
} from '@/lib/geo-api'
import { useI18n } from '@/lib/i18n'
import { livreurName } from '@/lib/livreur'
import { useClientGeo } from '@/lib/load-client-geo'
import type { AppLocale } from '@/lib/locale-preferences'
import { formatMoney } from '@/lib/money'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'

import { customerRawText } from './AddressCard'
import {
  addressIssues,
  composeExactAddress,
  type AddressValue,
} from './address-model'
import { DelegationCombobox } from './DelegationCombobox'
import { GovernorateCombobox } from './GovernorateCombobox'
import { useAddressAutoSave } from './use-address-autosave'

/** Two lines of the exact-address textarea, including padding. */
const EXACT_MIN_H = 64

type Carrier = { name: string; carrierKey: string } | null

/** « Délégation · Gouvernorat » of the address on the order (the parts it has). */
function zoneLine(v: AddressValue, locale: AppLocale): string {
  return [delegationLabel(v.shippingGov, v.shippingCity, locale), governorateLabel(v.shippingGov, locale)]
    .map((x) => x?.trim())
    .filter((x) => x && x !== '-')
    .join(' · ')
}

function OutOfZoneChip({ coverage }: { coverage: GeoCoverage | null | undefined }) {
  const { t } = useI18n()
  if (coverage?.covered !== false) return null
  return (
    <Badge variant="critical" data-testid="address-coverage" data-covered="false">
      {t('address.search.outOfZone')}
    </Badge>
  )
}

function DeliveryFeeLine({ coverage, carrier }: { coverage: GeoCoverage | null | undefined; carrier: Carrier }) {
  const { t } = useI18n()
  if (!coverage || !carrier) return null
  return (
    <p data-testid="address-fee" className="text-body-sm text-content-secondary">
      {t('address.deliveryFee', { fee: formatMoney(coverage.fee), carrier: livreurName(carrier, t) })}
    </p>
  )
}

function autosizeExact(el: HTMLTextAreaElement) {
  el.style.height = 'auto'
  el.style.height = `${Math.max(EXACT_MIN_H, el.scrollHeight)}px`
}

/**
 * Delivery address card: Gouvernorat → Délégation on one row, then one exact-address textarea.
 * Saves itself 600 ms after the last change. Used on the confirmation screen and in the order drawer Livraison card.
 */
export function ConfirmationAddressCard({
  value,
  onSave,
  onDraftChange,
  customerRaw,
  carrierAccountId,
  focusSearchRequest = 0,
  hideChrome = false,
  hideInlineEditButton = false,
  requestOpenEdit = 0,
  readOnly = false,
  autoOpenMissing = true,
  className,
}: {
  value: AddressValue
  onSave?: (patch: Partial<AddressValue>) => Promise<unknown> | void
  /** Every edit, saved or not: the page checks what the agent sees, not only the saved order. */
  onDraftChange?: (draft: AddressValue) => void
  customerRaw?: string | null
  /** The order's carrier: coverage + fee of the selected place. */
  carrierAccountId?: string | null
  /** Bumped by the page (shortcut D, « Compléter l'adresse ») to open the card on the délégation. */
  focusSearchRequest?: number
  hideChrome?: boolean
  hideInlineEditButton?: boolean
  requestOpenEdit?: number
  readOnly?: boolean
  autoOpenMissing?: boolean
  className?: string
}) {
  const { t, locale } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const fieldId = useId()
  const geo = useClientGeo()
  const canEdit = !readOnly && Boolean(onSave)
  const { draft, setDraft, saving, savedHint, saveNow } = useAddressAutoSave({
    value,
    onSave: onSave ?? (async () => undefined),
    onDraftChange,
    enabled: canEdit,
  })
  const issues = addressIssues(draft, { requireDelegation: true })
  const zoneMissing = issues.governorate || issues.delegation
  const raw = customerRawText(customerRaw)

  const [editing, setEditing] = useState(
    () => canEdit && autoOpenMissing && addressIssues(value, { requireDelegation: true }).incomplete,
  )
  const [seenFocusRequest, setSeenFocusRequest] = useState(focusSearchRequest)
  if (focusSearchRequest !== seenFocusRequest) {
    setSeenFocusRequest(focusSearchRequest)
    setEditing(true)
  }
  const [seenOpenEdit, setSeenOpenEdit] = useState(requestOpenEdit)
  if (requestOpenEdit !== seenOpenEdit) {
    setSeenOpenEdit(requestOpenEdit)
    if (canEdit && requestOpenEdit > 0) setEditing(true)
  }

  const coverageQ = useQuery({
    queryKey: scope
      ? queryKeys.confirmation.geoCoverage(scope, carrierAccountId ?? '')
      : ['confirmation', 'geoCoverage', 'off'],
    queryFn: ({ signal }) => fetchGeoCarrierCoverage(token!, carrierAccountId!, signal),
    enabled: Boolean(token && scope && carrierAccountId),
    staleTime: 5 * 60_000,
  })
  const carrierSnap = coverageQ.data
  const carrier = carrierSnap && 'carrier' in carrierSnap ? carrierSnap.carrier : null
  const placeGov = issues.governorate ? '' : draft.shippingGov
  const placeDel = issues.delegation ? '' : draft.shippingCity
  const placeCoverage =
    placeGov && placeDel ? coverageOfPlace(carrierSnap, { governorate: placeGov, delegation: placeDel }) : null

  const streetRef = useRef<HTMLTextAreaElement>(null)
  const delegRef = useRef<HTMLInputElement>(null)
  const sectionRef = useRef<HTMLElement>(null)
  const exactShown = composeExactAddress(draft)
  const guessedFor = useRef<string | null>(null)
  const agentTouchedZone = useRef(false)

  // Confident guess from « Le client a écrit »: pre-select gouvernorat + délégation, otherwise leave empty.
  useEffect(() => {
    if (!canEdit || !geo || !raw) return
    if (guessedFor.current === raw) return
    const zone = addressIssues(draft, { requireDelegation: true })
    if (!zone.governorate && !zone.delegation) {
      guessedFor.current = raw
      return
    }
    if (agentTouchedZone.current) return
    const guess = geo.guessDeliveryZone(raw)
    guessedFor.current = raw
    if (!guess) return
    setDraft((d) => ({
      ...d,
      shippingGov: guess.governorate,
      shippingCity: guess.delegation,
    }))
  }, [canEdit, geo, raw, draft, setDraft])

  const showEditor = editing && canEdit

  useEffect(() => {
    if (!editing) return
    const zone = addressIssues(value, { requireDelegation: true })
    if (zone.governorate || zone.delegation) delegRef.current?.focus()
    else if (zone.street) streetRef.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!focusSearchRequest && !requestOpenEdit) return
    sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    delegRef.current?.focus()
  }, [focusSearchRequest, requestOpenEdit])

  useLayoutEffect(() => {
    if (!showEditor || !streetRef.current) return
    autosizeExact(streetRef.current)
  }, [exactShown, showEditor])

  /** Focus left the card: save now and, once complete, fold to one line. */
  function onCardBlur(e: FocusEvent<HTMLElement>) {
    const next = e.relatedTarget as Node | null
    if (next && e.currentTarget.contains(next)) return
    if (next && (next as HTMLElement).closest?.('[data-testid="address-search-overlay"]')) return
    void saveNow()
    if (!issues.incomplete) setEditing(false)
  }

  const onCardKeyDown = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      e.stopPropagation()
      void saveNow()
    }
  }

  /** Esc leaves the exact-address field (Enter inserts a new line). */
  const onExactKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      e.currentTarget.blur()
    }
  }

  const statusBadge = issues.governorate ? (
    <Badge variant="caution" data-testid="address-status" data-status="governorate">
      {t('address.missing.governorate')}
    </Badge>
  ) : issues.delegation ? (
    <Badge variant="caution" data-testid="address-status" data-status="delegation">
      {t('address.missing.delegation')}
    </Badge>
  ) : issues.street ? (
    <Badge variant="caution" data-testid="address-status" data-status="street">
      {t('address.missing.street')}
    </Badge>
  ) : (
    <Badge variant="success" data-testid="address-status" data-status="complete">
      {t('address.complete')}
    </Badge>
  )

  const zone = zoneLine(draft, locale)
  const streetLine = composeExactAddress(draft)
  const missingRing = 'border-caution-strong ring-2 ring-caution-soft dark:border-caution-strong'

  return (
    <section
      ref={sectionRef}
      data-testid="address-card"
      data-incomplete={issues.incomplete || undefined}
      data-editing={showEditor || undefined}
      className={cn(
        hideChrome ? 'p-0' : 'rounded-[var(--radius-lg)] border-0 bg-card p-4 shadow-card',
        className,
      )}
      onBlur={showEditor ? onCardBlur : undefined}
      onKeyDown={onCardKeyDown}
    >
      {hideChrome ? null : (
        <div className="mb-3 flex min-h-7 items-center gap-2">
          <h3 className="text-call-title text-foreground">{t('address.title')}</h3>
          <span className="ms-auto" />
          {statusBadge}
          {!showEditor && canEdit && !hideInlineEditButton ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2.5"
              data-testid="address-edit"
              onClick={() => {
                setEditing(true)
                window.setTimeout(() => delegRef.current?.focus(), 0)
              }}
            >
              {t('address.edit')}
            </Button>
          ) : null}
        </div>
      )}

      {!showEditor ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-start gap-2.5 text-call-action font-normal" data-testid="address-summary" dir="auto">
            <span className="grid size-7 shrink-0 place-items-center rounded-md bg-fill text-content-secondary" aria-hidden>
              <MapPin className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="break-words text-foreground">{zone}</p>
              {streetLine ? <p className="mt-0.5 break-words text-body-md text-content-secondary">{streetLine}</p> : null}
              <div className="mt-1 flex min-h-5 flex-wrap items-center gap-2">
                <DeliveryFeeLine coverage={placeCoverage} carrier={carrier} />
                <OutOfZoneChip coverage={placeCoverage} />
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {raw ? (
            <p
              data-testid="address-said"
              className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-xl bg-surface-2 px-3 py-2 text-body-md"
            >
              <span className="shrink-0 text-body-sm text-content-secondary">{t('address.customerWrote')}</span>
              <span className="min-w-0 whitespace-pre-wrap break-words font-medium text-foreground" dir="auto">
                « {raw} »
              </span>
            </p>
          ) : null}

          <div className="grid grid-cols-2 gap-2.5">
            <label className="grid min-w-0 gap-1">
              <span className="text-body-sm font-medium text-content-secondary">{t('address.governorate')}</span>
              <div data-testid="address-gov">
                <GovernorateCombobox
                  id={`${fieldId}-gov`}
                  value={draft.shippingGov}
                  invalid={issues.governorate}
                  onChange={(nextGov) => {
                    agentTouchedZone.current = true
                    setDraft((d) => ({
                      ...d,
                      shippingGov: nextGov,
                      shippingCity: '',
                      shippingLocality: '',
                      shippingZip: '',
                    }))
                  }}
                />
              </div>
            </label>
            <label className="grid min-w-0 gap-1">
              <span className="text-body-sm font-medium text-content-secondary">{t('address.delegation')}</span>
              <div data-testid="address-deleg" className={zoneMissing ? missingRing + ' rounded-xl' : undefined}>
                <DelegationCombobox
                  ref={delegRef}
                  id={`${fieldId}-deleg`}
                  governorate={draft.shippingGov}
                  value={draft.shippingCity}
                  invalid={issues.delegation}
                  allowAnyGovernorate
                  overlay
                  hint="D"
                  onChange={(name) => {
                    agentTouchedZone.current = true
                    setDraft((d) => ({ ...d, shippingCity: name, shippingLocality: '', shippingZip: d.shippingZip }))
                  }}
                  onPick={(d) => {
                    agentTouchedZone.current = true
                    setDraft((prev) => ({
                      ...prev,
                      shippingGov: d.governorate,
                      shippingCity: d.name,
                      shippingLocality: '',
                      shippingZip: '',
                    }))
                  }}
                />
              </div>
            </label>
          </div>

          <div className="flex min-h-5 flex-wrap items-center gap-2">
            <DeliveryFeeLine coverage={placeCoverage} carrier={carrier} />
            <OutOfZoneChip coverage={placeCoverage} />
          </div>

          <label className="grid gap-1">
            <span className="text-body-sm font-medium text-content-secondary">{t('address.exact')}</span>
            <Textarea
              ref={streetRef}
              data-testid="address-street"
              rows={2}
              value={exactShown}
              placeholder={t('address.exactHint')}
              onChange={(e) =>
                setDraft((d) => ({ ...d, shippingAddress: e.target.value, shippingLandmark: '' }))
              }
              onKeyDown={onExactKeyDown}
              onInput={(e) => autosizeExact(e.currentTarget)}
              dir="auto"
              className={cn(
                'min-h-16 resize-none overflow-hidden text-call-action font-normal',
                !zoneMissing && issues.street && missingRing,
              )}
            />
          </label>

          <p
            data-testid="address-save-hint"
            aria-live="polite"
            className={cn(
              'min-h-[18px] text-body-sm transition-opacity duration-150',
              saving || savedHint ? 'opacity-100' : 'opacity-0',
              saving ? 'text-content-secondary' : 'text-success-strong',
            )}
          >
            {saving ? t('address.saving') : savedHint ? t('address.autoSaved') : null}
          </p>
        </div>
      )}
    </section>
  )
}
