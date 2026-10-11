import { useEffect, useRef, useState } from 'react'

import { fetchAuthenticatedDriveFileBuffer } from '@/lib/drive-authenticated-media'
import {
  markDrivePptxThumbnailReady,
  peekDrivePptxThumbnailReady,
} from '@/lib/drive-pptx-thumbnail'
import type { DriveFile } from '@/lib/drive-storage'
import { cn } from '@/lib/utils'

import './drive-pptx-card-thumbnail.css'

type PptxPreviewer = {
  preview: (buffer: ArrayBuffer) => Promise<unknown>
  destroy: () => void
}

type DrivePptxCardThumbnailProps = {
  file: DriveFile
  token: string
  onError?: () => void
}

const CARD_RENDER_WIDTH = 480
const CARD_RENDER_HEIGHT = 270

export function DrivePptxCardThumbnail({ file, token, onError }: DrivePptxCardThumbnailProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<PptxPreviewer | null>(null)
  const [ready, setReady] = useState(() => peekDrivePptxThumbnailReady(file.id))
  const [loading, setLoading] = useState(!peekDrivePptxThumbnailReady(file.id))

  useEffect(() => {
    const el = containerRef.current
    if (!el || !token) return

    let cancelled = false
    el.innerHTML = ''
    viewerRef.current?.destroy()
    viewerRef.current = null
    setReady(peekDrivePptxThumbnailReady(file.id))
    setLoading(!peekDrivePptxThumbnailReady(file.id))

    void (async () => {
      try {
        const lower = file.name.toLowerCase()
        if (lower.endsWith('.ppt') && !lower.endsWith('.pptx')) {
          throw new Error('Format .ppt non pris en charge')
        }

        const { init } = await import('pptx-preview')
        if (cancelled) return

        const viewer = init(el, {
          width: CARD_RENDER_WIDTH,
          height: CARD_RENDER_HEIGHT,
          mode: 'slide',
        }) as PptxPreviewer
        viewerRef.current = viewer

        const buffer = await fetchAuthenticatedDriveFileBuffer(file, token)
        if (cancelled) return

        await viewer.preview(buffer)
        if (cancelled) return

        markDrivePptxThumbnailReady(file.id)
        setReady(true)
        setLoading(false)
      } catch {
        if (!cancelled) {
          setLoading(false)
          onError?.()
        }
      }
    })()

    return () => {
      cancelled = true
      viewerRef.current?.destroy()
      viewerRef.current = null
      if (containerRef.current) containerRef.current.innerHTML = ''
    }
  }, [file.id, file.name, file.url, token, onError])

  return (
    <div className="absolute inset-0 overflow-hidden bg-[#F8F9FA] dark:bg-muted/40">
      {loading ? (
        <div className="absolute inset-0 animate-pulse bg-[#ECEEF2]/80 dark:bg-muted/80" aria-hidden />
      ) : null}

      <div
        className={cn(
          'drive-pptx-card-thumb pointer-events-none absolute inset-0 flex items-start justify-center overflow-hidden',
          !ready && 'opacity-0',
        )}
      >
        <div
          ref={containerRef}
          className="origin-top scale-[0.44] sm:scale-[0.46]"
          style={{ width: CARD_RENDER_WIDTH, height: CARD_RENDER_HEIGHT }}
        />
      </div>

      {ready ? (
        <span
          className="pointer-events-none absolute bottom-2 left-2 rounded px-1.5 py-0.5 text-[10px] font-bold leading-none tracking-wide text-white"
          style={{ backgroundColor: '#D24726' }}
          aria-hidden
        >
          PPTX
        </span>
      ) : null}
    </div>
  )
}
