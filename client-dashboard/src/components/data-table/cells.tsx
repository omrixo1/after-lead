import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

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
      <Tooltip>
        <TooltipTrigger asChild>
          <div className={cn('truncate leading-5 font-medium', primarySize === 'sm' ? 'text-[13px]' : 'text-[14px]', dt.primary)}>{primary}</div>
        </TooltipTrigger>
        <TooltipContent>{primary}</TooltipContent>
      </Tooltip>
      <div className={cn('flex min-w-0 items-center gap-1 text-[12px] leading-5 font-normal', dt.secondary, dt.nums)}>
        {secondaryTitle ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="min-w-0 truncate">{secondary}</span>
            </TooltipTrigger>
            <TooltipContent>{secondaryTitle}</TooltipContent>
          </Tooltip>
        ) : (
          <span className="min-w-0 truncate">{secondary}</span>
        )}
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
        {currency ? <span className={cn('text-[12px] font-normal', zero ? dt.tertiary : dt.secondary)}> {currency}</span> : null}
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
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={label}
        className={cn(
          'group/status -ms-2 inline-flex h-[22px] max-w-full items-center rounded-md px-2 text-[12px] leading-none font-medium outline-none',
          statusTone[tone],
        )}
      >
        <span className="truncate">{label}</span>
        <span className="ms-1 inline-flex opacity-0 group-hover/status:opacity-100 group-data-[state=open]/status:opacity-100">
          <ChevronDown className="size-3 shrink-0" />
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {options.map((option) => (
          <DropdownMenuItem key={option.value} onSelect={() => onChange(option.value)}>
            <span className={cn(option.value === value && 'font-medium')}>{option.label}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function CellDate({ label, title }: { label: string; title: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn('text-[13px] leading-5 font-normal', dt.meta, dt.nums)}>{label}</span>
      </TooltipTrigger>
      <TooltipContent>{title}</TooltipContent>
    </Tooltip>
  )
}
