import { forwardRef, useId, useMemo, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { delegationsOf, foldGeoName, matchDelegation, type Delegation } from '@afterlead/shared'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

/**
 * Délégation picker filtered by gouvernorat. The value can only come from the list: typed text that matches nothing
 * is dropped on blur. Keyboard: ↑ ↓ to move, Enter to pick, Esc to close.
 */
export const DelegationCombobox = forwardRef<
  HTMLInputElement,
  {
    id: string
    governorate: string
    value: string
    onChange: (name: string) => void
    invalid?: boolean
    autoFocus?: boolean
    disabled?: boolean
  }
>(function DelegationCombobox({ id, governorate, value, onChange, invalid, autoFocus, disabled }, ref) {
  const { t, locale } = useI18n()
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  const all = useMemo(() => delegationsOf(governorate), [governorate])
  const picked = matchDelegation(governorate, value)
  const label = (d: Delegation) => (locale === 'ar' ? d.ar : d.name)

  const key = foldGeoName(query ?? '')
  const options = key
    ? [
        ...all.filter((d) => foldGeoName(d.name).startsWith(key) || d.ar.startsWith(query!.trim())),
        ...all.filter(
          (d) => !foldGeoName(d.name).startsWith(key) && (foldGeoName(d.name).includes(key) || d.ar.includes(query!.trim())),
        ),
      ]
    : all
  const current = Math.min(active, Math.max(0, options.length - 1))
  const noGov = all.length === 0

  const choose = (d: Delegation) => {
    onChange(d.name)
    setQuery(null)
    setOpen(false)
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
      choose(options[current])
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation()
      setQuery(null)
      setOpen(false)
    } else if (e.key === 'Tab' && open && query && options[current]) {
      choose(options[current])
    }
  }

  const shown = query ?? (picked ? label(picked) : value)

  return (
    <div className="relative">
      <Input
        ref={ref}
        id={id}
        role="combobox"
        aria-expanded={open && options.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-invalid={invalid || undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={disabled || noGov}
        value={shown}
        placeholder={noGov ? t('address.pickGovernorateFirst') : t('address.searchDelegation')}
        onFocus={(e) => {
          setOpen(true)
          e.currentTarget.select()
        }}
        onBlur={() =>
          window.setTimeout(() => {
            if (query !== null) {
              const exact = matchDelegation(governorate, query)
              if (exact) onChange(exact.name)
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
      {open && !noGov ? (
        <div
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-xl border border-surface-border bg-surface-2 p-1 shadow-lg"
        >
          {options.length === 0 ? (
            <p className="px-2.5 py-2 text-field text-neutral-500 dark:text-neutral-400">{t('address.noDelegation')}</p>
          ) : (
            options.map((d, i) => (
              <Button
                key={d.name}
                type="button"
                variant="ghost"
                role="option"
                aria-selected={i === current}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(d)}
                className={cn(
                  'h-[36px] w-full justify-start gap-2 rounded-[10px] px-[12px] text-field font-normal text-content hover:bg-fill-hover active:bg-fill-active',
                  i === current && 'bg-fill-hover',
                )}
              >
                <Check className={cn('size-3.5 shrink-0', picked?.name !== d.name && 'invisible')} />
                <span className="truncate">{label(d)}</span>
              </Button>
            ))
          )}
        </div>
      ) : null}
    </div>
  )
})
