'use client'

import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'

import { useLandingMotionEnabled } from '@/lib/landing-motion'

import { HeroMockupLite } from './hero-mockup-lite'
import { useLocale } from './locale-provider'

const DashboardMockup = dynamic(
  () => import('./hero-dashboard-mockup').then((m) => ({ default: m.DashboardMockup })),
  { loading: () => <HeroMockupLite /> },
)

export function HeroDashboardPanel() {
  const { t } = useLocale()
  const motionEnabled = useLandingMotionEnabled()
  const [loadFullMock, setLoadFullMock] = useState(false)

  useEffect(() => {
    if (!motionEnabled) return
    const run = () => setLoadFullMock(true)
    const ric = window.requestIdleCallback
    if (typeof ric === 'function') {
      const id = ric.call(window, run, { timeout: 1200 })
      return () => window.cancelIdleCallback(id)
    }
    const id = window.setTimeout(run, 400)
    return () => window.clearTimeout(id)
  }, [motionEnabled])

  const Mockup = motionEnabled && loadFullMock ? DashboardMockup : HeroMockupLite

  const mockupFrame = (
    <div className="pointer-events-none relative h-full overflow-hidden rounded-xl border border-border/70 bg-gradient-to-b from-foreground/[0.03] to-transparent p-0.5 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_12px_32px_-12px_rgba(15,23,42,0.12)] ring-1 ring-foreground/[0.04] dark:shadow-[0_1px_2px_rgba(0,0,0,0.3),0_16px_40px_-12px_rgba(0,0,0,0.5)] sm:rounded-2xl sm:p-1">
      <Mockup />
    </div>
  )

  const mockupHeights =
    'relative h-[min(52vw,240px)] min-h-[200px] sm:h-[340px] md:h-[460px]'

  return (
    <>
      <div className="pointer-events-none relative mx-auto max-w-[980px] hero-dashboard-panel">
        <div className={`pointer-events-none ${mockupHeights}`}>
          <div className="pointer-events-none relative h-full">
            <div
              aria-hidden
              className="hero-dashboard__shadow pointer-events-none absolute inset-x-[6%] -bottom-5 h-10 rounded-[100%] bg-[radial-gradient(ellipse_at_center,rgba(15,23,42,0.14)_0%,transparent_72%)] blur-2xl dark:bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.55)_0%,transparent_72%)] max-md:blur-xl sm:-bottom-6 sm:h-14 sm:blur-3xl"
            />
            {mockupFrame}
          </div>
        </div>
      </div>
      <p className="relative mx-auto mt-8 max-w-[22rem] px-2 text-center text-[13px] leading-[1.55] text-muted-foreground sm:mt-14 sm:max-w-2xl sm:px-0 sm:text-lg md:mt-16">
        {t.hero.footnote}
      </p>
    </>
  )
}
