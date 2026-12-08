import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { MapPin, Plus, Search } from 'lucide-react'
import { canonicalGovernorate, delegationLabel, governorateLabel } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { SearchResults } from '@/components/ui/search-results'
import { Input } from '@/components/ui/input'
import { fetchGeoPlaceCoverage, searchGeo, type GeoCoverage, type GeoSearchItem } from '@/lib/geo-api'
import { useI18n } from '@/lib/i18n'
import { livreurName } from '@/lib/livreur'
import type { AppLocale } from '@/lib/locale-preferences'
import { formatMoney } from '@/lib/money'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'

import { customerRawText } from './AddressCard'
import { addressIssues, blankAddressPart, type AddressValue } from './address-model'
import { useAddressAutoSave } from './use-address-autosave'

const SEARCH_DEBOUNCE_MS = 150
const SEARCH_LIMIT = 8

type Carrier = { name: string; carrierKey: string } | null

/** « Locality · Délégation · Gouvernorat » of a search result: its own name first, then where it is. */
function placeParts(p: GeoSearchItem, locale: AppLocale): { name: string; where: string } {
  const ar = locale === 'ar'
  const gov = ar ? (p.governorateAr ?? governorateLabel(p.governorate, locale)) : p.governorate
  const del = p.delegation ? (ar ? (p.delegationAr ?? p.delegation) : p.delegation) : null
  const loc = p.locality ? (ar ? (p.localityAr ?? p.locality) : p.locality) : null
  if (loc) return { name: loc, where: [del, gov].filter(Boolean).join(' · ') }
  if (del) return { name: del, where: gov }
  return { name: gov, where: '' }
}

/** « Locality · Délégation · Gouvernorat » of the address on the order (the parts it has). */
function zoneLine(v: AddressValue, locale: AppLocale): string {
  return [v.shippingLocality, delegationLabel(v.shippingGov, v.shippingCity, locale), governorateLabel(v.shippingGov, locale)]
    .map((x) => x?.trim())
    .filter((x) => x && x !== '-')
    .join(' · ')
}

function CoverageBadge({ coverage, carrier }: { coverage: GeoCoverage | null | undefined; carrier: Carrier }) {
  const { t } = useI18n()
  if (!coverage || !carrier) return null
  const name = livreurName(carrier, t)
  return coverage.covered === false ? (
    <Badge variant="critical" data-testid="address-coverage" data-covered="false">
      {t('address.search.outOfZone')}
    </Badge>
  ) : (
    <Badge variant="success" data-testid="address-coverage" data-covered="true">
      {t('address.search.covered', { carrier: name, fee: formatMoney(coverage.fee) })}
    </Badge>
  )
}

/**
 * Confirmation address card, built for speed: what the customer wrote on top, ONE place search (localité, délégation,
 * gouvernorat or code postal, FR / AR / common spellings) that fills gouvernorat + délégation + localité + code postal
 * at once, then the street. Saves itself 600 ms after the last change. A complete address folds to one line.
 */
export function ConfirmationAddressCard({
  value,
  onSave,
  onDraftChange,
  customerRaw,
  carrierAccountId,
  focusSearchRequest = 0,
}: {
  value: AddressValue
  onSave: (patch: Partial<AddressValue>) => Promise<unknown> | void
  /** Every edit, saved or not: the page checks what the agent sees, not only the saved order. */
  onDraftChange?: (draft: AddressValue) => void
  customerRaw?: string | null
  /** The order's carrier: coverage + fee next to each place. */
  carrierAccountId?: string | null
  /** Bumped by the page (shortcut D, « Compléter l'adresse ») to open the card on the search. */
  focusSearchRequest?: number
}) {
  const { t, locale } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const listId = useId()
  const { draft, setDraft, saving, savedHint, saveNow } = useAddressAutoSave({ value, onSave, onDraftChange })
  const issues = addressIssues(draft, { requireDelegation: true })
  const zoneMissing = issues.governorate || issues.delegation
  const raw = customerRawText(customerRaw)

  const [editing, setEditing] = useState(() => addressIssues(value, { requireDelegation: true }).incomplete)
  const [seenFocusRequest, setSeenFocusRequest] = useState(focusSearchRequest)
  if (focusSearchRequest !== seenFocusRequest) {
    setSeenFocusRequest(focusSearchRequest)
    setEditing(true)
  }
  const [landmarkOpen, setLandmarkOpen] = useState(false)
  const [zipEditing, setZipEditing] = useState(false)

  // Opened on a missing zone: the search starts on the customer's text, best guess first.
  const [startOnGuess] = useState(() => {
    const zone = addressIssues(value, { requireDelegation: true })
    return (zone.governorate || zone.delegation) && raw !== undefined
  })
  /** What the agent types; null while not searching (the field shows the chosen place). */
  const [query, setQuery] = useState<string | null>(startOnGuess ? (raw ?? null) : null)
  const [open, setOpen] = useState(startOnGuess)
  const [active, setActive] = useState(0)
  const guess = query !== null && raw !== undefined && query === raw
  const [debounced, setDebounced] = useState(query)
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(query), guess ? 0 : SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(id)
  }, [query, guess])
  const q = (debounced ?? '').trim()
  const mode = guess ? 'guess' : 'typed'
  const searchQ = useQuery({
    queryKey: scope
      ? queryKeys.confirmation.geoSearch(scope, { q, mode, carrier: carrierAccountId ?? '' })
      : ['confirmation', 'geoSearch', 'off'],
    queryFn: ({ signal }) => searchGeo(token!, { q, mode, carrierAccountId, limit: SEARCH_LIMIT }, signal),
    enabled: Boolean(token && scope && editing && q.length >= 2),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  })
  // The gouvernorat already on the address is no answer to « Délégation manquante »: its délégations lead.
  const chosenGov = issues.governorate ? null : canonicalGovernorate(draft.shippingGov)
  const items =
    query !== null && q.length >= 2
      ? (searchQ.data?.items ?? []).filter((p) => !(p.kind === 'governorate' && canonicalGovernorate(p.governorate) === chosenGov))
      : []
  const waitingDebounce =
    query !== null && q.length >= 2 && !guess && debounced !== query
  const geoPending = searchQ.isPending || waitingDebounce
  const geoFetching = searchQ.isFetching || waitingDebounce
  const geoFetched = searchQ.isFetched && !waitingDebounce
  const current = Math.min(active, Math.max(0, items.length - 1))
  const listOpen = open && query !== null && q.length >= 2

  const placeGov = issues.governorate ? '' : draft.shippingGov
  const placeDel = issues.delegation ? '' : draft.shippingCity
  const coverageQ = useQuery({
    queryKey: scope
      ? queryKeys.confirmation.geoSearch(scope, { gov: placeGov, delegation: placeDel, carrier: carrierAccountId ?? '' })
      : ['confirmation', 'geoSearch', 'place', 'off'],
    queryFn: ({ signal }) =>
      fetchGeoPlaceCoverage(token!, { gov: placeGov, delegation: placeDel, carrierAccountId: carrierAccountId! }, signal),
    enabled: Boolean(token && scope && carrierAccountId && placeGov && placeDel),
    staleTime: 60_000,
  })
  const placeCoverage = coverageQ.data?.items[0]?.coverage ?? null
  const carrier: Carrier = coverageQ.data?.carrier ?? searchQ.data?.carrier ?? null

  const searchRef = useRef<HTMLInputElement>(null)
  const streetRef = useRef<HTMLInputElement>(null)
  const landmarkRef = useRef<HTMLInputElement>(null)
  const zipRef = useRef<HTMLInputElement>(null)
  const sectionRef = useRef<HTMLElement>(null)

  // Opened incomplete (or asked for by the page): the search takes the keyboard; a missing street only, the street.
  useEffect(() => {
    if (!editing) return
    const zone = addressIssues(value, { requireDelegation: true })
    if (zone.governorate || zone.delegation) searchRef.current?.focus()
    else if (zone.street) streetRef.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!focusSearchRequest) return
    sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    searchRef.current?.focus()
  }, [focusSearchRequest])
  useEffect(() => {
    if (landmarkOpen) landmarkRef.current?.focus()
  }, [landmarkOpen])
  useEffect(() => {
    if (zipEditing) zipRef.current?.focus()
  }, [zipEditing])

  function pick(p: GeoSearchItem) {
    setDraft((d) => ({
      ...d,
      shippingGov: p.governorate,
      shippingCity: p.delegation ?? '',
      shippingLocality: p.locality ?? '',
      shippingZip: p.zip ?? '',
    }))
    setActive(0)
    if (p.kind === 'governorate') {
      // A gouvernorat alone is not enough: keep searching inside it (its délégations come first).
      setQuery(`${placeParts(p, locale).name} `)
      setOpen(true)
    } else {
      setQuery(null)
      setOpen(false)
    }
  }

  /** Focus left the card: save now and, once complete, fold to one line. */
  function onCardBlur(e: FocusEvent<HTMLElement>) {
    if (e.relatedTarget && e.currentTarget.contains(e.relatedTarget as Node)) return
    void saveNow()
    setZipEditing(false)
    if (!issues.incomplete) setEditing(false)
  }

  const onCardKeyDown = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      e.stopPropagation()
      void saveNow()
    }
  }

  /** Enter in a text field saves at once; Esc leaves the field (the page shortcuts work again). */
  const onFieldKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      e.currentTarget.blur()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      e.currentTarget.blur()
    }
  }

  const onSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (query === null) setQuery(e.currentTarget.value)
      setOpen(true)
      const delta = e.key === 'ArrowDown' ? 1 : -1
      setActive((i) => (items.length ? (Math.min(i, items.length - 1) + delta + items.length) % items.length : 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      if (listOpen && items[current]) pick(items[current])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (listOpen) {
        setQuery(null)
        setOpen(false)
      } else {
        e.currentTarget.blur()
      }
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
  const streetLine = [draft.shippingAddress, draft.shippingLandmark]
    .map((x) => x.trim())
    .filter((x) => x && x !== '-')
    .join(' — ')
  const missingRing = 'border-caution-strong ring-2 ring-caution-soft dark:border-caution-strong'

  return (
    <section
      ref={sectionRef}
      data-testid="address-card"
      data-incomplete={issues.incomplete || undefined}
      data-editing={editing || undefined}
      className="rounded-[var(--radius-lg)] border-0 bg-card p-4 shadow-card"
      onBlur={editing ? onCardBlur : undefined}
      onKeyDown={onCardKeyDown}
    >
      <div className="mb-3 flex min-h-7 items-center gap-2">
        <h3 className="text-call-title text-foreground">{t('address.title')}</h3>
        <span className="ms-auto" />
        {statusBadge}
        {!editing ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2.5"
            data-testid="address-edit"
            onClick={() => {
              setEditing(true)
              window.setTimeout(() => searchRef.current?.focus(), 0)
            }}
          >
            {t('address.edit')}
          </Button>
        ) : null}
      </div>

      {!editing ? (
        <div className="flex items-start gap-2.5 text-call-action font-normal" data-testid="address-summary" dir="auto">
          <span className="grid size-7 shrink-0 place-items-center rounded-md bg-fill text-content-secondary" aria-hidden>
            <MapPin className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="break-words text-foreground">
              {zone}
              {draft.shippingZip.trim() ? <span className="tabular-nums"> · {draft.shippingZip.trim()}</span> : null}
            </p>
            {streetLine ? <p className="mt-0.5 break-words text-body-md text-content-secondary">{streetLine}</p> : null}
          </div>
          <CoverageBadge coverage={placeCoverage} carrier={carrier} />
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

          <div className="relative">
            <Search
              aria-hidden
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-content-secondary"
            />
            <Input
              ref={searchRef}
              data-testid="address-search"
              role="combobox"
              aria-label={t('address.search.label')}
              aria-expanded={listOpen}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={listOpen && items[current] ? `${listId}-${current}` : undefined}
              autoComplete="off"
              spellCheck={false}
              dir="auto"
              value={query ?? zone}
              placeholder={t('address.search.placeholder')}
              onFocus={(e) => {
                const el = e.currentTarget
                if (query === null && zoneMissing && raw) setQuery(raw)
                setActive(0)
                setOpen(true)
                window.setTimeout(() => el.select(), 0)
              }}
              onBlur={() => {
                setQuery(null)
                setOpen(false)
              }}
              onChange={(e) => {
                setQuery(e.target.value)
                setActive(0)
                setOpen(true)
              }}
              onKeyDown={onSearchKeyDown}
              className={cn(
                'h-[44px] rounded-xl ps-9 pe-10 text-call-action font-normal',
                'focus-visible:border-brand-orange focus-visible:ring-4 focus-visible:ring-brand-orange/15 dark:focus-visible:border-brand-orange dark:focus-visible:ring-brand-orange/20',
                zoneMissing && missingRing,
              )}
            />
            <kbd
              aria-hidden
              className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 rounded-md bg-fill px-1.5 text-call-key text-content-secondary"
            >
              D
            </kbd>
            {listOpen ? (
              <div
                id={listId}
                className="absolute inset-x-0 top-full z-50 mt-1.5 overflow-hidden rounded-xl border border-surface-border bg-card p-1 shadow-lg"
              >
                <SearchResults
                  query={q}
                  isPending={geoPending}
                  isFetching={geoFetching}
                  isFetched={geoFetched}
                  itemCount={items.length}
                  isError={searchQ.isError}
                  onRetry={() => void searchQ.refetch()}
                  emptyLabel={t('address.search.none')}
                  emptyGeneric
                  rowKind="text"
                  listProps={{ role: 'listbox', 'aria-label': t('address.search.label') }}
                >
                  {items.map((p, i) => {
                    const { name, where } = placeParts(p, locale)
                    return (
                      <li key={`${p.kind}:${p.governorate}:${p.delegation ?? ''}:${p.locality ?? ''}:${p.zip ?? ''}`}>
                        <Button
                          id={`${listId}-${i}`}
                          type="button"
                          variant="ghost"
                          role="option"
                          tabIndex={-1}
                          aria-selected={i === current}
                          data-testid="address-search-option"
                          onMouseDown={(e) => e.preventDefault()}
                          onMouseEnter={() => setActive(i)}
                          onClick={() => pick(p)}
                          className={cn(
                            'grid h-10 w-full grid-cols-[minmax(0,auto)_minmax(0,1fr)_auto_auto] items-center justify-start gap-2.5 rounded-[10px] px-2.5 text-start text-body-md font-normal text-foreground hover:bg-fill-hover active:bg-fill-active',
                            i === current && 'bg-fill-hover',
                          )}
                        >
                          <span className="truncate font-semibold" dir="auto">
                            {name}
                          </span>
                          <span className="truncate text-content-secondary" dir="auto">
                            {where}
                          </span>
                          <span className="text-body-sm text-content-secondary tabular-nums">{p.zip ?? ''}</span>
                          <CoverageBadge coverage={p.coverage} carrier={searchQ.data?.carrier ?? null} />
                        </Button>
                      </li>
                    )
                  })}
                </SearchResults>
              </div>
            ) : null}
          </div>

          <label className="grid gap-1">
            <span className="text-body-sm font-medium text-content-secondary">{t('address.streetBuilding')}</span>
            <Input
              ref={streetRef}
              data-testid="address-street"
              value={draft.shippingAddress}
              placeholder={t('address.streetHint')}
              onChange={(e) => setDraft((d) => ({ ...d, shippingAddress: e.target.value }))}
              onKeyDown={onFieldKeyDown}
              dir="auto"
              className={cn('h-10 text-call-action font-normal', !zoneMissing && issues.street && missingRing)}
            />
          </label>

          {landmarkOpen || !blankAddressPart(draft.shippingLandmark) ? (
            <label className="grid gap-1">
              <span className="text-body-sm font-medium text-content-secondary">{t('address.landmarkForCourier')}</span>
              <Input
                ref={landmarkRef}
                data-testid="address-landmark"
                value={draft.shippingLandmark}
                placeholder={t('address.landmarkHint')}
                onChange={(e) => setDraft((d) => ({ ...d, shippingLandmark: e.target.value }))}
                onKeyDown={onFieldKeyDown}
                dir="auto"
                className="h-10 text-call-action font-normal"
              />
            </label>
          ) : null}

          <div className="flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1">
            {!landmarkOpen && blankAddressPart(draft.shippingLandmark) ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="-ms-2 h-7 gap-1 px-2"
                data-testid="address-landmark-toggle"
                onClick={() => setLandmarkOpen(true)}
              >
                <Plus className="size-3.5" aria-hidden />
                {t('address.landmarkForCourier')}
              </Button>
            ) : null}
            <span className="ms-auto inline-flex items-center gap-1.5 text-body-sm text-content-secondary">
              {t('address.zip')}
              {zipEditing ? (
                <Input
                  ref={zipRef}
                  data-testid="address-zip"
                  inputMode="numeric"
                  maxLength={4}
                  aria-label={t('address.zip')}
                  aria-invalid={draft.shippingZip.trim() !== '' && !/^\d{4}$/.test(draft.shippingZip.trim()) ? true : undefined}
                  value={draft.shippingZip}
                  onChange={(e) => setDraft((d) => ({ ...d, shippingZip: e.target.value.replace(/\D/g, '').slice(0, 4) }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === 'Escape') {
                      e.preventDefault()
                      e.stopPropagation()
                      setZipEditing(false)
                      void saveNow()
                    }
                  }}
                  className="h-7 w-[4.5rem] text-center tabular-nums"
                />
              ) : (
                <>
                  <span className="font-medium text-foreground tabular-nums" data-testid="address-zip-value">
                    {draft.shippingZip.trim() || '—'}
                  </span>
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="h-auto p-0 text-body-sm text-content-secondary underline underline-offset-2"
                    data-testid="address-zip-edit"
                    onClick={() => setZipEditing(true)}
                  >
                    {t('address.zipEdit')}
                  </Button>
                </>
              )}
            </span>
            <CoverageBadge coverage={placeCoverage} carrier={carrier} />
          </div>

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
