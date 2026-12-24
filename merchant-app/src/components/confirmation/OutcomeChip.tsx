/* i18n: labels passed in by callers */
import { Spinner } from '@afterlead/ui'
import { type LucideIcon } from 'lucide-react'

import { outcomeStyle, type OutcomeEffectRule } from '@/lib/call-outcome-groups'
import { cn } from '@/lib/utils'

/** Compact v11 chip — tint bg · solid badge · darkened label. No border. */
export function OutcomeChip({
  outcome,
  label,
  rule,
  className,
  iconOnly,
}: {
  outcome: string
  label: string
  rule?: OutcomeEffectRule
  className?: string
  iconOnly?: boolean
}) {
  const style = outcomeStyle(outcome, rule)
  const Icon = style.icon
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-body-xs font-medium',
        style.bgClass,
        style.textClass,
        className,
      )}
      title={label}
    >
      <span
        className={cn(
          'grid size-4 shrink-0 place-items-center rounded-[4px] text-white',
          style.badgeClass,
        )}
        aria-hidden
      >
        <Icon className="icon-on-solid size-2.5" strokeWidth={2.2} />
      </span>
      {iconOnly ? <span className="sr-only">{label}</span> : <span className="truncate">{label}</span>}
    </span>
  )
}

/** 8 px history / timeline dot in the outcome base hue. */
export function OutcomeDot({
  outcome,
  rule,
  className,
}: {
  outcome: string
  rule?: OutcomeEffectRule
  className?: string
}) {
  const style = outcomeStyle(outcome, rule)
  return <span aria-hidden className={cn('size-2 shrink-0 rounded-full', style.fillClass, className)} />
}

export function OutcomeIcon({
  outcome,
  rule,
  className,
  pending,
}: {
  outcome: string
  rule?: OutcomeEffectRule
  className?: string
  pending?: boolean
}) {
  const style = outcomeStyle(outcome, rule)
  const Icon: LucideIcon = style.icon
  if (pending) {
    return <Spinner className={cn('icon-on-solid size-4 text-white', className)} />
  }
  return (
    <span
      className={cn(
        'grid size-[30px] shrink-0 place-items-center rounded-[9px] text-white',
        style.badgeClass,
        className,
      )}
      aria-hidden
    >
      <Icon className="icon-on-solid size-4" strokeWidth={2.2} />
    </span>
  )
}
