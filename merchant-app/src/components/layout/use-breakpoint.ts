// i18n-ignore-file — matchMedia query strings only, never rendered as UI copy.
import { useEffect, useState } from 'react'

function useMatchMedia(query: string): boolean {
  const [matches, setMatches] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(query).matches,
  )
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = () => setMatches(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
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

/** At / below 1280 px: orders list hides Tél. / Gouvernorat (shown in the row drawer). */
export function useBelow1280() {
  return useMatchMedia('(max-width: 1280px)')
}

export type ShellLayoutMode = 'desktop' | 'tablet' | 'phone'

export function useShellLayoutMode(): ShellLayoutMode {
  const belowLg = useBelowLg()
  const belowMd = useBelowMd()
  if (belowMd) return 'phone'
  if (belowLg) return 'tablet'
  return 'desktop'
}
