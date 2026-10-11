'use client'

import { useState } from 'react'

import { useLocale } from './locale-provider'
import { SectionTitle, Stagger } from './motion-ui'

import './faq.css'

export function Faq() {
  const { t } = useLocale()
  const [open, setOpen] = useState<number | null>(0)

  return (
    <section id="faq" className="bg-surface px-4 py-12 sm:px-6 sm:py-16 md:py-24">
      <div className="mx-auto max-w-[720px]">
        <SectionTitle subtitle={t.faq.subtitle}>{t.faq.title}</SectionTitle>

        <Stagger as="ul" className="mt-8 divide-y divide-border sm:mt-12">
          {t.faq.items.map((item, i) => {
            const isOpen = open === i
            return (
              <li
                key={item.q}
                className={`faq-item overflow-hidden list-none${isOpen ? ' faq-item--open' : ''}`}
              >
                <button
                  type="button"
                  className="flex w-full min-h-11 items-center justify-between gap-3 py-4 text-left transition-colors duration-300 hover:text-white/90 sm:gap-4 sm:py-5"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : i)}
                >
                  <span className="pr-2 text-[15px] font-semibold leading-snug text-foreground font-display sm:text-base">
                    {item.q}
                  </span>
                  <span
                    className="faq-chevron flex size-8 shrink-0 items-center justify-center rounded-full bg-white/5 text-muted-foreground ring-1 ring-border"
                    aria-hidden
                  >
                    <svg viewBox="0 0 20 20" fill="currentColor" className="size-4">
                      <path
                        fillRule="evenodd"
                        d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                        clipRule="evenodd"
                      />
                    </svg>
                  </span>
                </button>
                <div className="faq-answer-grid">
                  <p className="pb-5 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
                </div>
              </li>
            )
          })}
        </Stagger>
      </div>
    </section>
  )
}
