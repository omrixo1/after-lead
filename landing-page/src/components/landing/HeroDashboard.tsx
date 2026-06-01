'use client'

import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'framer-motion'
import { type RefObject } from 'react'

import { fadeUpBlur, staggerContainer } from '@/lib/motion'
import { useMediaQuery } from '@/lib/use-media-query'

import { DashboardMockup } from './hero-dashboard-mockup'
import { useLocale } from './locale-provider'

type HeroDashboardPanelProps = {
  scrollTargetRef: RefObject<HTMLElement | null>
}

export function HeroDashboardPanel({ scrollTargetRef }: HeroDashboardPanelProps) {
  const { t } = useLocale()
  const reduceMotion = useReducedMotion()
  const isMobile = useMediaQuery('(max-width: 639px)')
  const enableMotion = !reduceMotion

  const { scrollYProgress } = useScroll({
    target: scrollTargetRef,
    offset: ['start end', 'end start'],
  })

  const mockupY = useTransform(
    scrollYProgress,
    [0, 1],
    enableMotion ? (isMobile ? [20, -8] : [24, -12]) : [0, 0],
  )
  const mockupScale = useTransform(
    scrollYProgress,
    [0, 0.5, 1],
    enableMotion ? (isMobile ? [0.94, 1, 0.99] : [0.96, 1, 0.98]) : [1, 1, 1],
  )
  const mockupRotateX = useTransform(
    scrollYProgress,
    [0, 1],
    enableMotion ? (isMobile ? [14, 2] : [8, 0]) : [0, 0],
  )

  const mockupFrame = (
    <div className="pointer-events-none relative h-full overflow-hidden rounded-xl border border-border/70 bg-gradient-to-b from-foreground/[0.03] to-transparent p-0.5 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_12px_32px_-12px_rgba(15,23,42,0.12)] ring-1 ring-foreground/[0.04] dark:shadow-[0_1px_2px_rgba(0,0,0,0.3),0_16px_40px_-12px_rgba(0,0,0,0.5)] sm:rounded-2xl sm:p-1">
      <DashboardMockup />
    </div>
  )

  const mockupShell = (
    <div className="pointer-events-none relative h-full">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-[6%] -bottom-5 h-10 rounded-[100%] bg-[radial-gradient(ellipse_at_center,rgba(15,23,42,0.14)_0%,transparent_72%)] blur-2xl dark:bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.55)_0%,transparent_72%)] sm:-bottom-6 sm:h-14 sm:blur-3xl"
      />
      {mockupFrame}
    </div>
  )

  const mockupHeights =
    'relative h-[min(52vw,240px)] min-h-[200px] sm:h-[340px] md:h-[460px]'

  if (!enableMotion) {
    return (
      <>
        <div className="pointer-events-none relative mx-auto max-w-[980px]">
          <div className={mockupHeights}>{mockupShell}</div>
        </div>
        <p className="relative mx-auto mt-8 max-w-[22rem] px-2 text-center text-[13px] leading-[1.55] text-muted-foreground sm:mt-14 sm:max-w-2xl sm:px-0 sm:text-lg md:mt-16">
          {t.hero.footnote}
        </p>
      </>
    )
  }

  return (
    <>
      <motion.div
        className="pointer-events-none relative mx-auto max-w-[980px]"
        variants={staggerContainer}
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, margin: '-80px' }}
      >
        <motion.div
          variants={fadeUpBlur}
          className="pointer-events-none relative mx-auto max-w-[980px] [perspective:900px] sm:[perspective:1200px] md:[perspective:1600px]"
        >
          <motion.div
            style={{ y: mockupY, scale: mockupScale, rotateX: mockupRotateX }}
            className={`pointer-events-none ${mockupHeights} origin-[50%_92%] will-change-transform [transform-style:preserve-3d]`}
          >
            {mockupShell}
          </motion.div>
        </motion.div>
      </motion.div>

      <p className="relative mx-auto mt-8 max-w-[22rem] px-2 text-center text-[13px] leading-[1.55] text-muted-foreground sm:mt-14 sm:max-w-2xl sm:px-0 sm:text-lg md:mt-16">
        {t.hero.footnote}
      </p>
    </>
  )
}
