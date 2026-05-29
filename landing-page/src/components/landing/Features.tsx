'use client'

import { motion } from 'framer-motion'
import type { ReactNode } from 'react'

import { cardReveal } from '@/lib/motion'
import { NAV_HREFS } from '@/lib/landing'

import { useLocale } from './locale-provider'
import { SectionTitle, Stagger } from './motion-ui'

function FeatureIcon({ children }: { children: ReactNode }) {
  return (
    <span className="flex size-9 items-center justify-center rounded-full border border-brand/25 bg-brand/10 text-brand">
      {children}
    </span>
  )
}

const featureIcons: ReactNode[] = [
  <FeatureIcon key="1">
    <svg viewBox="0 0 20 20" fill="none" className="size-4" stroke="currentColor" strokeWidth={1.5}>
      <path d="M4 10h12M10 4v12" strokeLinecap="round" />
      <circle cx="10" cy="10" r="7" />
    </svg>
  </FeatureIcon>,
  <FeatureIcon key="2">
    <svg viewBox="0 0 20 20" fill="none" className="size-4" stroke="currentColor" strokeWidth={1.5}>
      <path d="M3 7l7-4 7 4v8l-7 4-7-4V7z" strokeLinejoin="round" />
      <path d="M10 11V19M3 7l7 4 7-4" strokeLinejoin="round" />
    </svg>
  </FeatureIcon>,
  <FeatureIcon key="3">
    <svg viewBox="0 0 20 20" fill="none" className="size-4" stroke="currentColor" strokeWidth={1.5}>
      <path d="M2 12h12l2-4H6l-2 4z" strokeLinejoin="round" />
      <circle cx="6" cy="14.5" r="1.5" />
      <circle cx="13" cy="14.5" r="1.5" />
    </svg>
  </FeatureIcon>,
  <FeatureIcon key="4">
    <svg viewBox="0 0 20 20" fill="none" className="size-4" stroke="currentColor" strokeWidth={1.5}>
      <path d="M4 15V9M8 15V5M12 15v-4M16 15V7" strokeLinecap="round" />
    </svg>
  </FeatureIcon>,
  <FeatureIcon key="5">
    <svg viewBox="0 0 20 20" fill="none" className="size-4" stroke="currentColor" strokeWidth={1.5}>
      <circle cx="5" cy="10" r="2.5" />
      <circle cx="15" cy="5" r="2.5" />
      <circle cx="15" cy="15" r="2.5" />
      <path d="M7.4 9.1l5.2-2.6M7.4 10.9l5.2 2.6" strokeLinecap="round" />
    </svg>
  </FeatureIcon>,
  <FeatureIcon key="6">
    <svg viewBox="0 0 20 20" fill="none" className="size-4" stroke="currentColor" strokeWidth={1.5}>
      <path d="M4 6h12M4 10h8M4 14h10" strokeLinecap="round" />
    </svg>
  </FeatureIcon>,
]

const featureHrefs = [
  '#showcase',
  '#showcase',
  '#showcase',
  '#showcase',
  NAV_HREFS.integrations,
  NAV_HREFS.features,
]

export function Features() {
  const { t } = useLocale()

  return (
    <section id="fonctionnalites" className="bg-background px-4 py-12 sm:px-6 sm:py-16 md:py-24">
      <div className="mx-auto max-w-[1200px]">
        <SectionTitle subtitle={t.features.subtitle}>{t.features.title}</SectionTitle>

        <Stagger className="mt-10 grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:mt-14 sm:rounded-2xl sm:grid-cols-2 lg:grid-cols-3">
          {t.features.items.map((f, i) => (
            <motion.a
              key={f.title}
              href={featureHrefs[i]}
              variants={cardReveal}
              className="group relative flex min-h-[168px] flex-col bg-background p-5 transition-colors duration-300 hover:bg-[var(--card-hover)] sm:min-h-[200px] sm:p-7 md:p-8"
            >
              <div className="flex items-start justify-between gap-4">
                {featureIcons[i]}
                <span className="font-mono text-[11px] font-medium tracking-[0.2em] text-muted-foreground/50">
                  {String(i + 1).padStart(2, '0')}
                </span>
              </div>

              <h3 className="mt-6 text-[15px] font-medium tracking-tight text-foreground sm:text-base">
                {f.title}
              </h3>
              <p className="mt-2 max-w-none text-sm leading-relaxed text-muted-foreground sm:max-w-[28ch]">
                {f.description}
              </p>
            </motion.a>
          ))}
        </Stagger>
      </div>
    </section>
  )
}
