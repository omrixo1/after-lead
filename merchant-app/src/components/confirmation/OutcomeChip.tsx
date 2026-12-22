/* i18n: labels passed in by callers */
import { Spinner } from '@afterlead/ui'
import { type LucideIcon } from 'lucide-react'

import { outcomeStyle, type OutcomeEffectRule } from '@/lib/call-outcome-groups'
import { cn } from '@/lib/utils'

/** Compact pastel chip — same bg · border · text as the v7 picker tile. */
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
        'inline-flex max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-body-xs font-medium',
        style.bgClass,
        style.borderClass,
        style.textClass,
        className,
      )}
      title={label}
    >
      <Icon className="size-3 shrink-0" strokeWidth={1.9} aria-hidden />
      {iconOnly ? <span className="sr-only">{label}</span> : <span className="truncate">{label}</span>}
    </span>
  )
}

/** 8 px history / timeline dot in the outcome text hue. */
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
    return <Spinner className={cn('size-[17px]', style.textClass, className)} />
  }
  return <Icon className={cn('size-[17px] shrink-0', style.textClass, className)} strokeWidth={1.9} aria-hidden />
}
