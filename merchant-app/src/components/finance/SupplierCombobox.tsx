import { useMemo, useState } from 'react'
import { Check, ChevronDown, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useI18n } from '@/lib/i18n'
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
 const filtered = useMemo(() => {
 const key = q.trim().toLowerCase()
 if (!key) return options
 return options.filter((o) => o.name.toLowerCase().includes(key))
 }, [options, q])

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
 <span className={cn('truncate', !selected && 'text-ink-disabled text-ink-secondary')}>
 {selected?.name ?? noneLabel}
 </span>
 <ChevronDown className="size-3.5 opacity-50" aria-hidden />
 </Button>
 </PopoverTrigger>
 <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-[240px] p-0" align="start">
 <div className="border-b border-subtle p-2 border-default">
 <Input
 className="h-8"
 value={q}
 onChange={(e) => setQ(e.target.value)}
 placeholder={t('supplier.search')}
 autoFocus
 />
 </div>
 <ul className="max-h-56 overflow-auto p-1">
 <li>
 <button
 type="button"
 className={cn(
 'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-body-md hover:bg-surface-hover hover:bg-surface-0',
 !value && 'bg-surface-hover bg-surface/[0.06]',
 )}
 onClick={() => {
 onChange('')
 setOpen(false)
 }}
 >
 <Check className={cn('size-3.5 shrink-0', value && 'invisible')} />
 <span className="text-ink-secondary">{noneLabel}</span>
 </button>
 </li>
 {filtered.map((o) => (
 <li key={o.id}>
 <button
 type="button"
 className={cn(
 'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-body-md hover:bg-surface-hover hover:bg-surface-0',
 value === o.id && 'bg-surface-hover bg-surface/[0.06]',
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
 {filtered.length === 0 ? (
 <li className="px-2 py-2 text-body-sm text-ink-secondary">{t('supplier.empty.list')}</li>
 ) : null}
 </ul>
 <div className="border-t border-subtle p-1 border-default">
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
