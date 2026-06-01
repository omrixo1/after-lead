'use client'

import {
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from 'framer-motion'
import type { RefObject } from 'react'

type ScrollOffset = NonNullable<Parameters<typeof useScroll>[0]>['offset']

export const SCROLL_PARALLAX_OFFSET: ScrollOffset = ['start end', 'end start']

export function useScrollParallax(
  target: RefObject<HTMLElement | null>,
  outputRange: [number, number] = [24, -24],
  offset: ScrollOffset = SCROLL_PARALLAX_OFFSET,
): MotionValue<number> {
  const reduceMotion = useReducedMotion()
  const { scrollYProgress } = useScroll({ target, offset })
  return useTransform(scrollYProgress, [0, 1], reduceMotion ? [0, 0] : outputRange)
}
