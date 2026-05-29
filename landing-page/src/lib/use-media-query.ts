'use client'

import { useSyncExternalStore } from 'react'

function subscribe(query: string, onChange: () => void) {
  const mq = window.matchMedia(query)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

function getSnapshot(query: string) {
  return window.matchMedia(query).matches
}

/** SSR : traiter comme mobile pour un hero statique visible sans JS. */
function getServerSnapshot() {
  return true
}

export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (onChange) => subscribe(query, onChange),
    () => getSnapshot(query),
    getServerSnapshot,
  )
}
