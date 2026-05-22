import type { NodeViewProps } from '@tiptap/react'
import { NodeViewWrapper } from '@tiptap/react'
import { useEffect, useRef, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import {
  getAuthenticatedIdeaDumpMediaSrc,
  peekIdeaDumpMediaSrc,
} from '@/lib/idea-dump-authenticated-media'
import { cn } from '@/lib/utils'

const MAX_DISPLAY_WIDTH = 720

function normalizeDimensions(
  width: number | null | undefined,
  height: number | null | undefined,
  naturalWidth: number,
  naturalHeight: number,
): { width: number; height: number } | null {
  if (naturalWidth <= 0 || naturalHeight <= 0) return null
  const ratio = naturalWidth / naturalHeight

  if (width && height) {
    return { width, height }
  }

  if (width && !height) {
    return { width, height: Math.max(1, Math.round(width / ratio)) }
  }

  if (!width && height) {
    return { width: Math.max(1, Math.round(height * ratio)), height }
  }

  const displayWidth = Math.min(naturalWidth, MAX_DISPLAY_WIDTH)
  return {
    width: displayWidth,
    height: Math.max(1, Math.round(displayWidth / ratio)),
  }
}

export function IdeaDumpEditorImageView({
  node,
  selected,
  updateAttributes,
}: NodeViewProps) {
  const { token } = useAuth()
  const storedSrc = String(node.attrs.src ?? '')
  const width = node.attrs.width as number | null | undefined
  const height = node.attrs.height as number | null | undefined
  const alt = String(node.attrs.alt ?? '')

  const initialSrc = peekIdeaDumpMediaSrc(storedSrc) ?? ''
  const [displaySrc, setDisplaySrc] = useState(initialSrc)
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(!initialSrc && Boolean(storedSrc))
  const [shouldLoad, setShouldLoad] = useState(Boolean(initialSrc))
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const cached = peekIdeaDumpMediaSrc(storedSrc)
    if (cached) {
      setDisplaySrc(cached)
      setLoading(false)
      setFailed(false)
      setShouldLoad(true)
    }
  }, [storedSrc])

  useEffect(() => {
    if (shouldLoad || !storedSrc || peekIdeaDumpMediaSrc(storedSrc)) {
      setShouldLoad(true)
      return
    }
    const el = hostRef.current
    if (!el) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setShouldLoad(true)
          observer.disconnect()
        }
      },
      { rootMargin: '320px 0px', threshold: 0.01 },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [shouldLoad, storedSrc])

  useEffect(() => {
    if (!shouldLoad || !storedSrc) return

    const cached = peekIdeaDumpMediaSrc(storedSrc)
    if (cached) {
      setDisplaySrc(cached)
      setLoading(false)
      setFailed(false)
      return
    }

    let cancelled = false
    setLoading(true)
    setFailed(false)

    void (async () => {
      try {
        const resolved = await getAuthenticatedIdeaDumpMediaSrc(storedSrc, token)
        if (cancelled) return
        setDisplaySrc(resolved)
        setLoading(false)
      } catch {
        if (!cancelled) {
          setFailed(true)
          setLoading(false)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [shouldLoad, storedSrc, token])

  function applyNaturalSize(img: HTMLImageElement) {
    const next = normalizeDimensions(width, height, img.naturalWidth, img.naturalHeight)
    if (!next) return
    if (next.width === width && next.height === height) return
    updateAttributes(next)
  }

  const placeholderH = height ?? Math.round((width ?? MAX_DISPLAY_WIDTH) * 0.56)

  return (
    <NodeViewWrapper
      className={cn(
        'idea-dump-image-node my-3 block w-full max-w-full touch-pan-y',
        selected && 'ProseMirror-selectednode',
      )}
      {...(selected ? { 'data-drag-handle': '' } : {})}
    >
      <div ref={hostRef} className="min-w-0">
      {failed ? (
        <div
          className="flex min-h-[120px] max-w-full items-center justify-center rounded-lg border border-dashed border-[#D1D5DB] bg-[#F9FAFB] px-4 text-center text-sm text-[#6B7280] dark:border-border dark:bg-muted/30 dark:text-muted-foreground"
          style={{ width: width ?? MAX_DISPLAY_WIDTH }}
        >
          Impossible de charger l&apos;image
        </div>
      ) : (
        <>
          {loading ? (
            <div
              className="animate-pulse rounded-lg bg-[#ECEEF2]/90 dark:bg-muted/50"
              style={{
                width: width ?? MAX_DISPLAY_WIDTH,
                height: placeholderH,
                maxWidth: '100%',
              }}
              aria-hidden
            />
          ) : null}
          <img
            className={cn(
              'idea-dump-editor-image max-w-full',
              selected && 'idea-dump-image-hovered',
              loading && 'sr-only',
            )}
            src={displaySrc || undefined}
            alt={alt}
            width={width ?? undefined}
            height={height ?? undefined}
            decoding="async"
            loading="lazy"
            draggable={false}
            contentEditable={false}
            onLoad={(e) => {
              setLoading(false)
              applyNaturalSize(e.currentTarget)
            }}
            onError={() => setFailed(true)}
          />
        </>
      )}
      </div>
    </NodeViewWrapper>
  )
}
