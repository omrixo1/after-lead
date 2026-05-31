'use client'

import {
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from 'framer-motion'
import type { RefObject } from 'react'

type ScrollOffset = NonNullable<Parameters<typeof useScroll>[0]>['offset']

export const SCROLL_REVEAL_OFFSET: ScrollOffset = ['start 0.94', 'start 0.46']
export const SCROLL_PARALLAX_OFFSET: ScrollOffset = ['start end', 'end start']

export function useSmoothScroll(
  target: RefObject<HTMLElement | null>,
  offset: ScrollOffset = SCROLL_REVEAL_OFFSET,
): MotionValue<number> {
  const { scrollYProgress } = useScroll({ target, offset })
  return scrollYProgress
}

export function useScrollReveal(
  target: RefObject<HTMLElement | null>,
  offset: ScrollOffset = SCROLL_REVEAL_OFFSET,
) {
  const reduceMotion = useReducedMotion()
  const progress = useSmoothScroll(target, offset)

  const opacity = useTransform(progress, [0, 0.35, 1], [0, 0.92, 1])
  const y = useTransform(progress, [0, 1], reduceMotion ? [0, 0] : [20, 0])
  const filter = useTransform(
    progress,
    [0, 0.45, 1],
    reduceMotion ? ['blur(0px)', 'blur(0px)', 'blur(0px)'] : ['blur(8px)', 'blur(0px)', 'blur(0px)'],
  )

  return { opacity, y, filter, progress }
}

export function useScrollParallax(
  target: RefObject<HTMLElement | null>,
  outputRange: [number, number] = [24, -24],
  offset: ScrollOffset = SCROLL_PARALLAX_OFFSET,
): MotionValue<number> {
  const reduceMotion = useReducedMotion()
  const { scrollYProgress } = useScroll({ target, offset })
  return useTransform(scrollYProgress, [0, 1], reduceMotion ? [0, 0] : outputRange)
}
