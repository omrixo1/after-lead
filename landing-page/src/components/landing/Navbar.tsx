'use client'

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'

import { EASE_OUT_EXPO } from '@/lib/motion'
import { APP_LOGIN_URL, NAV_HREFS, demoRequestUrl } from '@/lib/landing'

import { LangSwitcher } from './lang-switcher'
import { useLocale } from './locale-provider'
import { Logo } from './Logo'

const navLinkClass =
  'text-[13px] font-medium text-[var(--nav-link)] transition-colors duration-200 hover:text-[var(--nav-link-hover)]'

const btnOutlineClass =
  'rounded-lg border border-border px-4 py-2.5 text-[13px] font-medium text-foreground/70 transition-colors duration-200 hover:border-brand/30 hover:text-foreground sm:px-5 sm:py-2'

const btnPrimaryClass =
  'rounded-lg bg-brand px-4 py-2.5 text-[13px] font-medium text-white shadow-[0_2px_16px_rgba(252,90,49,0.2)] transition-opacity duration-200 hover:opacity-90 sm:px-5 sm:py-2'

export function Navbar() {
  const { t } = useLocale()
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
        className={`fixed inset-x-0 top-0 z-50 transition-[background,border-color] duration-300 ${
          scrolled || mobileOpen
            ? 'border-b border-border bg-background/75 backdrop-blur-xl'
            : 'border-b border-border/60 bg-background/80 backdrop-blur-xl'
        } ${mobileOpen ? 'bg-background/95' : ''}`}
      >
        <div className="mx-auto grid h-14 max-w-[1200px] grid-cols-[1fr_auto] items-center gap-3 px-4 sm:h-16 sm:grid-cols-[1fr_auto_1fr] sm:gap-4 sm:px-6">
          <Link href="/" className="shrink-0 justify-self-start" onClick={() => setMobileOpen(false)}>
            <Logo className="h-5 w-[112px] sm:h-7 sm:w-[148px]" wordmarkClassName="fill-foreground" />
          </Link>

          <nav
            className="hidden items-center gap-7 justify-self-center md:flex lg:gap-8"
            aria-label={t.nav.mainNav}
          >
            {navLinks.map((link) => (
              <a key={link.href} href={link.href} className={navLinkClass}>
                {link.label}
              </a>
            ))}
          </nav>

          <div className="hidden items-center justify-self-end gap-2.5 md:flex">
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
            className="inline-flex size-10 items-center justify-center justify-self-end rounded-full border border-border text-muted-foreground sm:col-start-3 md:hidden"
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
            <>
              <motion.button
                type="button"
                aria-label={t.nav.closeMenu}
                initial={reduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="fixed inset-x-0 bottom-0 top-14 z-40 bg-foreground/15 backdrop-blur-[1px] md:hidden sm:top-16"
                onClick={() => setMobileOpen(false)}
              />
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                className="absolute inset-x-0 top-full z-50 max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-t border-border bg-background/98 shadow-[0_20px_48px_rgba(0,0,0,0.12)] backdrop-blur-xl md:hidden sm:max-h-[calc(100dvh-4rem)]"
              >
                <nav className="flex flex-col px-4 py-5" aria-label={t.nav.mobileNav}>
                  {navLinks.map((link) => (
                    <a
                      key={link.href}
                      href={link.href}
                      className="border-b border-border py-4 text-[15px] font-medium text-muted-foreground transition-colors hover:text-foreground"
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
            </>
          ) : null}
        </AnimatePresence>
      </motion.header>
      <div className="h-14 shrink-0 sm:h-16" aria-hidden />
    </>
  )
}
