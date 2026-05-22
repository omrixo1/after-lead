import { useEffect, useState } from 'react'

import { getAuthenticatedDriveFileBlobUrl, peekDriveFileBlobUrl } from '@/lib/drive-authenticated-media'
import { peekDrivePdfThumbnail, renderDrivePdfThumbnail } from '@/lib/drive-pdf-thumbnail'
import type { DriveFile } from '@/lib/drive-storage'

type Options = {
  enabled?: boolean
}

export function useDrivePdfThumbnail(
  file: DriveFile | null,
  token: string | null | undefined,
  options?: Options,
) {
  const enabled = options?.enabled !== false && Boolean(file && token)
  const [thumbUrl, setThumbUrl] = useState<string | null>(() =>
    file ? peekDrivePdfThumbnail(file.id) : null,
  )
  const [loading, setLoading] = useState(enabled && !thumbUrl)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!enabled || !file || !token) {
      setLoading(false)
      return
    }

    const cached = peekDrivePdfThumbnail(file.id)
    if (cached) {
      setThumbUrl(cached)
      setLoading(false)
      setError(null)
      return
    }

    let cancelled = false
    setLoading(true)
    setError(null)

    void (async () => {
      try {
        const blobUrl =
          peekDriveFileBlobUrl(file.id) ??
          (await getAuthenticatedDriveFileBlobUrl(file, token))
        const dataUrl = await renderDrivePdfThumbnail(file.id, blobUrl)
        if (!cancelled) {
          setThumbUrl(dataUrl)
          setLoading(false)
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Vignette indisponible')
          setLoading(false)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [enabled, file?.id, file?.url, token])

  return { thumbUrl, loading, error }
}
