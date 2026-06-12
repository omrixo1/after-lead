import { createContext, useContext, useMemo, type ReactNode } from 'react'

import { resolveStorefrontForwardedHost } from '@/lib/public-storefront-host'

type PublicStorefrontContextValue = {
  /** Host pour `X-Forwarded-Host` (null = checkout indisponible). */
  storefrontHost: string | null
  subdomain: string | null
}

const PublicStorefrontContext = createContext<PublicStorefrontContextValue>({
  storefrontHost: null,
  subdomain: null,
})

type PublicStorefrontProviderProps = {
  children: ReactNode
  /** Sous-domaine explicite (aperçu marchand) — prioritaire sur la résolution auto. */
  subdomain?: string | null
}

export function PublicStorefrontProvider({
  children,
  subdomain,
}: PublicStorefrontProviderProps) {
  const value = useMemo((): PublicStorefrontContextValue => {
    const host = resolveStorefrontForwardedHost(subdomain)
    const sub =
      subdomain?.trim().toLowerCase() ??
      (host ? host.split(':')[0]?.replace(/\.localhost$/, '') ?? null : null)
    return { storefrontHost: host, subdomain: sub }
  }, [subdomain])

  return (
    <PublicStorefrontContext.Provider value={value}>
      {children}
    </PublicStorefrontContext.Provider>
  )
}

export function usePublicStorefront(): PublicStorefrontContextValue {
  return useContext(PublicStorefrontContext)
}
