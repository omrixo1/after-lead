import { useEffect, useState } from 'react'

import { useBuilderMediaContext } from '@/context/BuilderMediaContext'
import { usePublicStorefront } from '@/context/PublicStorefrontContext'
import { resolveBuilderImageDisplaySrc } from '@/lib/builder-media'
import { cn } from '@/lib/utils'

type BuilderImageProps = {
  src: string
  alt?: string
  className?: string
  mode: 'editor' | 'preview'
}

export function BuilderImage({ src, alt = '', className, mode }: BuilderImageProps) {
  const { accessToken: contextToken, storefrontHost: contextHost } = useBuilderMediaContext()
  const { storefrontHost: publicHost } = usePublicStorefront()
  const accessToken = contextToken
  const storefrontHost = contextHost ?? publicHost
  const [displaySrc, setDisplaySrc] = useState('')
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    setFailed(false)

    if (!src.trim()) {
      setDisplaySrc('')
      return
    }

    void resolveBuilderImageDisplaySrc(src, {
      mode,
      accessToken,
      storefrontHost,
    })
      .then((url) => {
        if (!cancelled) setDisplaySrc(url)
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true)
          setDisplaySrc('')
        }
      })

    return () => {
      cancelled = true
    }
  }, [src, mode, accessToken, storefrontHost])

  if (!src.trim()) return null

  if (failed) {
    return (
      <div
        className={cn(
          className,
          'flex items-center justify-center bg-muted text-xs text-muted-foreground',
        )}
        role="img"
        aria-label={alt || 'Image indisponible'}
      >
        Image indisponible
      </div>
    )
  }

  if (!displaySrc) {
    return <div className={cn(className, 'animate-pulse bg-muted/60')} aria-hidden />
  }

  return <img src={displaySrc} alt={alt} className={className} />
}
