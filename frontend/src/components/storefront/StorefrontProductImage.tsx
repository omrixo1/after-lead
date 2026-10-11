import { useEffect, useState } from 'react'

import { getStoredToken } from '@/auth/token-storage'
import {
  getAuthenticatedStorefrontImageSrc,
  peekStorefrontImageSrc,
} from '@/lib/storefront-authenticated-media'

type Props = {
  src: string
  alt?: string
  className?: string
}

export function StorefrontProductImage({ src, alt = '', className }: Props) {
  const [displaySrc, setDisplaySrc] = useState<string | null>(() => peekStorefrontImageSrc(src))
  const token = getStoredToken()

  useEffect(() => {
    const cached = peekStorefrontImageSrc(src)
    if (cached) {
      setDisplaySrc(cached)
      return
    }

    let cancelled = false
    void (async () => {
      try {
        const url = await getAuthenticatedStorefrontImageSrc(src, token)
        if (!cancelled) setDisplaySrc(url)
      } catch {
        if (!cancelled) setDisplaySrc(null)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [src, token])

  if (!displaySrc) return null

  return <img src={displaySrc} alt={alt} className={className} />
}
