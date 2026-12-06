import * as React from 'react'

import { cn } from '../cn'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../primitives/select'

/** Radix Select forbids `""` as an item value; filters use it for "All". */
const EMPTY_VALUE = '__al_empty__'
const toItemValue = (value: string | number) => (value === '' ? EMPTY_VALUE : String(value))
const fromItemValue = (value: string) => (value === EMPTY_VALUE ? '' : value)

export type FilterSelectProps = {
  value: string | number
  onValueChange: (value: string) => void
  children: React.ReactNode
  id?: string
  'aria-label'?: string
  placeholder?: React.ReactNode
  disabled?: boolean
  className?: string
  contentClassName?: string
}

/** Toolbar / filter / page-size picker with the shared animated popover. Form fields stay native. */
export function FilterSelect({
  value,
  onValueChange,
  children,
  id,
  'aria-label': ariaLabel,
  placeholder,
  disabled,
  className,
  contentClassName,
}: FilterSelectProps) {
  return (
    <Select value={toItemValue(value)} onValueChange={(next) => onValueChange(fromItemValue(next))} disabled={disabled}>
      <SelectTrigger id={id} aria-label={ariaLabel} className={cn('h-[32px] w-auto min-w-0 gap-1.5 text-label', className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className={contentClassName}>{children}</SelectContent>
    </Select>
  )
}

export function FilterSelectItem({
  value,
  ...props
}: Omit<React.ComponentProps<typeof SelectItem>, 'value'> & { value: string | number }) {
  return <SelectItem value={toItemValue(value)} {...props} />
}
