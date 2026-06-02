'use client'

import { useEffect, useState } from 'react'

import { useLandingMotionEnabled } from '@/lib/landing-motion'

import { useLocale } from './locale-provider'
import { useRevealInView } from './reveal'

function useCountUp(
  target: number,
  duration: number,
  active: boolean,
  locale: string,
  animate: boolean,
  decimals = 0,
) {
  const [value, setValue] = useState(animate ? 0 : target)

  useEffect(() => {
    if (!active) return
    if (!animate) {
      setValue(target)
      return
    }
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min((now - start) / duration, 1)
      const eased = 1 - (1 - t) ** 4
      setValue(target * eased)
      if (t < 1) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }, [active, target, duration, animate])

  if (decimals > 0) return value.toFixed(decimals)
  return Math.round(value).toLocaleString(locale)
}

export function StatsBar() {
  const { t, locale } = useLocale()
  const motionEnabled = useLandingMotionEnabled()
  const [gridRef, inView] = useRevealInView<HTMLDivElement>()
  const statsActive = motionEnabled ? inView : true

  const stats = [
    { label: t.stats.orders, value: 240, suffix: 'K+' },
    { label: t.stats.merchants, value: 180, suffix: '+' },
    { label: t.stats.satisfaction, value: 98, suffix: '%' },
    { label: t.stats.countries, value: 12, suffix: '' },
  ]

  const numberLocale = locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en-US' : 'fr-FR'

  return (
    <section id="a-propos" className="border-y border-border bg-surface px-4 py-10 sm:px-6 sm:py-14">
      <div
        ref={gridRef}
        className="landing-stagger landing-reveal mx-auto grid max-w-[1200px] grid-cols-2 gap-6 sm:gap-8 lg:grid-cols-4"
      >
          {stats.map((s, i) => (
            <StatItem
              key={s.label}
              {...s}
              active={statsActive}
              animate={motionEnabled}
              index={i}
              numberLocale={numberLocale}
            />
          ))}
      </div>
    </section>
  )
}

function StatItem({
  label,
  value,
  suffix,
  decimals = 0,
  active,
  animate,
  index,
  numberLocale,
}: {
  label: string
  value: number
  suffix: string
  decimals?: number
  active: boolean
  animate: boolean
  index: number
  numberLocale: string
}) {
  const display = useCountUp(value, 1600, active, numberLocale, animate, decimals)

  return (
    <div className="group relative text-center">
      <div
        className="pointer-events-none absolute inset-x-8 top-1/2 -z-10 h-24 -translate-y-1/2 rounded-full bg-brand/0 blur-2xl transition-colors duration-500 group-hover:bg-brand/10"
        aria-hidden
      />
      <p
        className="text-2xl font-bold tabular-nums text-brand sm:text-3xl md:text-4xl"
        style={{ transitionDelay: active ? `${index * 60}ms` : undefined }}
      >
        {display}
        {suffix}
      </p>
      <p className="mt-1.5 text-xs leading-snug text-muted-foreground sm:mt-2 sm:text-sm">{label}</p>
    </div>
  )
}
