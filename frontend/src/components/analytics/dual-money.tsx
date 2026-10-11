import { useEffect, useRef, useState } from 'react'

import { formatMoney } from '@/lib/format-money'
import { cn } from '@/lib/utils'

export function formatDualMoneyLabel(
  amount: number | null | undefined,
  fxRate?: number | null,
  prefix = '',
): string {
  if (amount == null || !Number.isFinite(amount)) return '—'
  const usd = formatMoney(amount, 'USD')
  const hasFx = fxRate != null && Number.isFinite(fxRate) && fxRate > 0
  if (!hasFx) return `${prefix}${usd}`
  return `${prefix}${usd} (${formatMoney(amount * fxRate, 'TND')})`
}

function hasFxRate(fxRate?: number | null): fxRate is number {
  return fxRate != null && Number.isFinite(fxRate) && fxRate > 0
}

export function DualMoney({
  value,
  fxRate,
  className,
  secondaryClassName,
  prefix = '',
}: {
  value: number | null | undefined
  fxRate?: number | null
  className?: string
  secondaryClassName?: string
  prefix?: string
}) {
  if (value == null || !Number.isFinite(value)) {
    return <span className={className}>—</span>
  }

  return (
    <span className={className}>
      {prefix}
      {formatMoney(value, 'USD')}
      {hasFxRate(fxRate) ? (
        <span
          className={cn(
            'ml-1 text-[11px] text-[var(--color-text-tertiary)]',
            secondaryClassName,
          )}
        >
          ({formatMoney(value * fxRate, 'TND')})
        </span>
      ) : null}
    </span>
  )
}

function useCountUp(value: number, durationMs = 800, enabled = true) {
  const [display, setDisplay] = useState(enabled ? 0 : value)
  const prev = useRef(value)

  useEffect(() => {
    if (!enabled) {
      setDisplay(value)
      return
    }
    const from = prev.current
    const to = value
    prev.current = value
    if (from === to) {
      setDisplay(to)
      return
    }
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs)
      const eased = 1 - (1 - t) ** 3
      setDisplay(from + (to - from) * eased)
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, durationMs, enabled])

  return display
}

export function AnimatedDualMoney({
  value,
  fxRate,
  className,
  secondaryClassName,
  enabled = true,
}: {
  value: number
  fxRate?: number | null
  className?: string
  secondaryClassName?: string
  enabled?: boolean
}) {
  const n = useCountUp(value, 800, enabled)
  return (
    <DualMoney
      value={n}
      fxRate={fxRate}
      className={className}
      secondaryClassName={secondaryClassName}
    />
  )
}
