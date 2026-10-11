'use client'

import { useLocale } from './locale-provider'
import { SectionTitle } from './motion-ui'
import { Reveal } from './reveal'

const showcaseVisuals = ['queue', 'analytics', 'fulfillment'] as const
const showcaseReverse = [false, true, false]

export function Showcase() {
  const { t } = useLocale()

  return (
    <section id="integrations" className="bg-background px-4 py-12 sm:px-6 sm:py-16 md:py-24">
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
  return (
    <div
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

      <Reveal variant={reverse ? 'slide-left' : 'slide-right'}>
        <ShowcaseVisual type={visual} />
      </Reveal>
    </div>
  )
}

function ShowcaseVisual({ type }: { type: (typeof showcaseVisuals)[number] }) {
  if (type === 'queue') return <ShowcaseQueueVisual />
  if (type === 'analytics') return <ShowcaseAnalyticsVisual />
  return <ShowcaseFulfillmentVisual />
}

function ShowcaseQueueVisual() {
  const rows = [
    { id: '#4821', name: 'Amira B.', status: 'À appeler', tone: 'bg-amber-500/20 text-amber-200' },
    { id: '#4820', name: 'Karim M.', status: 'Confirmée', tone: 'bg-emerald-500/20 text-emerald-200' },
    { id: '#4819', name: 'Sonia L.', status: 'En préparation', tone: 'bg-sky-500/20 text-sky-200' },
  ]
  return (
    <div
      className="overflow-hidden rounded-2xl border border-border bg-surface-elevated shadow-[var(--showcase-shadow)] ring-1 ring-[var(--showcase-inset)]"
      style={{ boxShadow: 'var(--showcase-shadow)' }}
    >
      <div className="border-b border-border px-4 py-3 sm:px-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          File de confirmation
        </p>
      </div>
      <ul className="divide-y divide-border">
        {rows.map((row) => (
          <li key={row.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <div>
              <p className="text-sm font-medium text-foreground">{row.name}</p>
              <p className="text-xs text-muted-foreground">{row.id}</p>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${row.tone}`}>
              {row.status}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ShowcaseAnalyticsVisual() {
  const bars = [42, 68, 55, 82, 61, 74, 48, 70]
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface-elevated p-4 shadow-[var(--showcase-shadow)] ring-1 ring-[var(--showcase-inset)] sm:p-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        ROAS & dépenses
      </p>
      <div className="mt-4 flex h-36 items-end gap-2 sm:h-44">
        {bars.map((h, i) => (
          <div
            key={i}
            className="flex-1 rounded-t-md bg-brand/50"
            style={{ height: `${h}%` }}
          />
        ))}
      </div>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-[var(--showcase-progress)]">
        <div className="h-full w-[68%] rounded-full bg-brand" />
      </div>
    </div>
  )
}

function ShowcaseFulfillmentVisual() {
  const steps = ['Confirmée', 'Préparation', 'Expédiée', 'Livrée']
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface-elevated p-4 shadow-[var(--showcase-shadow)] ring-1 ring-[var(--showcase-inset)] sm:p-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Suivi livraison
      </p>
      <ol className="mt-5 space-y-3">
        {steps.map((label, i) => (
          <li key={label} className="flex items-center gap-3">
            <span
              className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                i < 3 ? 'bg-brand text-white' : 'bg-foreground/10 text-muted-foreground'
              }`}
            >
              {i + 1}
            </span>
            <span className={i < 3 ? 'text-foreground' : 'text-muted-foreground'}>{label}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}
