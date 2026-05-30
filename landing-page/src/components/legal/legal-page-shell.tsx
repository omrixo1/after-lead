'use client'

import type { ReactNode } from 'react'

import { useLocale } from '@/components/landing/locale-provider'
import { Footer } from '@/components/landing/Footer'
import { Navbar } from '@/components/landing/Navbar'
import { legalLabels, legalPageTitles, type LegalPageKey } from '@/lib/i18n/legal/labels'
import { LEGAL } from '@/lib/legal'

type LegalPageShellProps = {
  page: LegalPageKey
  children: ReactNode
}

export function LegalPageShell({ page, children }: LegalPageShellProps) {
  const { locale } = useLocale()
  const title = legalPageTitles[page][locale]
  const labels = legalLabels[locale]

  return (
    <>
      <Navbar />
      <main className="min-h-[60vh] bg-background">
        <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16 md:py-24">
          <p className="text-xs text-muted-foreground sm:text-sm">
            {labels.lastUpdated}&nbsp;: {LEGAL.lastUpdated}
          </p>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-3xl md:text-4xl">
            {title}
          </h1>
          <div className="mt-8 space-y-8 text-sm leading-relaxed text-muted-foreground sm:mt-10 sm:space-y-10 sm:text-base">
            {children}
          </div>
        </article>
      </main>
      <Footer />
    </>
  )
}

export function useLegalLabels() {
  const { locale } = useLocale()
  return legalLabels[locale]
}
