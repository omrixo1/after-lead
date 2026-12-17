// i18n-ignore-file — matchMedia query strings only, never rendered as UI copy.
import { useEffect, useState } from 'react'

declare global {
  interface Window {
    /** Screenshot / QA: force max-width breakpoints as if the viewport were this wide. */
    __AL_FORCE_VW?: number
  }
}

function forcedMaxWidthMatch(query: string): boolean | null {
  if (typeof window === 'undefined' || window.__AL_FORCE_VW == null) return null
  const m = /max-width:\s*(\d+)px/.exec(query)
  if (!m) return null
  return window.__AL_FORCE_VW <= Number(m[1])
}

function useMatchMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => {
    if (typeof window === 'undefined') return false
    return forcedMaxWidthMatch(query) ?? window.matchMedia(query).matches
  })
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = () => setMatches(forcedMaxWidthMatch(query) ?? mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    window.addEventListener('al-force-vw', onChange)
    return () => {
      mq.removeEventListener('change', onChange)
      window.removeEventListener('al-force-vw', onChange)
    }
  }, [query])
  return matches
}

/** Below Tailwind `lg` (≤1023 px): tablet + phone. */
export function useBelowLg() {
  return useMatchMedia('(max-width: 1023px)')
}

/** Below Tailwind `md` (≤767 px): phone only. */
export function useBelowMd() {
  return useMatchMedia('(max-width: 767px)')
}

/** Below 900 px: analytics table secondary columns → drawer. */
export function useBelow900() {
  return useMatchMedia('(max-width: 899px)')
}

/**
 * Strictly below 1280 px: orders list hides Gouvernorat (shown in the row drawer).
 * At 1280–1600 the gov column stays (max 110 px); phone nests under the client name.
 */
export function useBelow1280() {
  return useMatchMedia('(max-width: 1279px)')
}

/** At / below 1600 px: orders list nests Tél. under the client name (no separate column). */
export function useAtMost1600() {
  return useMatchMedia('(max-width: 1600px)')
}

export type ShellLayoutMode = 'desktop' | 'tablet' | 'phone'

export function useShellLayoutMode(): ShellLayoutMode {
  const belowLg = useBelowLg()
  const belowMd = useBelowMd()
  if (belowMd) return 'phone'
  if (belowLg) return 'tablet'
  return 'desktop'
}
