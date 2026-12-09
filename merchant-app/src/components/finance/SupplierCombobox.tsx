import { useMemo, useState } from 'react'
import { Check, ChevronDown, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'

import { APP_SEARCH_INPUT_PROPS } from '@afterlead/ui'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useI18n } from '@/lib/i18n'
import { SearchResults } from '@/components/ui/search-results'
import { cn } from '@/lib/utils'

export type SupplierComboboxOption = { id: string; name: string }

/** Searchable supplier picker with optional “create supplier” footer action. */
export function SupplierCombobox({
  value,
  options,
  onChange,
  noneLabel,
  createHref = '/app/products/achats?tab=fournisseurs&new=1',
  createLabel,
  disabled,
  className,
}: {
  value: string
  options: SupplierComboboxOption[]
  onChange: (id: string) => void
  noneLabel: string
  createHref?: string
  createLabel: string
  disabled?: boolean
  className?: string
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')

  const selected = options.find((o) => o.id === value)
  const needle = q.trim()
  const filtered = useMemo(() => {
    const key = needle.toLowerCase()
    if (!key) return options
    return options.filter((o) => o.name.toLowerCase().includes(key))
  }, [options, needle])

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQ('')
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          disabled={disabled}
          className={cn('h-9 w-full justify-between px-2.5 font-normal', className)}
        >
          <span className={cn('truncate', !selected && 'text-neutral-400 dark:text-neutral-500')}>
            {selected?.name ?? noneLabel}
          </span>
          <ChevronDown className="size-3.5 opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-[240px] p-0" align="start">
        <div className="border-b border-neutral-100 p-2 dark:border-neutral-800">
          <Input
            {...APP_SEARCH_INPUT_PROPS}
            className="h-8"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('supplier.search')}
            autoFocus
          />
        </div>
        <div className="max-h-56 overflow-auto p-1">
          <ul>
            <li>
              <button
                type="button"
                className={cn(
                  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-body-md hover:bg-neutral-100 dark:hover:bg-neutral-800',
                  !value && 'bg-neutral-50 dark:bg-white/[0.06]',
                )}
                onClick={() => {
                  onChange('')
                  setOpen(false)
                }}
              >
                <Check className={cn('size-3.5 shrink-0', value && 'invisible')} />
                <span className="text-neutral-500">{noneLabel}</span>
              </button>
            </li>
          </ul>
          {needle ? (
            <SearchResults
              query={needle}
              isPending={false}
              isFetching={false}
              isFetched
              itemCount={filtered.length}
              emptyGeneric
              rowKind="text"
              listProps={{ className: 'p-0' }}
            >
              {filtered.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    className={cn(
                      'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-body-md hover:bg-neutral-100 dark:hover:bg-neutral-800',
                      value === o.id && 'bg-neutral-50 dark:bg-white/[0.06]',
                    )}
                    onClick={() => {
                      onChange(o.id)
                      setOpen(false)
                    }}
                  >
                    <Check className={cn('size-3.5 shrink-0', value !== o.id && 'invisible')} />
                    <span className="truncate font-medium">{o.name}</span>
                  </button>
                </li>
              ))}
            </SearchResults>
          ) : (
            <ul>
              {filtered.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    className={cn(
                      'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-body-md hover:bg-neutral-100 dark:hover:bg-neutral-800',
                      value === o.id && 'bg-neutral-50 dark:bg-white/[0.06]',
                    )}
                    onClick={() => {
                      onChange(o.id)
                      setOpen(false)
                    }}
                  >
                    <Check className={cn('size-3.5 shrink-0', value !== o.id && 'invisible')} />
                    <span className="truncate font-medium">{o.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="border-t border-neutral-100 p-1 dark:border-neutral-800">
          <Button type="button" variant="ghost" size="sm" className="h-8 w-full justify-start" asChild>
            <Link to={createHref} onClick={() => setOpen(false)}>
              <Plus className="size-3.5" />
              {createLabel}
            </Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
