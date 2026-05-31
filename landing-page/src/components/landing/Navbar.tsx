'use client'

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'

import { EASE_OUT_EXPO } from '@/lib/motion'
import { APP_LOGIN_URL, NAV_HREFS, demoRequestUrl } from '@/lib/landing'

import { LangSwitcher } from './lang-switcher'
import { useLocale, useTheme } from './preferences-provider'
import { Logo } from './Logo'

/** Hauteur totale header flottant (padding top + barre) — aligné avec Hero */
export const NAV_FLOAT_OFFSET = 'calc(3rem + 0.75rem)' as const
export const NAV_FLOAT_OFFSET_SM = 'calc(3.5rem + 1rem)' as const

function navLinkClass(isDark: boolean) {
  return isDark
    ? 'text-[13px] font-medium text-white/75 transition-colors duration-200 hover:text-white'
    : 'text-[13px] font-medium text-foreground/50 transition-colors duration-200 hover:text-foreground/90'
}

function mobileNavLinkClass(isDark: boolean) {
  return isDark
    ? 'border-b border-border py-4 text-[15px] font-medium text-white/75 transition-colors hover:text-white'
    : 'border-b border-border py-4 text-[15px] font-medium text-foreground/50 transition-colors hover:text-foreground/90'
}

const btnOutlineClass =
  'rounded-[6px] border border-border px-4 py-2.5 text-[13px] font-medium text-foreground/70 transition-colors duration-200 hover:border-foreground/20 hover:text-foreground sm:px-5 sm:py-2'

const btnPrimaryClass =
  'rounded-[6px] bg-brand px-4 py-2.5 text-[13px] font-medium text-white shadow-[0_2px_16px_rgba(252,90,49,0.25)] transition-opacity duration-200 hover:opacity-90 sm:px-5 sm:py-2'

export function Navbar() {
  const { t } = useLocale()
  const { theme } = useTheme()
  const isDark = theme === 'dark'
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const reduceMotion = useReducedMotion()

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

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12)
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
      <motion.header
        initial={reduceMotion ? false : { y: -12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.5, ease: EASE_OUT_EXPO }}
        className="pointer-events-none fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-5 sm:pt-4"
      >
        <div
          className={`pointer-events-auto relative mx-auto max-w-[1200px] overflow-visible rounded-[6px] transition-[box-shadow] duration-300 ${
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
            className={`pointer-events-none absolute inset-0 rounded-[6px] backdrop-blur-2xl backdrop-saturate-150 transition-[background-color] duration-300 ${
              isDark
                ? scrolled || mobileOpen
                  ? 'bg-[#0a0a0a]/82'
                  : 'bg-[#0a0a0a]/68'
                : scrolled || mobileOpen
                  ? 'bg-white/82 ring-1 ring-border'
                  : 'bg-white/68 ring-1 ring-border'
            }`}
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

            <div className="relative hidden items-center justify-self-end gap-2.5 overflow-visible md:flex">
              <a href={APP_LOGIN_URL} className={btnOutlineClass}>
                {t.nav.login}
              </a>
              <a href={demoUrl} className={btnPrimaryClass}>
                {t.nav.demo}
              </a>
              <LangSwitcher />
            </div>

            <button
              type="button"
              className="inline-flex size-10 items-center justify-center justify-self-end rounded-full border border-border text-foreground/70 sm:col-start-3 md:hidden"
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

          <AnimatePresence>
            {mobileOpen ? (
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                className="overflow-hidden border-t border-border md:hidden"
              >
                <nav className="flex flex-col px-4 py-5" aria-label={t.nav.mobileNav}>
                  {navLinks.map((link) => (
                    <a
                      key={link.href}
                      href={link.href}
                      className={mobileNavLinkClass(isDark)}
                      onClick={() => setMobileOpen(false)}
                    >
                      {link.label}
                    </a>
                  ))}
                  <div className="mt-5 flex justify-center">
                    <LangSwitcher />
                  </div>
                  <div className="mt-5 flex flex-col gap-2.5">
                    <a href={APP_LOGIN_URL} className={`py-2.5 text-center ${btnOutlineClass}`}>
                      {t.nav.login}
                    </a>
                    <a href={demoUrl} className={`py-2.5 text-center ${btnPrimaryClass}`}>
                      {t.nav.demo}
                    </a>
                  </div>
                </nav>
              </motion.div>
            ) : null}
          </AnimatePresence>
          </div>
        </div>
      </motion.header>

      <motion.button
        type="button"
        aria-hidden={!mobileOpen}
        tabIndex={mobileOpen ? 0 : -1}
        initial={false}
        animate={{ opacity: mobileOpen ? 1 : 0 }}
        className={`fixed inset-x-0 bottom-0 z-40 bg-black/40 backdrop-blur-[2px] md:hidden ${
          mobileOpen ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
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
