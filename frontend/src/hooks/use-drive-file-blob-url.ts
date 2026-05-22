import { useEffect, useState } from 'react'

import { getAuthenticatedDriveFileBlobUrl, peekDriveFileBlobUrl } from '@/lib/drive-authenticated-media'
import type { DriveFile } from '@/lib/drive-storage'

type Options = {
  enabled?: boolean
}

export function useDriveFileBlobUrl(
  file: DriveFile | null,
  token: string | null | undefined,
  options?: Options,
) {
  const enabled = options?.enabled !== false && Boolean(file && token)
  const [blobUrl, setBlobUrl] = useState<string | null>(() =>
    file ? peekDriveFileBlobUrl(file.id) : null,
  )
  const [loading, setLoading] = useState(enabled && !blobUrl)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!enabled || !file || !token) {
      setLoading(false)
      return
    }

    const cached = peekDriveFileBlobUrl(file.id)
    if (cached) {
      setBlobUrl(cached)
      setLoading(false)
      setError(null)
      return
    }

    let cancelled = false
    setLoading(true)
    setError(null)

    void (async () => {
      try {
        const url = await getAuthenticatedDriveFileBlobUrl(file, token)
        if (!cancelled) {
          setBlobUrl(url)
          setLoading(false)
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Aperçu indisponible')
          setLoading(false)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [enabled, file?.id, file?.url, token])

  return { blobUrl, loading, error }
}
