'use client'

import type { ReactNode } from 'react'

import { LOCALES } from '@/lib/i18n'
import { cn } from '@/lib/cn'

import { AppNavLink } from './app-nav-link'
import { useLocale } from './preferences-provider'

type NavLink = { href: string; label: string }

type MobileNavMenuProps = {
  links: NavLink[]
  loginUrl: string
  demoUrl: string
  isDark: boolean
  onNavigate: () => void
}

function SectionLabel({ children, isDark }: { children: ReactNode; isDark: boolean }) {
  return (
    <p
      className={cn(
        'mb-2 px-1 text-[10px] font-semibold uppercase tracking-[0.14em]',
        isDark ? 'text-white/40' : 'text-muted-foreground',
      )}
    >
      {children}
    </p>
  )
}

function ChevronRight({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="m9 6 6 6-6 6" />
    </svg>
  )
}

function MobileLangPills({ isDark, onSelect }: { isDark: boolean; onSelect?: () => void }) {
  const { locale, setLocale, t } = useLocale()

  return (
    <div className="grid grid-cols-3 gap-2" role="group" aria-label={t.lang.label}>
      {LOCALES.map(({ code, native }) => {
        const selected = locale === code
        return (
          <button
            key={code}
            type="button"
            onClick={() => {
              setLocale(code)
              onSelect?.()
            }}
            className={cn(
              'touch-manipulation rounded-lg py-2.5 text-center text-[13px] font-medium transition-colors',
              selected
                ? 'bg-brand text-white shadow-[0_2px_12px_rgba(252,90,49,0.35)]'
                : isDark
                  ? 'border border-white/12 bg-white/[0.06] text-white/80 hover:bg-white/10'
                  : 'border border-border bg-[var(--surface-elevated)] text-foreground/70 hover:border-foreground/15 hover:text-foreground',
            )}
            aria-pressed={selected}
          >
            {native}
          </button>
        )
      })}
    </div>
  )
}

export function MobileNavMenu({
  links,
  loginUrl,
  demoUrl,
  isDark,
  onNavigate,
}: MobileNavMenuProps) {
  const { t } = useLocale()

  const linkRowClass = cn(
    'touch-manipulation flex min-h-[48px] items-center justify-between gap-3 rounded-lg px-3.5 py-3 text-[15px] font-medium transition-colors active:scale-[0.99]',
    isDark
      ? 'text-white/90 hover:bg-white/[0.08] active:bg-white/[0.12]'
      : 'text-foreground hover:bg-foreground/[0.04] active:bg-foreground/[0.06]',
  )

  const btnPrimary =
    'w-full min-h-12 rounded-lg bg-brand px-4 py-3.5 text-center text-[14px] font-semibold text-white shadow-[0_2px_16px_rgba(252,90,49,0.3)] hover:brightness-105 active:scale-[0.98]'

  const btnOutline = cn(
    'w-full min-h-12 rounded-lg px-4 py-3.5 text-center text-[14px] font-semibold active:scale-[0.98]',
    isDark
      ? 'border border-white/18 bg-white/[0.06] text-white hover:bg-white/10'
      : 'border border-border bg-transparent text-foreground/80 hover:border-foreground/20 hover:text-foreground',
  )

  return (
    <nav
      className="flex max-h-[min(72dvh,520px)] flex-col gap-5 overflow-y-auto overscroll-contain px-4 py-4"
      aria-label={t.nav.mobileNav}
    >
      <section aria-labelledby="mobile-nav-explore">
        <SectionLabel isDark={isDark}>
          <span id="mobile-nav-explore">{t.nav.exploreSection}</span>
        </SectionLabel>
        <ul className="flex flex-col gap-0.5">
          {links.map((link) => (
            <li key={link.href}>
              <a href={link.href} className={linkRowClass} onClick={onNavigate}>
                <span>{link.label}</span>
                <ChevronRight
                  className={cn('size-4 shrink-0 opacity-40', isDark && 'opacity-50')}
                />
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="mobile-nav-language">
        <SectionLabel isDark={isDark}>
          <span id="mobile-nav-language">{t.nav.languageSection}</span>
        </SectionLabel>
        <MobileLangPills isDark={isDark} />
      </section>

      <section
        className={cn(
          'flex flex-col gap-2.5 border-t pt-4',
          isDark ? 'border-white/10' : 'border-border',
        )}
        aria-labelledby="mobile-nav-cta"
      >
        <SectionLabel isDark={isDark}>
          <span id="mobile-nav-cta">{t.nav.getStartedSection}</span>
        </SectionLabel>
        <AppNavLink href={demoUrl} className={btnPrimary} onClick={onNavigate}>
          {t.nav.demo}
        </AppNavLink>
        <AppNavLink href={loginUrl} className={btnOutline} onClick={onNavigate}>
          {t.nav.login}
        </AppNavLink>
      </section>
    </nav>
  )
}
