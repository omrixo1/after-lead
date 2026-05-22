import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { fetchAuthenticatedDriveFileBuffer } from '@/lib/drive-authenticated-media'
import type { DriveFile } from '@/lib/drive-storage'
import { cn } from '@/lib/utils'

import './drive-pptx-preview.css'

type PptxPreviewer = {
  slideCount: number
  currentIndex: number
  preview: (buffer: ArrayBuffer) => Promise<unknown>
  renderNextSlide: () => void
  renderPreSlide: () => void
  destroy: () => void
}

type DrivePptxPreviewProps = {
  file: DriveFile
  className?: string
}

export function DrivePptxPreview({ file, className }: DrivePptxPreviewProps) {
  const { token } = useAuth()
  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<PptxPreviewer | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [slideIndex, setSlideIndex] = useState(0)
  const [slideCount, setSlideCount] = useState(0)
  const [viewMode, setViewMode] = useState<'list' | 'slide'>('list')

  useEffect(() => {
    const el = containerRef.current
    if (!el || !token) return

    let cancelled = false
    el.innerHTML = ''
    viewerRef.current?.destroy()
    viewerRef.current = null
    setLoading(true)
    setError(null)
    setSlideIndex(0)
    setSlideCount(0)

    void (async () => {
      try {
        const lower = file.name.toLowerCase()
        if (lower.endsWith('.ppt') && !lower.endsWith('.pptx')) {
          throw new Error(
            'Les fichiers .ppt (ancien format) ne peuvent pas être prévisualisés. Téléchargez le fichier ou convertissez-le en .pptx.',
          )
        }

        const { init } = await import('pptx-preview')
        if (cancelled) return

        const width = Math.min(960, el.clientWidth || 960)
        const height = Math.round((width * 9) / 16)
        const viewer = init(el, {
          width,
          ...(viewMode === 'slide' ? { height } : {}),
          mode: viewMode,
        }) as PptxPreviewer
        viewerRef.current = viewer

        const buffer = await fetchAuthenticatedDriveFileBuffer(file, token)
        if (cancelled) return

        await viewer.preview(buffer)
        if (cancelled) return

        setSlideCount(viewer.slideCount)
        setSlideIndex(viewer.currentIndex)
        setLoading(false)
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Aperçu PowerPoint indisponible')
          setLoading(false)
        }
      }
    })()

    return () => {
      cancelled = true
      viewerRef.current?.destroy()
      viewerRef.current = null
      if (containerRef.current) containerRef.current.innerHTML = ''
    }
  }, [file.id, file.name, file.url, token, viewMode])

  const goSlide = (delta: -1 | 1) => {
    const viewer = viewerRef.current
    if (!viewer || slideCount <= 1) return
    if (delta === 1) viewer.renderNextSlide()
    else viewer.renderPreSlide()
    setSlideIndex(viewer.currentIndex)
  }

  const showSlideNav = viewMode === 'slide' && slideCount > 1 && !loading && !error

  return (
    <div className={cn('relative flex w-full max-w-[min(960px,100%)] flex-col', className)}>
      {!loading && !error && slideCount > 0 ? (
        <div className="mb-3 flex flex-wrap items-center justify-center gap-2">
          <div className="inline-flex rounded-lg border border-white/15 bg-black/30 p-0.5 text-[11px]">
            <button
              type="button"
              className={cn(
                'rounded-md px-2.5 py-1 font-medium transition-colors',
                viewMode === 'list'
                  ? 'bg-white/15 text-white'
                  : 'text-white/55 hover:text-white/80',
              )}
              onClick={() => setViewMode('list')}
            >
              Toutes les diapos
            </button>
            <button
              type="button"
              className={cn(
                'rounded-md px-2.5 py-1 font-medium transition-colors',
                viewMode === 'slide'
                  ? 'bg-white/15 text-white'
                  : 'text-white/55 hover:text-white/80',
              )}
              onClick={() => setViewMode('slide')}
            >
              Une par une
            </button>
          </div>
          {viewMode === 'list' && slideCount > 1 ? (
            <span className="text-xs text-white/50">{slideCount} diapositives</span>
          ) : null}
        </div>
      ) : null}

      {showSlideNav ? (
        <div className="mb-3 flex items-center justify-center gap-3">
          <button
            type="button"
            className="flex size-9 items-center justify-center rounded-full border border-white/15 bg-black/40 text-white hover:bg-black/55"
            aria-label="Diapositive précédente"
            onClick={() => goSlide(-1)}
          >
            <ChevronLeft className="size-5" />
          </button>
          <span className="min-w-[4.5rem] text-center text-sm tabular-nums text-white/80">
            {slideIndex + 1} / {slideCount}
          </span>
          <button
            type="button"
            className="flex size-9 items-center justify-center rounded-full border border-white/15 bg-black/40 text-white hover:bg-black/55"
            aria-label="Diapositive suivante"
            onClick={() => goSlide(1)}
          >
            <ChevronRight className="size-5" />
          </button>
        </div>
      ) : null}

      {loading ? (
        <div
          className="flex min-h-[320px] items-center justify-center rounded-sm bg-[#202124]/40"
          aria-busy
        >
          <Loader2 className="size-10 animate-spin text-white/90" aria-hidden />
        </div>
      ) : null}

      {error ? (
        <p className="rounded-lg bg-white/10 px-4 py-3 text-center text-sm text-red-200">
          {error}
        </p>
      ) : null}

      <div
        ref={containerRef}
        className={cn(
          'drive-pptx-preview mx-auto w-full overflow-auto rounded-sm',
          viewMode === 'list' && 'max-h-[calc(100dvh-7.5rem)] py-1',
          viewMode === 'slide' && 'min-h-[320px]',
          loading && 'pointer-events-none min-h-[320px] opacity-0',
        )}
      />
    </div>
  )
}
