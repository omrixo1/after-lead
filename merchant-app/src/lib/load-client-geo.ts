import { useEffect, useState } from 'react'

import type { GeoPlace } from '@/lib/geo-api'

export type ClientGeo = {
  searchGeo: (q: string, opts?: { limit?: number; mode?: 'typed' | 'guess' }) => GeoPlace[]
  searchDelegations: (
    q: string,
    opts?: { governorate?: string | null; limit?: number },
  ) => Array<{ name: string; ar: string; governorate: string; matchedLocality: string | null }>
  guessDeliveryZone: (
    q: string,
    opts?: { governorate?: string | null },
  ) => { governorate: string; delegation: string } | null
  localitiesOf: (
    governorate: string,
    delegation: string,
  ) => ReadonlyArray<readonly [name: string, zip: string | null, ar?: string]>
}

let cached: ClientGeo | null = null
let pending: Promise<ClientGeo> | null = null

export function getClientGeoSync(): ClientGeo | null {
  return cached
}

/** Loads the Tunisian reference chunk, builds the index, and keeps it for the rest of the session. */
export function loadClientGeo(): Promise<ClientGeo> {
  if (cached) return Promise.resolve(cached)
  if (!pending) {
    pending = import('./client-geo-bundle').then(async (m) => {
      await m.prepareGeoIndex()
      cached = {
        searchGeo: m.searchGeo,
        searchDelegations: m.searchDelegations,
        guessDeliveryZone: m.guessDeliveryZone,
        localitiesOf: m.localitiesOf,
      }
      return cached
    })
  }
  return pending
}

/** Prefetch on mount; search stays a no-op until the chunk arrives (the input itself is already usable). */
export function useClientGeo(): ClientGeo | null {
  const [geo, setGeo] = useState<ClientGeo | null>(getClientGeoSync)
  useEffect(() => {
    if (geo) return
    let live = true
    void loadClientGeo().then((next) => {
      if (live) setGeo(next)
    })
    return () => {
      live = false
    }
  }, [geo])
  return geo
}
