'use client'

import { motion } from 'framer-motion'
import { useRef, type CSSProperties } from 'react'

import { useScrollParallax } from '@/lib/use-scroll-motion'

import { useLocale } from './locale-provider'
import { SectionTitle } from './motion-ui'
import { Reveal } from './reveal'

const showcaseVisuals = ['queue', 'analytics', 'fulfillment'] as const
const showcaseReverse = [false, true, false]

export function Showcase() {
  const { t } = useLocale()

  return (
    <section id="showcase" className="bg-background px-4 py-12 sm:px-6 sm:py-16 md:py-24">
      <div className="mx-auto max-w-[1200px]">
        <SectionTitle subtitle={t.showcase.subtitle}>{t.showcase.title}</SectionTitle>
        <div className="mt-10 flex flex-col gap-14 sm:mt-16 sm:gap-20 md:gap-28">
          {t.showcase.items.map((item, i) => (
            <ShowcaseRow
              key={item.title}
              index={i}
              title={item.title}
              description={item.description}
              visual={showcaseVisuals[i]}
              reverse={showcaseReverse[i]}
            />
          ))}
        </div>
      </div>
    </section>
  )
}

function ShowcaseRow({
  title,
  description,
  visual,
  reverse,
  index,
}: {
  title: string
  description: string
  visual: (typeof showcaseVisuals)[number]
  reverse: boolean
  index: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const visualY = useScrollParallax(ref, reverse ? [20, -20] : [24, -24])

  return (
    <div
      ref={ref}
      className={`grid items-center gap-8 sm:gap-10 lg:grid-cols-2 lg:gap-16 ${
        reverse ? 'lg:[&>div:first-child]:order-2' : ''
      }`}
    >
      <Reveal variant="fade-up-sm">
        <span className="text-xs font-semibold uppercase tracking-[0.2em] text-brand font-display">
          {String(index + 1).padStart(2, '0')}
        </span>
        <h3 className="mt-2 text-xl font-bold text-foreground sm:text-2xl md:text-3xl">{title}</h3>
        <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground sm:mt-4 sm:text-base md:text-lg">
          {description}
        </p>
      </Reveal>

      <motion.div style={{ y: visualY }}>
        <Reveal variant={reverse ? 'slide-left' : 'slide-right'}>
          <div className="will-change-transform">
            <ShowcaseVisual type={visual} />
          </div>
        </Reveal>
      </motion.div>
    </div>
  )
}

const showcaseCardClass =
  'showcase-card rounded-xl border border-border bg-surface-elevated p-4 sm:rounded-2xl sm:p-5'

function ShowcaseVisual({ type }: { type: (typeof showcaseVisuals)[number] }) {
  const { t } = useLocale()
  const s = t.showcase

  if (type === 'queue') {
    const rows = [
      { id: '#4821', status: s.queue.statuses.toCall, color: 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/25' },
      { id: '#4820', status: s.queue.statuses.confirmed, color: 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/25' },
      { id: '#4819', status: s.queue.statuses.callback, color: 'bg-brand/15 text-orange-300 ring-1 ring-brand/25' },
    ]
    return (
      <div className={showcaseCardClass}>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground font-display">
          {s.queue.heading}
        </p>
        <ul className="mt-4 space-y-2">
          {rows.map((row, i) => (
            <Reveal key={row.id} as="li" delay={150 + i * 70} variant="fade-up-sm" className="list-none">
              <div className="flex items-center justify-between rounded-lg border border-border bg-[var(--showcase-inset)] px-3 py-2.5">
                <span className="font-mono text-sm font-medium text-foreground">{row.id}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${row.color}`}>
                  {row.status}
                </span>
              </div>
            </Reveal>
          ))}
        </ul>
      </div>
    )
  }

  if (type === 'analytics') {
    const metrics = [
      { l: s.analytics.roas, v: '3,42×' },
      { l: s.analytics.fcr, v: '68%' },
      { l: s.analytics.margin, v: '24%' },
      { l: s.analytics.aov, v: '89 TND' },
    ]
    return (
      <div className={showcaseCardClass}>
        <div className="grid grid-cols-2 gap-3">
          {metrics.map((k, i) => (
            <Reveal key={k.l} delay={120 + i * 60} variant="fade-up-sm">
              <div className="rounded-lg border border-border bg-[var(--showcase-inset)] p-3">
                <p className="text-xs text-muted-foreground">{k.l}</p>
                <p className="text-lg font-bold text-brand">{k.v}</p>
              </div>
            </Reveal>
          ))}
        </div>
        <Reveal
          delay={400}
          className="landing-reveal-bar mt-3 block h-20 overflow-hidden rounded-lg bg-gradient-to-r from-brand/25 via-brand/10 to-transparent"
          aria-hidden
        />
      </div>
    )
  }

  const fulfillmentRows = [
    { mode: s.fulfillment.internal, pct: '52%', cost: s.fulfillment.costInternal },
    { mode: s.fulfillment.external, pct: '31%', cost: s.fulfillment.costExternal },
    { mode: s.fulfillment.center, pct: '17%', cost: s.fulfillment.costCenter },
  ]

  return (
    <div className={showcaseCardClass}>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground font-display">
        {s.fulfillment.heading}
      </p>
      <div className="mt-4 space-y-3">
        {fulfillmentRows.map((row, i) => (
          <Reveal key={row.mode} delay={200 + i * 100} variant="fade-up-sm">
            <div className="rounded-lg border border-border bg-[var(--showcase-inset)] p-3">
              <div className="flex justify-between text-sm font-semibold text-foreground">
                <span>{row.mode}</span>
                <span className="text-brand">{row.pct}</span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{row.cost}</p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--showcase-progress)]">
                <div
                  className="landing-reveal-progress h-full rounded-full bg-brand"
                  style={{ '--progress-width': row.pct } as CSSProperties}
                />
              </div>
            </div>
          </Reveal>
        ))}
      </div>
    </div>
  )
}
