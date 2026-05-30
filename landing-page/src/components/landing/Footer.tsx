'use client'

import Link from 'next/link'
import { useMemo } from 'react'

import { fadeUp } from '@/lib/motion'
import { NAV_HREFS } from '@/lib/landing'
import { LEGAL } from '@/lib/legal'

import { useLocale } from './locale-provider'
import { Logo } from './Logo'
import { Reveal } from './motion-ui'

const socials = [
  { label: 'Instagram', href: '#', icon: 'M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z' },
  { label: 'LinkedIn', href: '#', icon: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z' },
  { label: 'Facebook', href: '#', icon: 'M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z' },
]

function FooterLink({ href, label }: { href: string; label: string }) {
  const className =
    'inline-flex min-h-9 items-center text-sm text-muted-foreground transition-colors duration-300 hover:text-brand'

  if (href.startsWith('/')) {
    return (
      <Link href={href} className={className}>
        {label}
      </Link>
    )
  }

  return (
    <a href={href} className={className}>
      {label}
    </a>
  )
}

export function Footer() {
  const { t } = useLocale()

  const columns = useMemo(
    () => [
      {
        title: t.footer.product,
        links: [
          { label: t.footer.features, href: NAV_HREFS.features },
          { label: t.footer.integrations, href: NAV_HREFS.integrations },
          { label: t.footer.pricing, href: NAV_HREFS.pricing },
        ],
      },
      {
        title: t.footer.resources,
        links: [
          { label: t.footer.docs, href: '#' },
          { label: t.footer.blog, href: '#' },
          { label: t.footer.support, href: 'mailto:contact@afterlead.io' },
        ],
      },
      {
        title: t.footer.company,
        links: [
          { label: t.footer.about, href: NAV_HREFS.about },
          { label: t.footer.contact, href: 'mailto:contact@afterlead.io' },
          { label: t.footer.careers, href: '#' },
        ],
      },
      {
        title: t.footer.legal,
        links: [
          { label: t.footer.privacy, href: '/privacy' },
          { label: t.footer.terms, href: '/terms' },
          { label: t.footer.dataDeletion, href: '/data-deletion' },
        ],
      },
    ],
    [t],
  )

  return (
    <Reveal as="footer" variants={fadeUp} className="border-t border-border bg-background px-4 py-10 sm:px-6 sm:py-14">
      <div className="mx-auto max-w-[1200px]">
        <div className="grid grid-cols-2 gap-x-6 gap-y-8 sm:gap-x-10 lg:grid-cols-[1.4fr_repeat(4,1fr)] lg:gap-x-8 lg:gap-y-0">
          <div className="col-span-2 lg:col-span-1">
            <Link href="/">
              <Logo className="h-6 max-w-[140px] sm:h-7 sm:max-w-[160px]" wordmarkClassName="fill-foreground" />
            </Link>
            <p className="mt-3 max-w-[260px] text-sm leading-relaxed text-muted-foreground sm:mt-4">
              {t.footer.tagline}
            </p>
            <p className="mt-4 max-w-[280px] text-xs leading-relaxed text-muted-foreground/90">
              <span className="font-medium text-muted-foreground">{LEGAL.companyName}</span>
              <br />
              {LEGAL.companyAddress}
            </p>
            <div className="mt-5 flex items-center gap-3 lg:hidden">
              {socials.map((s) => (
                <a
                  key={s.label}
                  href={s.href}
                  aria-label={s.label}
                  className="inline-flex size-10 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors duration-300 hover:border-brand/30 hover:text-brand"
                >
                  <svg viewBox="0 0 24 24" className="size-4 fill-current">
                    <path d={s.icon} />
                  </svg>
                </a>
              ))}
            </div>
          </div>

          {columns.map((col) => (
            <div key={col.title}>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-foreground font-display sm:text-sm sm:normal-case sm:tracking-normal">
                {col.title}
              </p>
              <ul className="mt-3 space-y-1 sm:mt-4 sm:space-y-2">
                {col.links.map((link) => (
                  <li key={link.label}>
                    <FooterLink href={link.href} label={link.label} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-8 flex flex-col gap-5 border-t border-border pt-6 sm:mt-12 sm:flex-row sm:items-end sm:justify-between sm:pt-8">
          <div className="text-center text-xs leading-relaxed text-muted-foreground sm:text-left sm:text-sm">
            <p>{t.footer.copyright}</p>
            <p className="mt-1 text-[11px] text-muted-foreground/80 sm:text-xs">
              {t.footer.productBy}{' '}
              <span className="font-medium text-muted-foreground">{LEGAL.companyName}</span>
              {' · '}
              {LEGAL.companyAddress}
            </p>
            <p className="mt-2 flex items-center justify-center gap-3 sm:justify-start">
              <Link href="/privacy" className="hover:text-brand">
                {t.footer.privacy}
              </Link>
              <span className="text-border" aria-hidden>
                ·
              </span>
              <Link href="/terms" className="hover:text-brand">
                {t.footer.terms}
              </Link>
            </p>
          </div>
          <div className="hidden items-center gap-3 lg:flex">
            {socials.map((s) => (
              <a
                key={s.label}
                href={s.href}
                aria-label={s.label}
                className="inline-flex size-9 items-center justify-center text-muted-foreground transition-colors duration-300 hover:text-brand"
              >
                <svg viewBox="0 0 24 24" className="size-5 fill-current">
                  <path d={s.icon} />
                </svg>
              </a>
            ))}
          </div>
        </div>
      </div>
    </Reveal>
  )
}
