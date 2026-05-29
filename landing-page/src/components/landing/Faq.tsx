'use client'

import { AnimatePresence, motion, useInView, useReducedMotion } from 'framer-motion'
import { useRef, useState } from 'react'

import { EASE_OUT_EXPO, fadeUp, revealTransition, staggerContainer, viewportOnce } from '@/lib/motion'

import { useLocale } from './locale-provider'
import { SectionTitle } from './motion-ui'

export function Faq() {
  const { t } = useLocale()
  const [open, setOpen] = useState<number | null>(0)
  const ref = useRef(null)
  const inView = useInView(ref, viewportOnce)
  const reduceMotion = useReducedMotion()

  return (
    <section id="tarifs" className="bg-surface px-4 py-12 sm:px-6 sm:py-16 md:py-24">
      <div ref={ref} className="mx-auto max-w-[720px]">
        <SectionTitle subtitle={t.faq.subtitle}>{t.faq.title}</SectionTitle>

        <motion.ul
          className="mt-8 divide-y divide-border sm:mt-12"
          variants={staggerContainer}
          initial="hidden"
          animate={inView ? 'show' : 'hidden'}
        >
          {t.faq.items.map((item, i) => {
            const isOpen = open === i
            return (
              <motion.li
                key={item.q}
                variants={fadeUp}
                layout={!reduceMotion}
                className="overflow-hidden"
              >
                <motion.button
                  type="button"
                  className="flex w-full min-h-11 items-center justify-between gap-3 py-4 text-left transition-colors duration-300 hover:text-white/90 sm:gap-4 sm:py-5"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : i)}
                >
                  <span className="pr-2 text-[15px] font-semibold leading-snug text-foreground font-display sm:text-base">
                    {item.q}
                  </span>
                  <motion.span
                    animate={{ rotate: isOpen ? 180 : 0 }}
                    transition={revealTransition}
                    className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/5 text-muted-foreground ring-1 ring-border"
                    aria-hidden
                  >
                    <svg viewBox="0 0 20 20" fill="currentColor" className="size-4">
                      <path
                        fillRule="evenodd"
                        d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                        clipRule="evenodd"
                      />
                    </svg>
                  </motion.span>
                </motion.button>
                <AnimatePresence initial={false}>
                  {isOpen ? (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
                      className="overflow-hidden"
                    >
                      <motion.p
                        initial={reduceMotion ? false : { y: -6, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        transition={{ delay: 0.04, duration: 0.5, ease: EASE_OUT_EXPO }}
                        className="pb-5 text-sm leading-relaxed text-muted-foreground"
                      >
                        {item.a}
                      </motion.p>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </motion.li>
            )
          })}
        </motion.ul>
      </div>
    </section>
  )
}
