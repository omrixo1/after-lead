'use client'

import {
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'framer-motion'
import { useRef } from 'react'

import { fadeUpBlur, staggerContainer } from '@/lib/motion'
import { APP_LOGIN_URL } from '@/lib/landing'
import { useMediaQuery } from '@/lib/use-media-query'

import { useLocale } from './locale-provider'
import { GlowButton } from './motion-ui'
import { DashboardMockup } from './hero-dashboard-mockup'

const heroCopyClass =
  'relative z-10 mx-auto max-w-4xl px-1 text-center font-sans sm:px-0'

function HeroCopy() {
  const { t } = useLocale()

  return (
    <>
      <p className="mb-4 text-[10px] font-medium uppercase tracking-[0.2em] text-[var(--hero-badge)] font-display sm:mb-6 sm:text-xs sm:tracking-[0.24em]">
        {t.hero.badge}
      </p>
      <h1 className="text-[1.75rem] font-normal leading-[1.08] tracking-[-0.04em] text-foreground sm:text-[2.75rem] md:text-[3.5rem] lg:text-[4rem]">
        {t.hero.titleLine1}
        <br />
        <span className="font-medium text-brand">{t.hero.titleLine2}</span>
      </h1>
      <p className="mx-auto mt-4 max-w-2xl text-[15px] leading-relaxed text-[var(--hero-muted)] sm:mt-6 sm:text-lg">
        {t.hero.subtitle}
      </p>
    </>
  )
}

export function Hero() {
  const { t } = useLocale()
  const sectionRef = useRef<HTMLElement>(null)
  const reduceMotion = useReducedMotion()
  const isMobile = useMediaQuery('(max-width: 639px)')
  const enableParallax = !reduceMotion && !isMobile
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end start'],
  })
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 58,
    damping: 24,
    mass: 0.9,
    restDelta: 0.001,
  })
  const progress = enableParallax ? smoothProgress : scrollYProgress
  const mockupY = useTransform(progress, [0, 1], [0, enableParallax ? 36 : 0])
  const mockupScale = useTransform(progress, [0, 1], [1, enableParallax ? 0.95 : 1])
  const mockupRotateX = useTransform(progress, [0, 1], [0, enableParallax ? 15 : 0])

  const mockupShell = (
    <div className="h-full overflow-hidden rounded-xl border border-border bg-gradient-to-b from-foreground/[0.04] to-transparent p-0.5 shadow-[0_24px_80px_rgba(0,0,0,0.15),0_0_60px_rgba(252,90,49,0.1)] sm:rounded-2xl sm:p-1">
      <DashboardMockup />
    </div>
  )

  return (
    <section
      ref={sectionRef}
      className="relative overflow-hidden bg-background px-4 pb-16 pt-6 sm:px-6 sm:pb-24 sm:pt-10 md:pb-32 md:pt-14"
    >
      {enableParallax ? (
        <motion.div
          className="pointer-events-none absolute left-1/2 top-0 z-0 size-[min(700px,120vw)] -translate-x-1/2 rounded-full bg-brand/8 blur-[120px]"
          aria-hidden
          animate={{ scale: [1, 1.1, 1], opacity: [0.3, 0.5, 0.3] }}
          transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
        />
      ) : null}

      <div className="relative z-10 mx-auto max-w-[1200px]">
        <div className={heroCopyClass}>
          <HeroCopy />
        </div>

        <div className="relative z-10 mt-7 flex flex-col items-center gap-2.5 sm:mt-9 sm:flex-row sm:justify-center sm:gap-3">
          <GlowButton href={APP_LOGIN_URL}>{t.hero.ctaPrimary}</GlowButton>
          <GlowButton href="#showcase" variant="secondary">
            {t.hero.ctaSecondary}
          </GlowButton>
        </div>

        {enableParallax ? (
          <motion.div
            className="relative mx-auto mt-8 max-w-[980px] sm:mt-14 md:mt-20"
            variants={staggerContainer}
            initial="hidden"
            animate="show"
          >
            <motion.div
              variants={fadeUpBlur}
              className="relative mx-auto h-[320px] max-w-[980px] overflow-hidden md:h-[460px] md:[perspective:1600px]"
            >
              <motion.div
                style={{ y: mockupY, scale: mockupScale, rotateX: mockupRotateX }}
                className="h-full origin-center will-change-transform md:[transform-style:preserve-3d]"
              >
                {mockupShell}
              </motion.div>
            </motion.div>
          </motion.div>
        ) : (
          <div className="relative mx-auto mt-8 h-[320px] max-w-[980px] overflow-hidden sm:mt-10 sm:h-[340px] md:mt-14 md:h-[400px]">
            {mockupShell}
          </div>
        )}

        <p className="relative mx-auto mt-10 max-w-2xl px-1 text-center text-[15px] leading-relaxed text-muted-foreground sm:mt-16 sm:px-0 sm:text-lg md:mt-24">
          {t.hero.footnote}
        </p>
      </div>
    </section>
  )
}
