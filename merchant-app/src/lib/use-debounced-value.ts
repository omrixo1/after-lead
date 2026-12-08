import { useEffect, useState } from 'react'

/** Default debounce for search dropdowns (150 ms). */
export const SEARCH_DEBOUNCE_MS = 150

export function useDebouncedValue<T>(value: T, ms = SEARCH_DEBOUNCE_MS): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), ms)
    return () => window.clearTimeout(id)
  }, [value, ms])
  return debounced
}
