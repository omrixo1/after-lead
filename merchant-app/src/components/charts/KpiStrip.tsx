import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { RevealOnMountProvider, RollingNumber, useBatchedReveal, useMotionEnabled } from '@afterlead/ui'

import { Sparkline } from '@/components/charts/Sparkline'
import { CHART_CSS_VARS } from '@/components/charts/chart-tokens'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export type KpiStripItem = {
  key: string
  label: string
  value: ReactNode
  /** Definition shown on dashed-underline label hover. */
  definition?: string
  /**
   * Signed percent delta.
   * `null` / non-finite → "—" (previous period was 0 or unknown).
   * `0` → "0%" neutral, no arrow.
   */
  delta?: number | null
  deltaLabel?: string
  /** `pts` → signed point change (« ↗ +19,5 pts »). Default `%`. */
  deltaUnit?: 'pct' | 'pts'
  /** Absolute comparison tooltip, e.g. "19 vs 1 hier à la même heure". */
  deltaTooltip?: string
  /**
   * Invert colours: increase = red, decrease = green (Retours / Annulées).
   */
  deltaInvert?: boolean
  /** Neutral secondary figure on the value line (e.g. the COD behind a count). */
  meta?: string | null
  sparkline?: Array<number | null>
  compareSparkline?: Array<number | null>
  /** The last sparkline bucket is still in progress (drawn dotted). */
  sparklineOpenEnd?: boolean
  onClick?: () => void
  active?: boolean
}

/** Draw when at least one finite point exists. All zeros → flat baseline. All gaps → hide. */
function sparklineDrawable(values: Array<number | null> | undefined): boolean {
  if (!values?.length) return false
  return values.some((v) => v != null && Number.isFinite(v))
}

function formatDelta(
  delta: number | null | undefined,
  invert: boolean,
  suffix: string,
  unit: 'pct' | 'pts',
  locale: string,
): { text: string; color: string } | null {
  // No comparison → show nothing (not a grey « — » pill).
  if (delta == null || !Number.isFinite(delta)) return null
  const nf = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
  if (delta === 0) {
    return { text: `0${unit === 'pts' ? ` ${suffix}` : suffix}`, color: 'var(--muted-foreground, #8a8a8a)' }
  }
  const up = delta > 0
  const good = invert ? !up : up
  const signed = unit === 'pts' ? `${up ? '+' : '−'}${nf.format(Math.abs(delta))}` : nf.format(Math.abs(delta))
  const tail = unit === 'pts' ? ` ${suffix}` : suffix
  return {
    text: `${up ? '↗' : '↘'} ${signed}${tail}`,
    color: good ? CHART_CSS_VARS.deltaUp : CHART_CSS_VARS.deltaDown,
  }
}

/** Value bar while loading (real text kept invisible for its width), then an in-place crossfade. */
function ValueShimmer({ loading, children }: { loading?: boolean; children: ReactNode }) {
  const motion = useMotionEnabled()
  const [prevLoading, setPrevLoading] = useState(Boolean(loading))
  const [fading, setFading] = useState(false)
  if (prevLoading !== Boolean(loading)) {
    setPrevLoading(Boolean(loading))
    setFading(prevLoading && motion)
  }
  useEffect(() => {
    if (!fading) return
    const id = setTimeout(() => setFading(false), 150)
    return () => clearTimeout(id)
  }, [fading])

  if (!loading && !fading) return <>{children}</>
  return (
    <span className={cn('relative inline-flex items-center', loading && 'min-w-[2.5rem]')}>
      <span className={loading ? 'invisible' : 'content-reveal'}>{children}</span>
      <span className={cn('absolute inset-0 flex items-center', fading && 'skeleton-crossfade-out')} aria-hidden>
        <span className="skeleton-bar block h-3 w-full" />
      </span>
    </span>
  )
}

/**
 * List-page KPI strip (orders Polaris mockup):
 * period cell + KPI cells; label (dashed) / value+delta one line / sparkline 72×24 right.
 */
function KpiStripView({
  items,
  leading,
  loading: loadingProp,
  className,
  'aria-label': ariaLabel,
}: {
  items: KpiStripItem[]
  leading?: ReactNode
  loading?: boolean
  className?: string
  'aria-label'?: string
}) {
  const loading = useBatchedReveal(Boolean(loadingProp))
  const { locale, t } = useI18n()
  const numberLocale = locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en-GB' : 'fr-TN'
  // Each finished load is a new dataset for the sparklines (they replay their reveal); cached
  // strips that never load show their final state.
  const [prevLoading, setPrevLoading] = useState(Boolean(loading))
  const [loadEpoch, setLoadEpoch] = useState(0)
  if (prevLoading !== Boolean(loading)) {
    setPrevLoading(Boolean(loading))
    if (!loading) setLoadEpoch((n) => n + 1)
  }
  const stripRef = useRef<HTMLDivElement>(null)
  const [stripWide, setStripWide] = useState(false)
  useLayoutEffect(() => {
    const el = stripRef.current
    if (!el) return
    const sync = () => setStripWide(el.getBoundingClientRect().width >= 1280)
    sync()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <RevealOnMountProvider value={loadEpoch > 0}>
      <div
        ref={stripRef}
        role="group"
        aria-label={ariaLabel}
        className={cn(
          // Soft fade at the trailing edge on narrow screens; snap for phone swipe.
          'relative flex items-stretch overflow-x-auto scroll-smooth rounded-xl bg-card p-2 shadow-card snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden max-md:[mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)] max-md:rtl:[mask-image:linear-gradient(to_left,black_calc(100%-1.5rem),transparent)]',
          className,
        )}
      >
        {leading ? <div className="me-2 flex shrink-0 items-stretch">{leading}</div> : null}
        {items.map((item, i) => {
          const Comp = item.onClick ? 'button' : 'div'
          // `undefined` → hide delta (live backlog KPIs); `null` → show "—".
          const delta =
            item.delta === undefined
              ? null
              : formatDelta(
                  item.delta,
                  Boolean(item.deltaInvert),
                  item.deltaUnit === 'pts' ? (item.deltaLabel ?? t('orders.kpi.pts')) : (item.deltaLabel ?? '%'),
                  item.deltaUnit ?? 'pct',
                  numberLocale,
                )
          const labelInner = (
            <span
              className={cn(
                'text-kpi-label max-w-full truncate text-foreground',
                item.definition && 'cursor-help border-b border-dashed border-surface-border',
              )}
            >
              {item.label}
            </span>
          )
          const labelEl = item.definition ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex max-w-full">{labelInner}</span>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-64">
                {item.definition}
              </TooltipContent>
            </Tooltip>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex max-w-full">{labelInner}</span>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-64">
                {item.label}
              </TooltipContent>
            </Tooltip>
          )
          return (
            <Comp
              key={item.key}
              data-kpi={item.key}
              data-kpi-value={loading || typeof item.value === 'object' ? undefined : item.value}
              type={item.onClick ? 'button' : undefined}
              onClick={item.onClick}
              aria-pressed={item.onClick ? item.active : undefined}
              className={cn(
                'flex min-w-[9.5rem] max-md:min-w-[10.5rem] flex-1 snap-start flex-row items-end gap-3 rounded-lg px-3 py-2 text-start transition-colors sm:min-w-36 sm:px-4',
                i > 0 && 'border-s border-surface-border-subtle',
                'hover:bg-surface-hover',
                item.active && 'bg-surface-hover',
              )}
            >
              <div className="min-w-0 flex-1">
                {labelEl}
                <div className="mt-1 flex min-w-0 items-baseline gap-1.5 overflow-hidden">
                  <span className="text-kpi-value nums shrink-0 text-foreground">
                    <ValueShimmer loading={loading}>
                      {typeof item.value === 'string' || typeof item.value === 'number' ? (
                        <RollingNumber value={item.value} />
                      ) : (
                        item.value
                      )}
                    </ValueShimmer>
                  </span>
                  {delta ? (
                    item.deltaTooltip ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span
                            className="text-delta nums cursor-default"
                            style={{ color: delta.color }}
                          >
                            <ValueShimmer loading={loading}>{delta.text}</ValueShimmer>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent side="bottom">{item.deltaTooltip}</TooltipContent>
                      </Tooltip>
                    ) : (
                      <span className="text-delta nums" style={{ color: delta.color }}>
                        <ValueShimmer loading={loading}>{delta.text}</ValueShimmer>
                      </span>
                    )
                  ) : null}
                  {item.meta ? (
                    <span className="text-delta nums truncate text-content-secondary">
                      <ValueShimmer loading={loading}>{item.meta}</ValueShimmer>
                    </span>
                  ) : null}
                </div>
              </div>
              {/* Sparkline sits in its own 72×28 slot and never overlaps the value / delta.
                  Hidden when the strip is narrower than 1280px. */}
              {stripWide && (sparklineDrawable(item.sparkline) || (loading && item.sparkline != null)) ? (
                <div
                  data-kpi-spark=""
                  className="flex h-7 w-[72px] max-h-7 max-w-[72px] shrink-0 items-end justify-end overflow-visible"
                >
                  <ValueShimmer loading={loading}>
                    {sparklineDrawable(item.sparkline) ? (
                      <Sparkline
                        values={item.sparkline!}
                        compare={item.compareSparkline}
                        openEnd={item.sparklineOpenEnd}
                        revealKey={loadEpoch}
                        width={72}
                        height={28}
                        className="block"
                      />
                    ) : (
                      <span className="block h-7 w-[72px]" aria-hidden />
                    )}
                  </ValueShimmer>
                </div>
              ) : null}
            </Comp>
          )
        })}
      </div>
    </RevealOnMountProvider>
  )
}

/** Memoised: a parent re-render with the same data does not re-render Recharts. */
export const KpiStrip = memo(KpiStripView)
