import { useEffect, useState } from 'react'

/** SSR-safe matchMedia hook (false until mounted). */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const sync = () => setMatches(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [query])
  return matches
}

/** IndexTable secondary columns collapse below 900 px. */
export function useBelow900(): boolean {
  return useMediaQuery('(max-width: 899px)')
}

/** Wider lists (e.g. HR payroll) collapse secondary columns below 1440 px. */
export function useBelow1440(): boolean {
  return useMediaQuery('(max-width: 1439px)')
}

/** Very wide grids (HR payroll) collapse secondary columns below 1600 px. */
export function useBelow1600(): boolean {
  return useMediaQuery('(max-width: 1599px)')
}
