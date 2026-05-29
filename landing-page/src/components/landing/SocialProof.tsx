'use client'

import { useReducedMotion } from 'framer-motion'

import { ScrollReveal } from './motion-ui'

const brands = ['Boomix Drops', 'Brandaura', 'COD Maghreb', 'NovaShop', 'Atlas Commerce', 'MENA Scale']

export function SocialProof() {
  const reduceMotion = useReducedMotion()
  const marqueeBrands = [...brands, ...brands]

  return (
    <ScrollReveal>
      <section className="overflow-hidden border-y border-border bg-background py-8 sm:py-12 md:py-16">
        <div className="relative">
          <div
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-[var(--marquee-fade)] to-transparent sm:w-24"
            aria-hidden
          />
          <div
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-[var(--marquee-fade)] to-transparent sm:w-24"
            aria-hidden
          />

          {reduceMotion ? (
            <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-6 px-4">
              {brands.map((name) => (
                <span
                  key={name}
                  className="text-sm font-semibold tracking-wide text-muted-foreground sm:text-base"
                >
                  {name}
                </span>
              ))}
            </div>
          ) : (
            <div className="flex w-max marquee-track">
              {marqueeBrands.map((name, i) => (
                <span
                  key={`${name}-${i}`}
                  className="mx-8 shrink-0 text-sm font-semibold tracking-wide text-muted-foreground sm:mx-12 sm:text-base"
                >
                  {name}
                </span>
              ))}
            </div>
          )}
        </div>
      </section>
    </ScrollReveal>
  )
}
