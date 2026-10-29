import { Check, ChevronDown } from 'lucide-react'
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
        className={cn(dt.truncate, 'leading-5 font-medium', primarySize === 'sm' ? 'text-[13px]' : 'text-[14px]', dt.primary)}
      >
        {primary}
      </div>
      <div className={cn('flex min-w-0 items-center gap-1 text-[12px] leading-4 font-normal', dt.secondary, dt.nums)}>
        <span className={cn('min-w-0', dt.truncate)} title={secondaryTitle}>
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
    <div className={cn('text-end', dt.nums, dt.nowrap)}>
      <div className={cn('inline-flex items-baseline gap-0.5 leading-5', zero ? dt.tertiary : dt.primary)}>
        <span className={zero ? 'text-[14px] font-normal' : 'text-[14px] font-semibold'}>{value}</span>
        {currency ? (
          <span className={cn('text-[11px] font-normal', zero ? dt.tertiary : dt.secondary)}>{currency}</span>
        ) : null}
      </div>
      {detail ? <div className={cn('text-[12px] leading-4 font-normal', dt.secondary)}>{detail}</div> : null}
    </div>
  )
}

export function CellStatus({
  label,
  tone,
  options,
  value,
  onChange,
  icon,
}: {
  label: string
  tone: StatusTone
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
  icon?: 'check'
}) {
  return (
    <label
      className={cn(
        'group/status relative inline-flex h-[22px] max-w-full items-center gap-1 rounded-[6px] px-2 text-[12px] leading-none font-medium',
        statusTone[tone],
      )}
    >
      {icon === 'check' ? <Check className="size-3 shrink-0" strokeWidth={2.5} aria-hidden /> : null}
      <span className={dt.truncate}>{label}</span>
      <ChevronDown className="size-3 shrink-0 opacity-0 transition-opacity group-hover/status:opacity-70" />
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

export function CellDate({ label, title, urgent = false }: { label: string; title: string; urgent?: boolean }) {
  return (
    <span title={title} className={cn('inline-flex items-center gap-1.5 text-[12px] leading-4 font-normal', dt.secondary, dt.nums, dt.nowrap)}>
      {urgent ? <span className="size-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden /> : null}
      {label}
    </span>
  )
}
