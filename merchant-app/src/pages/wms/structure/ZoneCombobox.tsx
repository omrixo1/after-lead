import { useId, useState, type KeyboardEvent } from 'react'
import { Check, Plus } from 'lucide-react'
import { structureZoneKey } from '@afterlead/shared'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { StructureArea } from '@/lib/wms-structure-api'

import { matchZone } from './shelf-model'

type Option = { kind: 'area'; area: StructureArea } | { kind: 'create'; name: string }

/**
 * Zone picker: existing zones first (filtered as you type), "Create …" last.
 * Typing an existing name in another case selects that zone, so no duplicates.
 */
export function ZoneCombobox({
  id,
  areas,
  value,
  onChange,
  placeholder,
}: {
  id: string
  areas: StructureArea[]
  value: string
  onChange: (name: string) => void
  placeholder?: string
}) {
  const { t } = useI18n()
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const query = structureZoneKey(value)
  const matched = matchZone(areas, value)
  const options: Option[] = [
    ...areas
      .filter((a) => !query || structureZoneKey(a.name).includes(query))
      .map((area) => ({ kind: 'area' as const, area })),
    ...(value.trim() && !matched ? [{ kind: 'create' as const, name: value.trim().replace(/\s+/g, ' ') }] : []),
  ]
  const current = Math.min(active, Math.max(0, options.length - 1))

  const choose = (o: Option) => {
    onChange(o.kind === 'area' ? o.area.name : o.name)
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
      choose(options[current])
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
    }
  }

  return (
    <div className="relative">
      <Input
        id={id}
        role="combobox"
        aria-expanded={open && options.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        value={value}
        maxLength={40}
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onChange={(e) => {
          onChange(e.target.value)
          setActive(0)
          setOpen(true)
        }}
        onKeyDown={onKeyDown}
      />
      {matched ? (
        <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
          {t('wms.shelves.zone.existing')}
        </span>
      ) : null}
      {open && options.length ? (
        <div
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-full z-50 mt-1 max-h-60 overflow-y-auto rounded-xl border border-neutral-200 bg-white p-1 shadow-lg dark:border-white/10 dark:bg-neutral-900"
        >
          {options.map((o, i) => {
            const selected = o.kind === 'area' && matched?.id === o.area.id
            return (
              <Button
                key={o.kind === 'area' ? o.area.id : '__create__'}
                type="button"
                variant="ghost"
                role="option"
                aria-selected={i === current}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(o)}
                className={cn(
                  'h-9 w-full justify-start gap-2 rounded-lg px-2.5 font-normal',
                  i === current && 'bg-neutral-100 dark:bg-white/[0.06]',
                  o.kind === 'create' && 'text-primary',
                )}
              >
                {o.kind === 'area' ? (
                  <>
                    <Check className={cn('size-3.5', selected ? 'opacity-100' : 'opacity-0')} />
                    <span className="truncate">{o.area.name}</span>
                  </>
                ) : (
                  <>
                    <Plus className="size-3.5" />
                    <span className="truncate">{t('wms.shelves.zone.create', { name: o.name })}</span>
                  </>
                )}
              </Button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
