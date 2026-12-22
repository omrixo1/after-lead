import { useEffect, useState, type ReactNode } from 'react'

import { usableLogoUrl } from '@afterlead/shared'

/** Renders a logo image; on error or invalid URL, shows `fallback` (never a broken-image icon). */
export function LogoImg({
  src,
  alt = '',
  className,
  width,
  height,
  fallback,
}: {
  src?: string | null
  alt?: string
  className?: string
  width?: number
  height?: number
  fallback: ReactNode
}) {
  const url = usableLogoUrl(src)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setFailed(false)
  }, [url])
  if (!url || failed) return <>{fallback}</>
  return (
    <img
      src={url}
      alt={alt}
      width={width}
      height={height}
      className={className}
      onError={() => setFailed(true)}
    />
  )
}
