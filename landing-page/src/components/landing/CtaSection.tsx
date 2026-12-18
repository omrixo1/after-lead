'use client'

import { accessRequestUrl } from '@/lib/landing'
import { LANDING_BTN_RADIUS } from '@/lib/landing-radius'

import { useLocale } from './locale-provider'
import { GlowButton } from './motion-ui'
import { Reveal } from './reveal'

export function CtaSection() {
  const { t } = useLocale()

  return (
    <section className="relative overflow-hidden border-t border-border bg-background px-4 py-14 sm:px-6 sm:py-20 md:py-28">
      <div
        className="pointer-events-none absolute inset-0 opacity-40 max-md:opacity-30"
        aria-hidden
        style={{
          backgroundImage: `radial-gradient(circle at 20% 50%, rgba(252,90,49,0.25) 0%, transparent 50%),
            radial-gradient(circle at 80% 50%, rgba(252,90,49,0.15) 0%, transparent 45%)`,
        }}
      />
      <div
        className="pointer-events-none absolute -left-20 top-0 size-64 rounded-full bg-[radial-gradient(circle,rgba(252,90,49,0.22)_0%,transparent_70%)] max-md:hidden sm:size-80 sm:bg-[radial-gradient(circle,rgba(252,90,49,0.18)_0%,transparent_72%)]"
        aria-hidden
      />

      <Reveal className="relative mx-auto max-w-[720px] text-center">
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl md:text-4xl">
          {t.cta.title}
        </h2>
        <p className="mt-3 text-base text-muted-foreground sm:mt-4 sm:text-lg">{t.cta.subtitle}</p>
        <div className="mt-8 flex flex-col items-center gap-2.5 sm:mt-10 sm:flex-row sm:justify-center sm:gap-4">
          <GlowButton href={accessRequestUrl()}>{t.cta.primary}</GlowButton>
          <a
            href="mailto:contact@afterlead.io"
            className={`flex h-11 w-full max-w-xs min-h-11 items-center justify-center ${LANDING_BTN_RADIUS} border border-border px-6 text-sm font-semibold text-foreground transition-colors duration-300 hover:border-brand/50 hover:bg-[var(--card-hover)] sm:inline-flex sm:w-auto sm:max-w-none sm:min-w-[200px]`}
          >
            {t.cta.secondary}
          </a>
        </div>
      </Reveal>
    </section>
  )
}
