'use client'

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useState } from 'react'

import { Footer } from '@/components/landing/Footer'
import { Navbar } from '@/components/landing/Navbar'
import { GlowButton } from '@/components/landing/motion-ui'
import { Reveal, Stagger } from '@/components/landing/reveal'
import { useLocale } from '@/components/landing/locale-provider'
import { getAppLoginUrl } from '@/lib/landing'
import { LANDING_BTN_RADIUS } from '@/lib/landing-radius'
import type { Dictionary } from '@/lib/i18n/types'

import './pricing-page.css'

type BillingCycle = 'annual' | 'monthly'

type Plan = Dictionary['pricing']['plans'][number]

const TRUST_ICONS = [
  <svg key="card" viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
    <rect x="2" y="4" width="12" height="9" rx="1.5" />
    <path d="M2 7h12" strokeLinecap="round" />
    <path d="M5 10h2" strokeLinecap="round" />
  </svg>,
  <svg key="trial" viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
    <circle cx="8" cy="8" r="5.5" />
    <path d="M8 5v3.5l2 1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>,
  <svg key="cancel" viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
    <path d="M4 8h8" strokeLinecap="round" />
    <circle cx="8" cy="8" r="5.5" />
  </svg>,
]

function FeatureRow({
  label,
  included,
  featured,
}: {
  label: string
  included: boolean
  featured?: boolean
}) {
  return (
    <li
      className={`pricing-card__feature ${included ? 'pricing-card__feature--included' : ''}`}
    >
      <span
        className={`pricing-card__feature-icon ${
          included ? 'pricing-card__feature-icon--yes' : 'pricing-card__feature-icon--no'
        }`}
        aria-hidden
      >
        {included ? (
          <svg viewBox="0 0 12 12" className="size-2.5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M2 6l2.5 2.5L10 3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : (
          <svg viewBox="0 0 12 12" className="size-2.5" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M3 3l6 6M9 3l-6 6" strokeLinecap="round" />
          </svg>
        )}
      </span>
      <span
        className={`text-[13px] leading-snug ${
          included
            ? featured
              ? 'text-white/90'
              : 'text-foreground/88'
            : featured
              ? 'text-white/28 line-through decoration-white/15'
              : 'text-muted-foreground/55 line-through decoration-foreground/10'
        }`}
      >
        {label}
      </span>
    </li>
  )
}

function PlanBadge({ plan, featured }: { plan: Plan; featured?: boolean }) {
  if (!plan.badge) return null

  const styles =
    plan.badgeVariant === 'save'
      ? 'bg-brand/15 text-brand ring-1 ring-brand/25'
      : plan.badgeVariant === 'popular'
        ? featured
          ? 'bg-white/10 text-white/90 ring-1 ring-white/15'
          : 'bg-emerald-500/10 text-emerald-400 ring-1 ring-emerald-500/20'
        : featured
          ? 'bg-white/10 text-white/75 ring-1 ring-white/10'
          : 'bg-foreground/5 text-muted-foreground ring-1 ring-border'

  const dot =
    plan.badgeVariant === 'save'
      ? 'bg-brand'
      : plan.badgeVariant === 'popular'
        ? 'bg-emerald-400'
        : 'bg-muted-foreground'

  return (
    <span className={`pricing-card__badge ${styles}`}>
      <span className={`pricing-card__badge-dot ${dot}`} aria-hidden />
      {plan.badge}
    </span>
  )
}

function BillingToggle({
  billing,
  onChange,
  labels,
}: {
  billing: BillingCycle
  onChange: (cycle: BillingCycle) => void
  labels: Dictionary['pricing']['billing']
}) {
  const reduceMotion = useReducedMotion()
  const cycles = ['annual', 'monthly'] as const

  return (
    <div className="pricing-billing" role="group" aria-label={labels.annual}>
      {cycles.map((cycle) => {
        const active = billing === cycle
        return (
          <button
            key={cycle}
            type="button"
            onClick={() => onChange(cycle)}
            className={`pricing-billing__btn ${active ? 'pricing-billing__btn--active' : ''}`}
          >
            {active &&
              (reduceMotion ? (
                <span className="pricing-billing__pill" aria-hidden />
              ) : (
                <motion.span
                  layoutId="pricing-billing-pill"
                  className="pricing-billing__pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  aria-hidden
                />
              ))}
            <span className="relative z-[1]">{labels[cycle]}</span>
          </button>
        )
      })}
    </div>
  )
}

function PricingCard({
  plan,
  billing,
  perMonth,
  billedYearly,
  recommended,
  index,
}: {
  plan: Plan
  billing: BillingCycle
  perMonth: string
  billedYearly: string
  recommended: string
  index: number
}) {
  const reduceMotion = useReducedMotion()
  const isAnnual = billing === 'annual'
  const price = isAnnual ? plan.annualPrice : plan.monthlyPrice
  const yearlyTotal = plan.annualPrice * 12
  const showCompare = isAnnual && plan.compareAtPrice != null
  const featured = plan.highlighted

  return (
    <motion.article
      className={`pricing-card ${featured ? 'pricing-card--featured' : ''}`}
      initial={reduceMotion ? false : { opacity: 0, y: 28 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, delay: 0.08 + index * 0.1, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="pricing-card__ring" aria-hidden />
      <div className="pricing-card__glow" aria-hidden />

      <div className="pricing-card__shell">
        <div className="relative flex flex-1 flex-col p-6 sm:p-7">
          <header className="flex items-start justify-between gap-3">
            <div>
              <p
                className={`font-mono text-[11px] font-medium uppercase tracking-[0.18em] ${
                  featured ? 'text-brand' : 'text-brand/90'
                }`}
              >
                {plan.name}
              </p>
              {featured && (
                <p className="mt-1 text-[11px] font-medium uppercase tracking-wider text-white/45">
                  {recommended}
                </p>
              )}
            </div>
            <PlanBadge plan={plan} featured={featured} />
          </header>

          <div className="mt-6 min-h-[4.5rem]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${plan.id}-${billing}`}
                initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}
                transition={{ duration: 0.22 }}
              >
                <div className="flex flex-wrap items-end gap-x-2 gap-y-1">
                  {showCompare && (
                    <span
                      className={`mb-1 text-lg font-medium line-through ${
                        featured ? 'text-white/30' : 'text-muted-foreground/45'
                      }`}
                    >
                      ${plan.compareAtPrice}
                    </span>
                  )}
                  <span
                    className={`pricing-card__price text-[2.75rem] font-bold leading-none ${
                      featured ? 'text-brand' : 'text-foreground'
                    }`}
                  >
                    ${price}
                  </span>
                  <span
                    className={`mb-1 text-sm ${featured ? 'text-white/45' : 'text-muted-foreground'}`}
                  >
                    {perMonth}
                  </span>
                </div>
                {isAnnual ? (
                  <p className={`mt-2 text-xs ${featured ? 'text-brand/75' : 'text-muted-foreground'}`}>
                    ${yearlyTotal} {billedYearly}
                  </p>
                ) : (
                  <p className={`mt-2 text-xs ${featured ? 'text-white/35' : 'text-muted-foreground/70'}`}>
                    &nbsp;
                  </p>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          <p
            className={`mt-2 text-[13px] leading-relaxed ${
              featured ? 'text-white/55' : 'text-muted-foreground'
            }`}
          >
            {plan.description}
          </p>

          <div className="pricing-card__divider" aria-hidden />

          <ul className="pricing-card__features flex-1">
            {plan.features.map((feature) => (
              <FeatureRow
                key={feature.label}
                label={feature.label}
                included={feature.included}
                featured={featured}
              />
            ))}
          </ul>

          <div className="mt-8">
            {featured ? (
              <GlowButton href={getAppLoginUrl()} className="!h-12 !w-full !max-w-none !text-sm">
                {plan.cta}
              </GlowButton>
            ) : (
              <a
                href={getAppLoginUrl()}
                className={`flex h-12 w-full items-center justify-center text-sm font-semibold transition-all duration-200 ${LANDING_BTN_RADIUS} border border-border bg-surface-elevated/80 text-foreground backdrop-blur-sm hover:border-brand/35 hover:bg-[var(--card-hover)] active:scale-[0.99]`}
              >
                {plan.cta}
              </a>
            )}
          </div>
        </div>
      </div>
    </motion.article>
  )
}

function PricingBackground() {
  const reduceMotion = useReducedMotion()

  return (
    <div className="pricing-page__ambient" aria-hidden>
      <div className="pricing-page__grid" />
      {reduceMotion ? (
        <div className="pricing-page__orb pricing-page__orb--brand" />
      ) : (
        <motion.div
          className="pricing-page__orb pricing-page__orb--brand"
          animate={{ scale: [1, 1.06, 1], opacity: [0.85, 1, 0.85] }}
          transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}
      <div className="pricing-page__orb pricing-page__orb--secondary" />
      <div className="pricing-page__fade" />
    </div>
  )
}

export function PricingPageContent() {
  const { t } = useLocale()
  const [billing, setBilling] = useState<BillingCycle>('annual')
  const { pricing } = t

  return (
    <>
      <Navbar />
      <main className="pricing-page min-h-screen pt-24 pb-20 sm:pt-28 sm:pb-28">
        <PricingBackground />

        <div className="relative mx-auto max-w-[1180px] px-4 sm:px-6">
          <Reveal className="mx-auto max-w-2xl text-center">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-brand">
              {pricing.eyebrow}
            </p>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-foreground sm:text-4xl md:text-[2.75rem] md:leading-[1.08]">
              {pricing.pageTitle}
            </h1>
            <p className="mx-auto mt-4 max-w-lg text-base leading-relaxed text-muted-foreground sm:text-lg">
              {pricing.pageSubtitle}
            </p>
          </Reveal>

          <Reveal className="mt-10 flex flex-col items-center gap-3" delay={80}>
            <BillingToggle billing={billing} onChange={setBilling} labels={pricing.billing} />
            <p className="text-xs font-medium text-muted-foreground/80">{pricing.billingHint}</p>
          </Reveal>

          <Stagger className="mt-14 grid gap-6 lg:mt-16 lg:grid-cols-3 lg:gap-5 lg:items-stretch">
            {pricing.plans.map((plan, index) => (
              <PricingCard
                key={plan.id}
                plan={plan}
                billing={billing}
                perMonth={pricing.perMonth}
                billedYearly={pricing.billedYearly}
                recommended={pricing.recommended}
                index={index}
              />
            ))}
          </Stagger>

          <Reveal className="pricing-trust mt-14 sm:mt-16" delay={120}>
            {pricing.trust.map((item, i) => (
              <span key={item} className="pricing-trust__item">
                <span className="pricing-trust__icon">{TRUST_ICONS[i]}</span>
                {item}
              </span>
            ))}
          </Reveal>
        </div>
      </main>
      <Footer />
    </>
  )
}
