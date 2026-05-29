'use client'

import { motion, useInView, useReducedMotion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'

import { cardReveal, revealTransitionFast, staggerContainer, viewportOnce } from '@/lib/motion'

import { useLocale } from './locale-provider'
import { ScrollReveal } from './motion-ui'

function useCountUp(
  target: number,
  duration: number,
  active: boolean,
  locale: string,
  decimals = 0,
) {
  const [value, setValue] = useState(0)

  useEffect(() => {
    if (!active) return
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min((now - start) / duration, 1)
      const eased = 1 - (1 - t) ** 4
      setValue(target * eased)
      if (t < 1) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }, [active, target, duration])

  if (decimals > 0) return value.toFixed(decimals)
  return Math.round(value).toLocaleString(locale)
}

export function StatsBar() {
  const { t, locale } = useLocale()
  const ref = useRef(null)
  const inView = useInView(ref, viewportOnce)

  const stats = [
    { label: t.stats.orders, value: 240, suffix: 'K+' },
    { label: t.stats.merchants, value: 180, suffix: '+' },
    { label: t.stats.satisfaction, value: 98, suffix: '%' },
    { label: t.stats.countries, value: 12, suffix: '' },
  ]

  const numberLocale = locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en-US' : 'fr-FR'

  return (
    <ScrollReveal>
      <section id="apropos" className="border-y border-border bg-surface px-4 py-10 sm:px-6 sm:py-14">
        <motion.div
          ref={ref}
          className="mx-auto grid max-w-[1200px] grid-cols-2 gap-6 sm:gap-8 lg:grid-cols-4"
          variants={staggerContainer}
          initial="hidden"
          animate={inView ? 'show' : 'hidden'}
        >
          {stats.map((s, i) => (
            <StatItem key={s.label} {...s} active={inView} index={i} numberLocale={numberLocale} />
          ))}
        </motion.div>
      </section>
    </ScrollReveal>
  )
}

function StatItem({
  label,
  value,
  suffix,
  decimals = 0,
  active,
  index,
  numberLocale,
}: {
  label: string
  value: number
  suffix: string
  decimals?: number
  active: boolean
  index: number
  numberLocale: string
}) {
  const display = useCountUp(value, 1600, active, numberLocale, decimals)
  const reduceMotion = useReducedMotion()

  return (
    <motion.div variants={cardReveal} className="group relative text-center">
      <div
        className="pointer-events-none absolute inset-x-8 top-1/2 -z-10 h-24 -translate-y-1/2 rounded-full bg-brand/0 blur-2xl transition-colors duration-500 group-hover:bg-brand/10"
        aria-hidden
      />
      <motion.p
        className="text-2xl font-bold tabular-nums text-brand sm:text-3xl md:text-4xl"
        initial={reduceMotion ? false : { opacity: 0, y: 12 }}
        animate={active ? { opacity: 1, y: 0 } : {}}
        transition={{ ...revealTransitionFast, delay: index * 0.06 }}
      >
        {display}
        {suffix}
      </motion.p>
      <p className="mt-1.5 text-xs leading-snug text-muted-foreground sm:mt-2 sm:text-sm">{label}</p>
    </motion.div>
  )
}
