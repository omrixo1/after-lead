import { forwardRef, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import {
  canonicalGovernorate,
  delegationsOf,
  foldGeoName,
  matchDelegation,
  TN_DELEGATIONS,
  type Delegation,
} from '@afterlead/shared'

import { Input } from '@/components/ui/input'
import { useI18n } from '@/lib/i18n'
import { useClientGeo } from '@/lib/load-client-geo'
import { cn } from '@/lib/utils'

import { AddressComboOption } from './AddressComboOption'
import { AddressSearchOverlay } from './AddressSearchOverlay'

export type DelegationPick = Delegation & { matchedLocality?: string | null }

function allDelegations(): Delegation[] {
  return Object.keys(TN_DELEGATIONS).flatMap((g) => delegationsOf(g))
}

/**
 * Délégation picker. Default: filtered by gouvernorat (create-order / suppliers).
 * `allowAnyGovernorate`: search every délégation (and localité names) even with no gouvernorat;
 * a set gouvernorat filters the list, with « Chercher partout ».
 */
export const DelegationCombobox = forwardRef<
  HTMLInputElement,
  {
    id: string
    governorate: string
    value: string
    onChange: (name: string) => void
    onPick?: (d: DelegationPick) => void
    invalid?: boolean
    autoFocus?: boolean
    disabled?: boolean
    allowAnyGovernorate?: boolean
    overlay?: boolean
    hint?: string
  }
>(function DelegationCombobox(
  {
    id,
    governorate,
    value,
    onChange,
    onPick,
    invalid,
    autoFocus,
    disabled,
    allowAnyGovernorate = false,
    overlay = true,
    hint,
  },
  ref,
) {
  const { t, locale } = useI18n()
  const geo = useClientGeo()
  const listId = useId()
  const innerRef = useRef<HTMLInputElement | null>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState<string | null>(null)
  const queryRef = useRef<string | null>(null)
  queryRef.current = query
  const valueRef = useRef(value)
  valueRef.current = value
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const [active, setActive] = useState(0)
  const [everywhere, setEverywhere] = useState(false)
  const commitTyped = () => {
    const typed = queryRef.current?.trim() ?? ''
    if (typed && typed !== valueRef.current.trim()) onChangeRef.current(typed)
  }

  const gov = allowAnyGovernorate && everywhere ? '' : governorate
  const noGovLocked = !allowAnyGovernorate && delegationsOf(governorate).length === 0
  const picked = matchDelegation(governorate, value) ?? (allowAnyGovernorate ? matchDelegation(null, value) : null)
  const label = (d: { name: string; ar: string }) => (locale === 'ar' ? d.ar : d.name)

  const options: DelegationPick[] = useMemo(() => {
    const q = (query ?? '').trim()
    if (allowAnyGovernorate) {
      if (geo) {
        const found = geo.searchDelegations(q, {
          governorate: gov || null,
          // Typed search stays short. Empty + no gouvernorat used to mount every délégation (~264).
          limit: q ? 12 : gov ? 300 : 24,
        })
        // Keep the already selected délégation in the list so the open list can scroll to it.
        if (!q && picked && !found.some((d) => d.name === picked.name && d.governorate === picked.governorate)) {
          return [picked, ...found]
        }
        return found
      }
      const pool = gov ? delegationsOf(gov) : allDelegations()
      const key = foldGeoName(q)
      if (!key) return gov ? pool : pool.slice(0, 24)
      return pool.filter(
        (d) => foldGeoName(d.name).includes(key) || d.ar.includes(q) || foldGeoName(d.governorate).includes(key),
      )
    }
    const all = delegationsOf(governorate)
    const key = foldGeoName(query ?? '')
    if (!key) return all
    return [
      ...all.filter((d) => foldGeoName(d.name).startsWith(key) || d.ar.startsWith(query!.trim())),
      ...all.filter(
        (d) => !foldGeoName(d.name).startsWith(key) && (foldGeoName(d.name).includes(key) || d.ar.includes(query!.trim())),
      ),
    ]
  }, [allowAnyGovernorate, geo, gov, governorate, query, picked])

  const current = Math.min(active, Math.max(0, options.length - 1))

  useEffect(() => {
    if (!open || query !== null || !picked) return
    const i = options.findIndex((d) => d.name === picked.name && d.governorate === picked.governorate)
    if (i >= 0) setActive(i)
  }, [open, query, picked])

  useEffect(() => {
    if (!open) return
    const id = window.requestAnimationFrame(() => {
      document.getElementById(listId)?.querySelector('[data-picked="true"]')?.scrollIntoView({ block: 'nearest' })
      const el = innerRef.current
      if (query === null && el && document.activeElement === el) el.select()
    })
    return () => window.cancelAnimationFrame(id)
  }, [open, listId, picked, query])

  useEffect(() => {
    if (!open) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      setQuery(null)
      setOpen(false)
      setEverywhere(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node
      if (innerRef.current?.contains(target)) return
      if (document.getElementById(listId)?.contains(target)) return
      // Keep an unmatched typed délégation in the draft so the page can refuse to save it.
      commitTyped()
      setQuery(null)
      setOpen(false)
      setEverywhere(false)
    }
    window.addEventListener('pointerdown', onPointer, true)
    return () => window.removeEventListener('pointerdown', onPointer, true)
  }, [open, listId])
  const showEverywhere = allowAnyGovernorate && Boolean(canonicalGovernorate(governorate)) && !everywhere

  const setRefs = (el: HTMLInputElement | null) => {
    innerRef.current = el
    if (typeof ref === 'function') ref(el)
    else if (ref) ref.current = el
  }

  const choose = (d: DelegationPick) => {
    if (onPick) onPick(d)
    else onChange(d.name)
    setQuery(null)
    setOpen(false)
    setEverywhere(false)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setOpen(true)
      const delta = e.key === 'ArrowDown' ? 1 : -1
      setActive((i) => (options.length ? (Math.min(i, options.length - 1) + delta + options.length) % options.length : 0))
    } else if (e.key === 'Enter' && open && options[current]) {
      e.preventDefault()
      e.stopPropagation()
      choose(options[current]!)
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation()
      setQuery(null)
      setOpen(false)
      setEverywhere(false)
    } else if (e.key === 'Tab' && open && query && options[current]) {
      choose(options[current]!)
    }
  }

  const shown = query ?? (picked ? label(picked) : value)

  const list = (
    <>
      {options.length === 0 ? (
        <p className="px-2.5 py-2 text-field text-neutral-500 dark:text-neutral-400">{t('address.noDelegation')}</p>
      ) : (
        options.map((d, i) => (
          <AddressComboOption
            key={`${d.governorate}|${d.name}`}
            active={i === current}
            aria-selected={picked?.name === d.name && picked?.governorate === d.governorate}
            data-picked={picked?.name === d.name && picked?.governorate === d.governorate ? 'true' : undefined}
            data-testid="address-deleg-option"
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => setActive(i)}
            onClick={() => choose(d)}
          >
            <Check className={cn('size-3.5 shrink-0', picked?.name !== d.name || picked?.governorate !== d.governorate ? 'invisible' : '')} />
            <span className="min-w-0 flex-1 truncate" dir="auto">
              {label(d)}
              {d.matchedLocality ? (
                <span className="text-content-secondary"> · {d.matchedLocality}</span>
              ) : null}
            </span>
            {!canonicalGovernorate(gov) ? (
              <span className="shrink-0 truncate text-body-sm text-content-secondary">{d.governorate}</span>
            ) : null}
          </AddressComboOption>
        ))
      )}
      {showEverywhere ? (
        <AddressComboOption
          data-testid="address-deleg-everywhere"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setEverywhere(true)
            setActive(0)
            setOpen(true)
            innerRef.current?.focus()
          }}
          className="mt-0.5 font-medium text-content-secondary"
        >
          {t('address.search.everywhere')}
        </AddressComboOption>
      ) : null}
    </>
  )

  return (
    <div className="relative">
      <Input
        ref={setRefs}
        id={id}
        data-testid="address-deleg-input"
        role="combobox"
        aria-expanded={open && (options.length > 0 || showEverywhere)}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-invalid={invalid || undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={disabled || noGovLocked}
        value={shown}
        placeholder={noGovLocked ? t('address.pickGovernorateFirst') : t('address.searchDelegation')}
        onFocus={(e) => {
          setOpen(true)
          const el = e.currentTarget
          el.select()
          window.requestAnimationFrame(() => el.select())
        }}
        onMouseDown={() => {
          if (!noGovLocked) setOpen(true)
        }}
        onMouseUp={(e) => {
          e.preventDefault()
          e.currentTarget.select()
        }}
        onBlur={() =>
          window.setTimeout(() => {
            // Keep an unmatched typed délégation in the draft so the page can refuse to save it.
            commitTyped()
            setQuery(null)
            setOpen(false)
            setEverywhere(false)
          }, 120)
        }
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
          setOpen(true)
        }}
        onKeyDown={onKeyDown}
        className={hint ? 'pe-16' : 'pe-8'}
        dir="auto"
      />
      {hint ? (
        <kbd
          aria-hidden
          className="pointer-events-none absolute end-8 top-1/2 -translate-y-1/2 rounded-md bg-fill px-1.5 text-call-key text-content-secondary"
        >
          {hint}
        </kbd>
      ) : null}
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute end-2.5 top-1/2 size-4 -translate-y-1/2 text-neutral-400"
      />
      {overlay ? (
        <AddressSearchOverlay open={open && !noGovLocked} anchorRef={innerRef} id={listId}>
          <div role="listbox">{list}</div>
        </AddressSearchOverlay>
      ) : open && !noGovLocked ? (
        <div
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-xl border border-surface-border bg-surface-2 p-1 shadow-lg"
        >
          {list}
        </div>
      ) : null}
    </div>
  )
})
