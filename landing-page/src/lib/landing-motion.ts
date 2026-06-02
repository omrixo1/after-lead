'use client'

import { useSyncExternalStore } from 'react'

/** Effets scroll / mock interactif : desktop uniquement, pas tactile ni reduced-motion. */
export function isLandingMotionEnabled(): boolean {
  if (typeof window === 'undefined') return false
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  if (window.matchMedia('(max-width: 767px)').matches) return false
  if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) return false
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  if (conn?.saveData) return false
  return true
}

function subscribe(onChange: () => void) {
  const queries = [
    '(prefers-reduced-motion: reduce)',
    '(max-width: 767px)',
    '(hover: none) and (pointer: coarse)',
  ]
  const mqs = queries.map((q) => window.matchMedia(q))
  const handler = () => onChange()
  for (const mq of mqs) mq.addEventListener('change', handler)
  return () => {
    for (const mq of mqs) mq.removeEventListener('change', handler)
  }
}

function getSnapshot() {
  return isLandingMotionEnabled()
}

/** SSR : false → hero statique léger, pas de parallaxe au premier paint. */
function getServerSnapshot() {
  return false
}

export function useLandingMotionEnabled() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
