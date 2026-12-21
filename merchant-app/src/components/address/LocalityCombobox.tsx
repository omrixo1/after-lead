import { forwardRef, useId, useMemo, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { foldGeoName } from '@afterlead/shared'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export type LocalityOption = { name: string; zip: string | null; ar: string | null }

/**
 * Localité / ville picker filtered by délégation. Searchable, same overlay pattern as the other address comboboxes.
 */
export const LocalityCombobox = forwardRef<
  HTMLInputElement,
  {
    id: string
    options: LocalityOption[]
    value: string
    onChange: (next: LocalityOption | null) => void
    invalid?: boolean
    disabled?: boolean
    placeholder?: string
  }
>(function LocalityCombobox({ id, options, value, onChange, invalid, disabled, placeholder }, ref) {
  const { t, locale } = useI18n()
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  const labelOf = (o: LocalityOption) => (locale === 'ar' && o.ar ? o.ar : o.name)
  const picked = options.find((o) => o.name === value) ?? (value.trim() ? { name: value, zip: null, ar: null } : null)

  const key = foldGeoName(query ?? '')
  const filtered = useMemo(() => {
    if (!key) return options
    return [
      ...options.filter((o) => foldGeoName(o.name).startsWith(key) || (o.ar ?? '').startsWith(query!.trim())),
      ...options.filter(
        (o) =>
          !foldGeoName(o.name).startsWith(key) &&
          (foldGeoName(o.name).includes(key) || (o.ar ?? '').includes(query!.trim()) || (o.zip ?? '').startsWith(key)),
      ),
    ]
  }, [options, key, query])
  const current = Math.min(active, Math.max(0, filtered.length - 1))
  const blocked = Boolean(disabled)

  const choose = (o: LocalityOption) => {
    onChange(o)
    setQuery(null)
    setOpen(false)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setOpen(true)
      const delta = e.key === 'ArrowDown' ? 1 : -1
      setActive((i) => (filtered.length ? (Math.min(i, filtered.length - 1) + delta + filtered.length) % filtered.length : 0))
    } else if (e.key === 'Enter' && open && filtered[current]) {
      e.preventDefault()
      e.stopPropagation()
      choose(filtered[current])
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation()
      setQuery(null)
      setOpen(false)
    } else if (e.key === 'Tab' && open && query && filtered[current]) {
      choose(filtered[current])
    }
  }

  const shown = query ?? (picked ? labelOf(picked) : value)

  return (
    <div className="relative">
      <Input
        ref={ref}
        id={id}
        data-testid="address-locality"
        role="combobox"
        aria-expanded={open && filtered.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-invalid={invalid || undefined}
        autoComplete="off"
        disabled={blocked}
        value={shown}
        placeholder={placeholder ?? t('address.searchLocality')}
        onFocus={(e) => {
          setOpen(true)
          e.currentTarget.select()
        }}
        onBlur={() =>
          window.setTimeout(() => {
            if (query !== null) {
              const exact = options.find(
                (o) => foldGeoName(o.name) === foldGeoName(query) || foldGeoName(o.ar) === foldGeoName(query),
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
      {open && !blocked ? (
        <div
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-xl border border-surface-border bg-surface-2 p-1 shadow-lg"
        >
          {filtered.length === 0 ? (
            <p className="px-2.5 py-2 text-field text-neutral-500 dark:text-neutral-400">{t('address.noLocality')}</p>
          ) : (
            filtered.map((o, i) => (
              <Button
                key={`${o.name}:${o.zip ?? ''}`}
                type="button"
                variant="ghost"
                role="option"
                tabIndex={-1}
                aria-selected={i === current}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(o)}
                className={cn(
                  'h-10 w-full justify-start gap-2 rounded-[10px] px-[12px] text-field font-normal text-content hover:bg-fill-hover active:bg-fill-active',
                  i === current && 'bg-fill-hover',
                )}
              >
                <Check className={cn('size-3.5 shrink-0', picked?.name !== o.name && 'invisible')} />
                <span className="min-w-0 flex-1 truncate">{labelOf(o)}</span>
                {o.zip ? <span className="tabular-nums text-content-secondary">{o.zip}</span> : null}
              </Button>
            ))
          )}
        </div>
      ) : null}
    </div>
  )
})
