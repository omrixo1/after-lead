import { useEffect, useState, type ReactNode } from 'react'

import { usableLogoUrl } from '@afterlead/shared'

/** Renders a logo image; on error or invalid URL, shows `fallback` (never a broken-image icon). */
export function LogoImg({
  src,
  alt = '',
  className,
  fallback,
}: {
  src?: string | null
  alt?: string
  className?: string
  fallback: ReactNode
}) {
  const url = usableLogoUrl(src)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setFailed(false)
  }, [url])
  if (!url || failed) return <>{fallback}</>
  return <img src={url} alt={alt} className={className} onError={() => setFailed(true)} />
}
