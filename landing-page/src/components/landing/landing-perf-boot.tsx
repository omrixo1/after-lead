'use client'

import { useLayoutEffect } from 'react'

import { isLowPowerDevice } from '@/lib/landing-perf'

/** Pose data-landing-perf sur <html> pour les règles CSS globales. */
export function LandingPerfBoot() {
  useLayoutEffect(() => {
    const root = document.documentElement
    const apply = () => {
      if (isLowPowerDevice()) {
        root.setAttribute('data-landing-perf', 'lite')
      } else {
        root.removeAttribute('data-landing-perf')
      }
    }
    apply()

    const mqs = [
      '(prefers-reduced-motion: reduce)',
      '(max-width: 767px)',
      '(hover: none) and (pointer: coarse)',
    ].map((q) => window.matchMedia(q))

    const onChange = () => apply()
    for (const mq of mqs) mq.addEventListener('change', onChange)
    return () => {
      for (const mq of mqs) mq.removeEventListener('change', onChange)
    }
  }, [])

  return null
}
