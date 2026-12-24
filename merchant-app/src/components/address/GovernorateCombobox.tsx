import { forwardRef, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { canonicalGovernorate, foldGeoName, governorateLabel } from '@afterlead/shared'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/lib/i18n'
import { TN_GOVERNORATES } from '@/lib/tn-governorates'
import { cn } from '@/lib/utils'

import { AddressSearchOverlay } from './AddressSearchOverlay'

/**
 * Gouvernorat picker (same combobox pattern as Délégation). Value must come from the list.
 */
export const GovernorateCombobox = forwardRef<
  HTMLInputElement,
  {
    id: string
    value: string
    onChange: (name: string) => void
    invalid?: boolean
    autoFocus?: boolean
    disabled?: boolean
    /** Empty-state placeholder (defaults to address.choose « Choisir… »). */
    placeholder?: string
    overlay?: boolean
  }
>(function GovernorateCombobox({ id, value, onChange, invalid, autoFocus, disabled, placeholder, overlay = false }, ref) {
  const { t, locale } = useI18n()
  const listId = useId()
  const innerRef = useRef<HTMLInputElement | null>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState<string | null>(null)
  const [active, setActive] = useState(0)

  const all = useMemo(
    () =>
      [...TN_GOVERNORATES].sort((a, b) =>
        governorateLabel(a, locale).localeCompare(governorateLabel(b, locale), locale),
      ),
    [locale],
  )
  const picked = canonicalGovernorate(value) ?? ''
  const labelOf = (g: string) => governorateLabel(g, locale)

  const key = foldGeoName(query ?? '')
  const options = key
    ? all.filter((g) => {
        const lbl = foldGeoName(labelOf(g))
        return lbl.includes(key) || foldGeoName(g).includes(key)
      })
    : all
  const current = Math.min(active, Math.max(0, options.length - 1))

  const choose = (g: string) => {
    onChange(g)
    setQuery(null)
    setOpen(false)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setOpen(true)
      const delta = e.key === 'ArrowDown' ? 1 : -1
      setActive((i) =>
        options.length ? (Math.min(i, options.length - 1) + delta + options.length) % options.length : 0,
      )
    } else if (e.key === 'Enter' && open && options[current]) {
      e.preventDefault()
      e.stopPropagation()
      choose(options[current]!)
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation()
      setQuery(null)
      setOpen(false)
    } else if (e.key === 'Tab' && open && query && options[current]) {
      choose(options[current]!)
    }
  }

  const shown = query ?? (picked ? labelOf(picked) : value)

  return (
    <div className="relative">
      <Input
        ref={(el) => {
          innerRef.current = el
          if (typeof ref === 'function') ref(el)
          else if (ref) ref.current = el
        }}
        id={id}
        role="combobox"
        aria-expanded={open && options.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-invalid={invalid || undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={disabled}
        value={shown}
        placeholder={placeholder ?? t('address.choose')}
        onFocus={(e) => {
          setOpen(true)
          e.currentTarget.select()
        }}
        onBlur={() =>
          window.setTimeout(() => {
            if (query !== null) {
              const exact = all.find(
                (g) =>
                  foldGeoName(labelOf(g)) === foldGeoName(query) ||
                  foldGeoName(g) === foldGeoName(query),
              )
              if (exact) onChange(exact)
            }
            setQuery(null)
            setOpen(false)
          }, 120)
        }
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
          setOpen(true)
        }}
        onKeyDown={onKeyDown}
        className="pe-8"
        dir="auto"
      />
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute end-2.5 top-1/2 size-4 -translate-y-1/2 text-neutral-400"
      />
      {(() => {
        const list = (
          <>
            {options.length === 0 ? (
              <p className="px-2.5 py-2 text-field text-neutral-500 dark:text-neutral-400">
                {t('address.noDelegation')}
              </p>
            ) : (
              options.map((g, i) => (
                <Button
                  key={g}
                  type="button"
                  variant="ghost"
                  role="option"
                  aria-selected={i === current}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(g)}
                  className={cn(
                    'h-[36px] w-full justify-start gap-2 rounded-[10px] px-[12px] text-start text-field font-normal text-content hover:bg-fill-hover active:bg-fill-active',
                    i === current && 'bg-fill-hover',
                  )}
                >
                  <Check className={cn('size-3.5 shrink-0', picked !== g && 'invisible')} />
                  <span className="min-w-0 flex-1 truncate text-start">{labelOf(g)}</span>
                </Button>
              ))
            )}
          </>
        )
        if (overlay) {
          return (
            <AddressSearchOverlay open={open} anchorRef={innerRef} id={listId}>
              <div role="listbox">{list}</div>
            </AddressSearchOverlay>
          )
        }
        return open ? (
          <div
            id={listId}
            role="listbox"
            className="absolute inset-x-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-xl border border-surface-border bg-surface-2 p-1 shadow-lg"
          >
            {list}
          </div>
        ) : null
      })()}
    </div>
  )
})
