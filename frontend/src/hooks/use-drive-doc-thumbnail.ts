import { useEffect, useState } from 'react'

import { getAuthenticatedDriveFileBlobUrl, peekDriveFileBlobUrl } from '@/lib/drive-authenticated-media'
import { peekDriveDocThumbnail, renderDriveDocThumbnail } from '@/lib/drive-doc-thumbnail'
import type { DriveFile } from '@/lib/drive-storage'

type Options = {
  enabled?: boolean
}

export function useDriveDocThumbnail(
  file: DriveFile | null,
  token: string | null | undefined,
  options?: Options,
) {
  const enabled = options?.enabled !== false && Boolean(file && token)
  const [html, setHtml] = useState<string | null>(() =>
    file ? peekDriveDocThumbnail(file.id) : null,
  )
  const [loading, setLoading] = useState(enabled && !html)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!enabled || !file || !token) {
      setLoading(false)
      return
    }

    const cached = peekDriveDocThumbnail(file.id)
    if (cached) {
      setHtml(cached)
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
        const content = await renderDriveDocThumbnail(file.id, blobUrl)
        if (!cancelled) {
          setHtml(content)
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

  return { html, loading, error }
}
