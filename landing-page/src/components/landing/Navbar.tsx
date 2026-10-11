'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'

import { getAppLoginUrl } from '@/lib/app-url'
import { cn } from '@/lib/cn'
import { NAV_HREFS, demoRequestUrl } from '@/lib/landing'
import { useLandingMotionEnabled } from '@/lib/landing-motion'
import { LANDING_BTN_RADIUS } from '@/lib/landing-radius'

import { AppNavLink } from './app-nav-link'
import { LangSwitcher } from './lang-switcher'
import { MobileNavMenu } from './mobile-nav-menu'
import { useLocale, useTheme } from './preferences-provider'
import { Logo } from './Logo'

import './navbar.css'

/** Hauteur totale header flottant (padding top + barre) — aligné avec Hero */
export const NAV_FLOAT_OFFSET = 'calc(3rem + 0.75rem)' as const
export const NAV_FLOAT_OFFSET_SM = 'calc(3.5rem + 1rem)' as const

function navLinkClass(isDark: boolean) {
  return isDark
    ? 'text-[13px] font-medium text-white/75 transition-colors duration-200 hover:text-white'
    : 'text-[13px] font-medium text-foreground/50 transition-colors duration-200 hover:text-foreground/90'
}

function navBtnGhost(isDark: boolean) {
  return cn(
    `group relative inline-flex h-9 shrink-0 items-center justify-center overflow-hidden ${LANDING_BTN_RADIUS} px-4 text-[13px] font-medium tracking-tight transition-all duration-300 sm:px-5`,
    'ring-1 ring-inset active:scale-[0.97]',
    isDark
      ? 'bg-white/[0.05] text-white/78 ring-white/[0.14] hover:bg-white/[0.1] hover:text-white hover:ring-white/28 hover:shadow-[0_0_24px_rgba(255,255,255,0.06)]'
      : 'bg-foreground/[0.035] text-foreground/62 ring-foreground/[0.1] hover:bg-foreground/[0.06] hover:text-foreground hover:ring-foreground/20 hover:shadow-[0_4px_20px_rgba(15,23,42,0.06)]',
  )
}

function navBtnPrimary(isDark: boolean) {
  return cn(
    `group/nav-demo relative isolate inline-flex h-9 shrink-0 items-center justify-center gap-1.5 overflow-hidden ${LANDING_BTN_RADIUS} px-4 text-[13px] font-semibold tracking-[-0.01em] text-white transition-[transform,box-shadow,border-color] duration-300 sm:px-5`,
    'border border-[color-mix(in_srgb,var(--brand)_55%,#000)] bg-brand',
    isDark
      ? 'shadow-[0_12px_36px_-10px_rgba(252,90,49,0.72)]'
      : 'shadow-[0_10px_28px_-10px_rgba(252,90,49,0.5)]',
    'hover:-translate-y-px hover:border-[color-mix(in_srgb,var(--brand)_40%,#fff)]',
    isDark
      ? 'hover:shadow-[0_16px_44px_-8px_rgba(252,90,49,0.82)]'
      : 'hover:shadow-[0_14px_36px_-8px_rgba(252,90,49,0.62)]',
    'active:translate-y-0 active:scale-[0.98]',
    isDark
      ? 'active:shadow-[0_8px_24px_-10px_rgba(252,90,49,0.55)]'
      : 'active:shadow-[0_8px_20px_-10px_rgba(252,90,49,0.4)]',
  )
}

function NavDemoButtonInner({ label }: { label: string }) {
  return (
    <>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.35] mix-blend-overlay"
        style={{
          background:
            'radial-gradient(120% 80% at 50% -20%, rgba(255,255,255,0.55) 0%, transparent 58%)',
        }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[38%] bg-[linear-gradient(to_top,rgba(0,0,0,0.22),transparent)]"
      />
      <span className="relative z-[1] flex items-center gap-1.5">
        <span>{label}</span>
        <NavDemoArrow />
      </span>
    </>
  )
}

function NavDemoArrow() {
  return (
    <svg
      viewBox="0 0 16 16"
      className="size-3.5 shrink-0 opacity-95 transition-transform duration-300 group-hover/nav-demo:translate-x-0.5"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 8h10M9 4l4 4-4 4" />
    </svg>
  )
}

export function Navbar() {
  const { t } = useLocale()
  const { theme } = useTheme()
  const motionEnabled = useLandingMotionEnabled()
  const isDark = theme === 'dark'
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  const navLinks = useMemo(
    () => [
      { href: NAV_HREFS.features, label: t.nav.features },
      { href: NAV_HREFS.integrations, label: t.nav.integrations },
      { href: NAV_HREFS.pricing, label: t.nav.pricing },
      { href: NAV_HREFS.about, label: t.nav.about },
    ],
    [t],
  )

  const demoUrl = demoRequestUrl(t.demoMailSubject)
  const loginUrl = getAppLoginUrl()

  useEffect(() => {
    let ticking = false
    const onScroll = () => {
      if (ticking) return
      ticking = true
      requestAnimationFrame(() => {
        setScrolled(window.scrollY > 12)
        ticking = false
      })
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    const mobileQuery = window.matchMedia('(max-width: 767px)')

    const syncScrollLock = () => {
      document.body.style.overflow = mobileOpen && mobileQuery.matches ? 'hidden' : ''
    }

    const closeOnDesktop = () => {
      if (!mobileQuery.matches) setMobileOpen(false)
    }

    syncScrollLock()
    mobileQuery.addEventListener('change', syncScrollLock)
    mobileQuery.addEventListener('change', closeOnDesktop)

    return () => {
      document.body.style.overflow = ''
      mobileQuery.removeEventListener('change', syncScrollLock)
      mobileQuery.removeEventListener('change', closeOnDesktop)
    }
  }, [mobileOpen])

  return (
    <>
      <header className="pointer-events-none fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-5 sm:pt-4 landing-nav-enter">
        <div
          className={`pointer-events-auto relative mx-auto max-w-[1200px] rounded-[6px] transition-[box-shadow] duration-300 ${
            mobileOpen ? 'overflow-hidden' : 'overflow-visible'
          } md:overflow-visible ${
            scrolled || mobileOpen
              ? isDark
                ? 'shadow-[0_12px_40px_rgba(0,0,0,0.35)]'
                : 'shadow-[0_12px_40px_rgba(15,23,42,0.12)]'
              : isDark
                ? 'shadow-[0_8px_32px_rgba(0,0,0,0.28)]'
                : 'shadow-[0_8px_32px_rgba(15,23,42,0.08)]'
          }`}
        >
          <div
            aria-hidden
            className={cn(
              'landing-nav-backdrop pointer-events-none absolute inset-0 rounded-[6px] transition-[background-color] duration-200',
              motionEnabled && 'landing-nav-backdrop--blur',
              scrolled || mobileOpen ? 'landing-nav-backdrop--scrolled' : '',
              isDark
                ? scrolled || mobileOpen
                  ? 'bg-[#0a0a0a]/92'
                  : 'bg-[#0a0a0a]/78'
                : scrolled || mobileOpen
                  ? 'bg-white/94 ring-1 ring-border'
                  : 'bg-white/88 ring-1 ring-border',
            )}
          />
          <div className={`relative z-10 ${isDark ? 'text-white' : 'text-foreground'}`}>
            <div className="grid h-12 grid-cols-[1fr_auto] items-center gap-3 px-4 sm:h-14 sm:grid-cols-[1fr_auto_1fr] sm:gap-4 sm:px-6">
              <Link href="/" className="shrink-0 justify-self-start" onClick={() => setMobileOpen(false)}>
                <Logo
                  className="h-5 w-[112px] sm:h-7 sm:w-[148px]"
                  wordmarkClassName={isDark ? 'fill-white' : 'fill-foreground'}
                />
              </Link>

              <nav
                className="hidden items-center gap-7 justify-self-center md:flex lg:gap-8"
                aria-label={t.nav.mainNav}
              >
                {navLinks.map((link) => (
                  <a key={link.href} href={link.href} className={navLinkClass(isDark)}>
                    {link.label}
                  </a>
                ))}
              </nav>

              <div className="relative hidden items-center justify-self-end gap-2 overflow-visible md:flex md:gap-2.5">
                <AppNavLink href={loginUrl} className={navBtnGhost(isDark)}>
                  {t.nav.login}
                </AppNavLink>
                <AppNavLink href={demoUrl} className={navBtnPrimary(isDark)}>
                  <NavDemoButtonInner label={t.nav.demo} />
                </AppNavLink>
                <LangSwitcher variant="nav" isDark={isDark} />
              </div>

              <button
                type="button"
                className={`inline-flex size-10 items-center justify-center justify-self-end ${LANDING_BTN_RADIUS} border sm:col-start-3 md:hidden ${
                  isDark
                    ? 'border-white/15 bg-white/[0.06] text-white/90'
                    : 'border-border text-foreground/70'
                } ${mobileOpen ? (isDark ? 'bg-white/10' : 'bg-foreground/[0.04]') : ''}`}
                aria-expanded={mobileOpen}
                aria-label={mobileOpen ? t.nav.closeMenu : t.nav.openMenu}
                onClick={() => setMobileOpen((o) => !o)}
              >
                <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.5}>
                  {mobileOpen ? (
                    <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
                  ) : (
                    <path strokeLinecap="round" d="M4 8h16M4 16h16" />
                  )}
                </svg>
              </button>
            </div>

            <div
              className={cn(
                'landing-nav-mobile md:hidden',
                mobileOpen && 'landing-nav-mobile--open',
              )}
              aria-hidden={!mobileOpen}
            >
              <div className="landing-nav-mobile__inner">
                <div
                  className={`rounded-b-[6px] border-t ${
                    isDark ? 'border-white/10' : 'border-border'
                  }`}
                >
                  <MobileNavMenu
                    links={navLinks}
                    loginUrl={loginUrl}
                    demoUrl={demoUrl}
                    isDark={isDark}
                    onNavigate={() => setMobileOpen(false)}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      <button
        type="button"
        aria-hidden={!mobileOpen}
        tabIndex={mobileOpen ? 0 : -1}
        className={cn(
          'landing-nav-overlay fixed inset-x-0 bottom-0 z-40 bg-black/45 md:hidden',
          mobileOpen && 'landing-nav-overlay--visible',
          mobileOpen ? 'pointer-events-auto' : 'pointer-events-none',
        )}
        style={{ top: NAV_FLOAT_OFFSET }}
        onClick={() => setMobileOpen(false)}
      />

      <div
        className="h-[calc(3rem+0.75rem)] shrink-0 sm:h-[calc(3.5rem+1rem)]"
        aria-hidden
      />
    </>
  )
}
