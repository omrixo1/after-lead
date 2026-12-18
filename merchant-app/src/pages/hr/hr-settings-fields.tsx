import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'
import { sx } from '@/pages/settings/settings-ui'
import { hrInputClass } from '@/pages/hr/hr-ui'

export function HrMoneyField({
  label,
  help,
  value,
  onChange,
  disabled,
}: {
  label: string
  help?: string
  value: string
  onChange: (v: string) => void
  disabled?: boolean
}) {
  return (
    <label className="block py-3 first:pt-0 last:pb-0">
      {label ? <span className={sx.label}>{label}</span> : null}
      <div className={cn('relative', label ? 'mt-1.5' : undefined)}>
        <input
          className={cn(hrInputClass(), 'pe-14')}
          inputMode="decimal"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-body-sm text-content-secondary">
          TND
        </span>
      </div>
      {help ? <p className={sx.help}>{help}</p> : null}
    </label>
  )
}

export function HrPercentField({
  label,
  help,
  /** Display as percent string e.g. "9.18" from bps/100. */
  value,
  onChange,
  disabled,
}: {
  label: string
  help?: string
  value: string
  onChange: (v: string) => void
  disabled?: boolean
}) {
  return (
    <label className="block py-3 first:pt-0 last:pb-0">
      {label ? <span className={sx.label}>{label}</span> : null}
      <div className={cn('relative', label ? 'mt-1.5' : undefined)}>
        <input
          className={cn(hrInputClass(), 'pe-10')}
          inputMode="decimal"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-body-sm text-content-secondary">
          %
        </span>
      </div>
      {help ? <p className={sx.help}>{help}</p> : null}
    </label>
  )
}

export function HrNumberField({
  label,
  help,
  value,
  onChange,
  disabled,
  step,
  min,
}: {
  label: string
  help?: string
  value: string | number
  onChange: (v: string) => void
  disabled?: boolean
  step?: string
  min?: number
}) {
  return (
    <label className="block py-3 first:pt-0 last:pb-0">
      {label ? <span className={sx.label}>{label}</span> : null}
      <input
        className={cn(hrInputClass(), label ? 'mt-1.5' : undefined)}
        type="number"
        step={step}
        min={min}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {help ? <p className={sx.help}>{help}</p> : null}
    </label>
  )
}

export function HrSettingsCard({
  title,
  children,
  className,
}: {
  title: string
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn(sx.card, className)}>
      <h2 className={cn(sx.sectionTitle, 'mb-3')}>{title}</h2>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

export function bpsToPercentInput(bps: number): string {
  return (bps / 100).toFixed(2).replace(/\.?0+$/, (m) => (m.includes('.') ? m.replace(/0+$/, '').replace(/\.$/, '') : m))
}

export function percentInputToBps(raw: string): number | null {
  const n = Number(String(raw).replace(',', '.').replace(/[^\d.-]/g, ''))
  if (!Number.isFinite(n) || n < 0) return null
  return Math.round(n * 100)
}
