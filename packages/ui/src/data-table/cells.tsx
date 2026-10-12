import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '../cn'

import { dt, statusTone, type StatusTone } from './tokens'

export function CellPrimarySecondary({
  primary,
  secondary,
  secondaryTitle,
  accessory,
  primarySize = 'md',
}: {
  primary: string
  secondary: ReactNode
  secondaryTitle?: string
  accessory?: ReactNode
  primarySize?: 'md' | 'sm'
}) {
  return (
    <div className="min-w-0">
      <div
        title={primary}
        className={cn('truncate leading-5 font-medium', primarySize === 'sm' ? 'text-[13px]' : 'text-[14px]', dt.primary)}
      >
        {primary}
      </div>
      <div className={cn('flex min-w-0 items-center gap-1 text-[12px] leading-5 font-normal', dt.secondary, dt.nums)}>
        <span className="min-w-0 truncate" title={secondaryTitle}>
          {secondary}
        </span>
        {accessory}
      </div>
    </div>
  )
}

export function CellAmount({
  value,
  currency,
  zero = false,
  detail,
}: {
  value: string
  currency?: string
  zero?: boolean
  detail?: ReactNode
}) {
  return (
    <div className={cn('text-end', dt.nums)}>
      <div className={cn('leading-5', zero ? cn('text-[13px] font-normal', dt.tertiary) : dt.primary)}>
        <span className={zero ? undefined : 'text-[13px] font-semibold'}>{value}</span>
        {currency ? (
          <span className={cn('text-[12px] font-normal', zero ? dt.tertiary : dt.secondary)}> {currency}</span>
        ) : null}
      </div>
      {detail ? <div className={cn('text-[12px] leading-5 font-normal', dt.secondary)}>{detail}</div> : null}
    </div>
  )
}

export function CellStatus({
  label,
  tone,
  options,
  value,
  onChange,
}: {
  label: string
  tone: StatusTone
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
}) {
  return (
    <label
      className={cn(
        'group/status relative -ms-2 inline-flex h-[22px] max-w-full items-center rounded-md px-2 text-[12px] leading-none font-medium',
        statusTone[tone],
      )}
    >
      <span className="truncate">{label}</span>
      <ChevronDown className="ms-1 size-3 shrink-0 opacity-0 group-hover/status:opacity-100" />
      <select
        aria-label={label}
        className="absolute inset-0 cursor-pointer opacity-0"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}

export function CellDate({ label, title }: { label: string; title: string }) {
  return (
    <span title={title} className={cn('text-[13px] leading-5 font-normal', dt.meta, dt.nums)}>
      {label}
    </span>
  )
}
