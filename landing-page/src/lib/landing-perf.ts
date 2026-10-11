'use client'

import { useSyncExternalStore } from 'react'

function isSafariUA(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  return (
    /Safari/i.test(ua) &&
    !/Chrome|CriOS|Chromium|Edg|OPR|FxiOS|Android/i.test(ua)
  )
}

function isIOSUA(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
}

/** Mobile, Safari, économiseur de données ou connexion lente. */
export function isLowPowerDevice(): boolean {
  if (typeof window === 'undefined') return true
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true
  if (window.matchMedia('(max-width: 767px)').matches) return true
  if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) return true

  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } })
    .connection
  if (conn?.saveData) return true
  if (conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g') return true

  if (isIOSUA() || isSafariUA()) return true

  return false
}

/** Animations riches (mock complet, grain, parallaxe). */
export function isLandingMotionEnabled(): boolean {
  return !isLowPowerDevice()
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
  return isLowPowerDevice()
}

function getServerSnapshot() {
  return true
}

/** true = mode perf (Safari, mobile, etc.) */
export function useLowPowerMode() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}

export function useLandingMotionEnabled() {
  return useSyncExternalStore(
    subscribe,
    () => isLandingMotionEnabled(),
    () => false,
  )
}
