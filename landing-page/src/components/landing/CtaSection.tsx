'use client'

import { motion, useReducedMotion } from 'framer-motion'
import { useRef } from 'react'

import { getAppLoginUrl } from '@/lib/app-url'
import { useScrollReveal } from '@/lib/use-scroll-motion'

import { useLocale } from './locale-provider'
import { GlowButton } from './motion-ui'

export function CtaSection() {
  const { t } = useLocale()
  const ref = useRef<HTMLDivElement>(null)
  const reduceMotion = useReducedMotion()
  const { opacity, y, filter } = useScrollReveal(ref)

  return (
    <section className="relative overflow-hidden border-t border-border bg-background px-4 py-14 sm:px-6 sm:py-20 md:py-28">
      {!reduceMotion ? (
        <>
          <motion.div
            className="pointer-events-none absolute inset-0 opacity-50"
            aria-hidden
            animate={{
              background: [
                `radial-gradient(circle at 20% 50%, rgba(252,90,49,0.28) 0%, transparent 50%),
                 radial-gradient(circle at 80% 50%, rgba(252,90,49,0.12) 0%, transparent 45%)`,
                `radial-gradient(circle at 25% 45%, rgba(252,90,49,0.35) 0%, transparent 52%),
                 radial-gradient(circle at 75% 55%, rgba(252,90,49,0.18) 0%, transparent 48%)`,
                `radial-gradient(circle at 20% 50%, rgba(252,90,49,0.28) 0%, transparent 50%),
                 radial-gradient(circle at 80% 50%, rgba(252,90,49,0.12) 0%, transparent 45%)`,
              ],
            }}
            transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.div
            className="pointer-events-none absolute -left-20 top-0 size-64 rounded-full bg-brand/20 blur-3xl"
            animate={{ x: [0, 48, 0], y: [0, 24, 0] }}
            transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
            aria-hidden
          />
        </>
      ) : (
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          aria-hidden
          style={{
            backgroundImage: `radial-gradient(circle at 20% 50%, rgba(252,90,49,0.25) 0%, transparent 50%),
              radial-gradient(circle at 80% 50%, rgba(252,90,49,0.15) 0%, transparent 45%)`,
          }}
        />
      )}

      <motion.div
        ref={ref}
        className="relative mx-auto max-w-[720px] text-center"
        style={reduceMotion ? undefined : { opacity, y, filter }}
      >
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl md:text-4xl">
          {t.cta.title}
        </h2>
        <p className="mt-3 text-base text-muted-foreground sm:mt-4 sm:text-lg">{t.cta.subtitle}</p>
        <div className="mt-8 flex flex-col items-center gap-2.5 sm:mt-10 sm:flex-row sm:justify-center sm:gap-4">
          <GlowButton href={getAppLoginUrl()}>{t.cta.primary}</GlowButton>
          <a
            href="mailto:contact@afterlead.io"
            className="flex h-11 w-full max-w-xs min-h-11 items-center justify-center rounded-lg border border-border px-6 text-sm font-semibold text-foreground transition-colors duration-300 hover:border-brand/50 hover:bg-[var(--card-hover)] sm:inline-flex sm:w-auto sm:max-w-none sm:min-w-[200px]"
          >
            {t.cta.secondary}
          </a>
        </div>
      </motion.div>
    </section>
  )
}
