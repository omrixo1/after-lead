'use client'

import { motion, useReducedMotion } from 'framer-motion'
import { useRef } from 'react'

import { useScrollReveal } from '@/lib/use-scroll-motion'

import { useLocale } from './locale-provider'

export function Testimonial() {
  const { t } = useLocale()
  const ref = useRef<HTMLDivElement>(null)
  const reduceMotion = useReducedMotion()
  const { opacity, y, filter, progress } = useScrollReveal(ref)

  return (
    <section className="relative overflow-hidden bg-background px-4 py-12 sm:px-6 sm:py-20 md:py-28">
      {!reduceMotion ? (
        <motion.div
          className="pointer-events-none absolute left-1/2 top-1/2 size-[600px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand/10 blur-[100px]"
          aria-hidden
          animate={{ scale: [1, 1.12, 1], opacity: [0.35, 0.6, 0.35] }}
          transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
        />
      ) : null}

      <motion.div
        ref={ref}
        className="relative mx-auto max-w-[800px] px-1 text-center sm:px-0"
        style={reduceMotion ? undefined : { opacity, y, filter }}
      >
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[#fc5a31] font-display">
          {t.testimonial.eyebrow}
        </p>
        <h2 className="mt-3 text-xl font-bold leading-snug text-foreground sm:mt-4 sm:text-2xl md:text-3xl lg:text-4xl">
          {t.testimonial.title}
        </h2>
        <p className="mt-4 text-base leading-relaxed text-muted-foreground sm:mt-6 sm:text-lg md:text-xl">
          {t.testimonial.body}
        </p>
        <motion.div
          style={reduceMotion ? undefined : { scaleX: progress, opacity: progress }}
          className="mx-auto mt-8 h-px w-24 origin-center bg-gradient-to-r from-transparent via-brand/50 to-transparent"
          aria-hidden
        />
      </motion.div>
    </section>
  )
}
