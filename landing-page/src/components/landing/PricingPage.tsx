'use client'

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useState } from 'react'

import { Footer } from '@/components/landing/Footer'
import { Navbar } from '@/components/landing/Navbar'
import { GlowButton } from '@/components/landing/motion-ui'
import { Reveal, Stagger } from '@/components/landing/reveal'
import { useLocale } from '@/components/landing/locale-provider'
import { formatPlanPriceParts } from '@/lib/format-plan-price'
import { cn } from '@/lib/cn'
import { accessRequestUrl, demoRequestUrl } from '@/lib/landing'
import { useLandingMotionEnabled } from '@/lib/landing-motion'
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
        className={cn(
          'pricing-card__feature-label text-[13px] leading-snug',
          included
            ? featured
              ? 'pricing-card__feature-label--featured-included'
              : 'text-foreground/88'
            : featured
              ? 'pricing-card__feature-label--featured-excluded'
              : 'text-muted-foreground/55 line-through decoration-foreground/10',
        )}
      >
        {label}
      </span>
    </li>
  )
}

function PlanPriceAmount({
  amount,
  currency,
  featured,
  size = 'hero',
}: {
  amount: number
  currency: string
  featured?: boolean
  size?: 'hero' | 'subtle'
}) {
  const { value, suffix } = formatPlanPriceParts(amount, currency)

  if (size === 'subtle') {
    return (
      <span className="inline-flex items-baseline gap-1 tabular-nums">
        <span>{value}</span>
        {suffix ? (
          <span
            className={cn(
              'pricing-card__price-currency pricing-card__price-currency--sm',
              featured ? 'text-brand/70' : 'text-muted-foreground/80',
            )}
          >
            {suffix}
          </span>
        ) : (
          <span className="text-muted-foreground/80">$</span>
        )}
      </span>
    )
  }

  return (
    <span className="pricing-card__price inline-flex items-baseline gap-1.5">
      <span
        className={cn(
          'pricing-card__price-value text-[2.75rem] font-bold leading-none',
          featured ? 'text-brand' : 'text-foreground',
        )}
      >
        {currency !== 'TND' ? `$${value}` : value}
      </span>
      {suffix ? (
        <span
          className={cn(
            'pricing-card__price-currency mb-1',
            featured ? 'text-brand/65' : 'text-muted-foreground',
          )}
        >
          {suffix}
        </span>
      ) : null}
    </span>
  )
}

function PlanBadge({ plan, featured }: { plan: Plan; featured?: boolean }) {
  if (!plan.badge) return null

  const styles =
    plan.badgeVariant === 'save'
      ? featured
        ? 'pricing-card__badge--save-featured'
        : 'bg-brand/15 text-brand ring-1 ring-brand/25'
      : plan.badgeVariant === 'popular'
        ? featured
          ? 'pricing-card__badge--popular-featured'
          : 'bg-emerald-500/10 text-emerald-400 ring-1 ring-emerald-500/20'
        : featured
          ? 'pricing-card__badge--neutral-featured'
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
  currency,
  recommended,
  index,
}: {
  plan: Plan
  billing: BillingCycle
  perMonth: string
  billedYearly: string
  currency: string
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
                <p className="pricing-card__recommended mt-1 text-[11px] font-medium uppercase tracking-wider">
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
                      className={cn(
                        'mb-1 text-lg font-medium line-through',
                        featured ? 'pricing-card__compare' : 'text-muted-foreground/45',
                      )}
                    >
                      <PlanPriceAmount
                        amount={plan.compareAtPrice!}
                        currency={currency}
                        featured={featured}
                        size="subtle"
                      />
                    </span>
                  )}
                  <PlanPriceAmount amount={price} currency={currency} featured={featured} />
                  <span
                    className={cn(
                      'mb-1 text-sm',
                      featured ? 'pricing-card__per-month' : 'text-muted-foreground',
                    )}
                  >
                    {perMonth}
                  </span>
                </div>
                {isAnnual ? (
                  <p className={`mt-2 text-xs ${featured ? 'text-brand/75' : 'text-muted-foreground'}`}>
                    <PlanPriceAmount
                      amount={yearlyTotal}
                      currency={currency}
                      featured={featured}
                      size="subtle"
                    />{' '}
                    {billedYearly}
                  </p>
                ) : (
                  <p
                    className={cn(
                      'mt-2 text-xs',
                      featured ? 'pricing-card__price-spacer' : 'text-muted-foreground/70',
                    )}
                  >
                    &nbsp;
                  </p>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          <p
            className={cn(
              'mt-2 text-[13px] leading-relaxed',
              featured ? 'pricing-card__description' : 'text-muted-foreground',
            )}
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
              <GlowButton href={accessRequestUrl()} className="!h-12 !w-full !max-w-none !text-sm">
                {plan.cta}
              </GlowButton>
            ) : (
              <a
                href={accessRequestUrl()}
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

function EnterpriseSparkIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="currentColor" aria-hidden>
      <path d="M10 1.5l1.1 3.8L15 6l-3.1 1.2L10 11l-1.1-3.8L5 6l3.9-0.7L10 1.5zm5.5 9.2l.7 2.4 2.4.7-2.4.7-.7 2.4-.7-2.4-2.4-.7 2.4-.7.7-2.4z" />
    </svg>
  )
}

function PricingEnterpriseCustom({
  block,
}: {
  block: Dictionary['pricing']['enterpriseCustom']
}) {
  const quoteHref = demoRequestUrl(block.title)

  return (
    <Reveal className="pricing-enterprise" delay={100}>
      <div className="pricing-enterprise__shell">
        <div className="pricing-enterprise__ring" aria-hidden />
        <div className="pricing-enterprise__mesh" aria-hidden />
        <div className="pricing-enterprise__glow pricing-enterprise__glow--a" aria-hidden />
        <div className="pricing-enterprise__glow pricing-enterprise__glow--b" aria-hidden />
        <div className="pricing-enterprise__shine" aria-hidden />

        <div className="pricing-enterprise__inner">
          <div className="pricing-enterprise__copy">
            <div className="pricing-enterprise__head">
              <span className="pricing-enterprise__badge">
                <EnterpriseSparkIcon className="size-3.5 shrink-0" />
                {block.badge}
              </span>
              <h2 className="pricing-enterprise__title">
                <span className="pricing-enterprise__title-text">{block.title}</span>
              </h2>
            </div>
            <p className="pricing-enterprise__subtitle">{block.subtitle}</p>
            <ul className="pricing-enterprise__highlights">
              {block.highlights.map((item) => (
                <li key={item} className="pricing-enterprise__chip">
                  <span className="pricing-enterprise__check" aria-hidden>
                    <svg viewBox="0 0 12 12" className="size-2.5" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M2 6l2.5 2.5L10 3" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="pricing-enterprise__aside">
            <div className="pricing-enterprise__panel">
              <p className="pricing-enterprise__panel-label font-mono text-[10px] uppercase tracking-[0.2em]">
                {block.badge}
              </p>
              <p className="pricing-enterprise__price">{block.priceLabel}</p>
              <p className="pricing-enterprise__price-hint">{block.priceHint}</p>
              <a
                href={quoteHref}
                className={`pricing-enterprise__cta ${LANDING_BTN_RADIUS}`}
              >
                <span>{block.cta}</span>
                <svg viewBox="0 0 20 20" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 10h10M11 6l4 4-4 4" />
                </svg>
              </a>
            </div>
          </div>
        </div>
      </div>
    </Reveal>
  )
}

function PricingBackground() {
  const reduceMotion = useReducedMotion()
  const motionEnabled = useLandingMotionEnabled()

  return (
    <div className="pricing-page__ambient" aria-hidden>
      <div className="pricing-page__grid" />
      {reduceMotion || !motionEnabled ? (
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
      <main className="pricing-page min-h-screen pb-16 sm:pb-20">
        <PricingBackground />

        <div className="relative mx-auto max-w-[1180px] px-4 sm:px-6">
          <div className="pricing-page__intro">
            <Reveal className="pricing-page__hero mx-auto max-w-2xl text-center">
              <p className="pricing-page__eyebrow font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-brand sm:text-[11px]">
                {pricing.eyebrow}
              </p>
              <h1 className="pricing-page__title mt-2 font-bold tracking-tight text-foreground sm:mt-2.5">
                {pricing.pageTitle}
              </h1>
              <p className="pricing-page__subtitle mx-auto mt-2 max-w-md text-muted-foreground sm:mt-2.5">
                {pricing.pageSubtitle}
              </p>
            </Reveal>

            <Reveal className="pricing-page__billing flex flex-col items-center" delay={80}>
              <BillingToggle billing={billing} onChange={setBilling} labels={pricing.billing} />
              <p className="pricing-page__billing-hint text-[11px] font-medium text-muted-foreground/80 sm:text-xs">
                {pricing.billingHint}
              </p>
            </Reveal>
          </div>

          <Stagger className="pricing-page__plans grid gap-6 lg:grid-cols-3 lg:gap-5 lg:items-stretch">
            {pricing.plans.map((plan, index) => (
              <PricingCard
                key={plan.id}
                plan={plan}
                billing={billing}
                perMonth={pricing.perMonth}
                billedYearly={pricing.billedYearly}
                currency={pricing.currency}
                recommended={pricing.recommended}
                index={index}
              />
            ))}
          </Stagger>

          <PricingEnterpriseCustom block={pricing.enterpriseCustom} />

          <Reveal className="pricing-trust mt-10 sm:mt-12" delay={120}>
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
