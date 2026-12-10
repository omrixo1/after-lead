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

/** Compact − n + stepper (no native number spinner). Middle is a plain text field. */
export function Stepper({
  value,
  onChange,
  min = 0,
  max,
  label,
  title,
  disabled,
  invalid,
}: {
  value: number
  onChange: (n: number) => void
  min?: number
  max?: number
  label: string
  title?: string
  disabled?: boolean
  invalid?: boolean
}) {
  const n = Number.isFinite(value) ? value : 0
  const atMin = n <= min
  const atMax = max != null && n >= max
  const clamp = (raw: number) => {
    let next = Math.max(min, Math.trunc(raw) || 0)
    if (max != null) next = Math.min(max, next)
    return next
  }
  return (
    <div
      className={cn(
        'inline-flex h-8 items-center rounded-lg border border-surface-border bg-surface-2',
        invalid && 'border-red-500',
      )}
      title={title}
    >
      <button
        type="button"
        className="flex size-8 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40"
        disabled={disabled || atMin}
        aria-label={`− ${label}`}
        onClick={() => onChange(clamp(n - 1))}
      >
        −
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        disabled={disabled}
        aria-label={label}
        data-autofocus="stepper"
        className="w-9 border-0 bg-transparent p-0 text-center text-sm font-medium tabular-nums outline-none disabled:opacity-40"
        value={n}
        onChange={(e) => onChange(clamp(Number(e.target.value.replace(/\D/g, ''))))}
        onFocus={(e) => e.target.select()}
      />
      <button
        type="button"
        className="flex size-8 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40"
        disabled={disabled || atMax}
        aria-label={`+ ${label}`}
        onClick={() => onChange(clamp(n + 1))}
      >
        +
      </button>
    </div>
  )
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {children}
    </p>
  )
}
