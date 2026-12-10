import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'
import { sx } from '@/pages/settings/settings-ui'

import { control } from './handout-utils'

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cn('flex flex-col gap-1', className)}>
      <span className={sx.label}>{label}</span>
      {children}
      {hint ? <span className={cn(sx.help, 'mt-0')}>{hint}</span> : null}
    </label>
  )
}

export function QtyInput({
  value,
  onChange,
  max,
  min = 0,
  invalid,
  label,
  className,
  disabled,
}: {
  value: number
  onChange: (n: number) => void
  max?: number
  min?: number
  invalid?: boolean
  label: string
  className?: string
  disabled?: boolean
}) {
  return (
    <input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      disabled={disabled}
      aria-label={label}
      className={cn(control, 'w-20 text-end tabular-nums', invalid && 'border-red-500 focus:border-red-500', className)}
      value={Number.isFinite(value) ? value : 0}
      onChange={(e) => onChange(Math.max(min, Math.trunc(Number(e.target.value) || 0)))}
      onFocus={(e) => e.target.select()}
    />
  )
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {children}
    </p>
  )
}
