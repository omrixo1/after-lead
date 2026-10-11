import { Dialog as DialogPrimitive } from 'radix-ui'
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileWarning,
  Loader2,
  Music,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { useDriveFileBlobUrl } from '@/hooks/use-drive-file-blob-url'
import { formatDriveDate, formatFileSize } from '@/lib/drive-constants'
import { downloadDriveFile } from '@/lib/drive-api'
import { DriveDocxPreview } from '@/components/drive/drive-docx-preview'
import { DrivePptxPreview } from '@/components/drive/drive-pptx-preview'
import { DriveSpreadsheetPreview } from '@/components/drive/drive-spreadsheet-preview'
import { DriveFileTypeIcon } from '@/components/drive/drive-file-type-icon'
import { driveFileCardTheme } from '@/lib/drive-file-card-theme'
import { getDriveFileBrandKind, type DriveFileBrandKind } from '@/lib/drive-file-brand'
import {
  drivePreviewKind,
  filterDrivePreviewableFiles,
  sortDriveFilesForPlayer,
  type DrivePreviewKind,
} from '@/lib/drive-preview'
import type { DriveFile } from '@/lib/drive-storage'
import { cn } from '@/lib/utils'

const IMAGE_ZOOM_STEPS = [1, 1.25, 1.5, 2, 2.5] as const

const PREVIEW_KIND_LABEL: Record<DrivePreviewKind, string> = {
  image: 'Image',
  pdf: 'PDF',
  presentation: 'Présentation',
  document: 'Document Word',
  spreadsheet: 'Feuille de calcul',
  video: 'Vidéo',
  audio: 'Audio',
  none: 'Fichier',
}

const SELF_FETCHING_PREVIEW_KINDS = new Set<DrivePreviewKind>([
  'presentation',
  'document',
  'spreadsheet',
])

type DriveFilePlayerProps = {
  file: DriveFile | null
  files: DriveFile[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onFileChange?: (file: DriveFile) => void
}

export function DriveFilePlayer({
  file,
  files,
  open,
  onOpenChange,
  onFileChange,
}: DriveFilePlayerProps) {
  const { token } = useAuth()
  const kind = file ? drivePreviewKind(file.mime, file.name) : 'none'
  const needsBlob = open && kind !== 'none' && !SELF_FETCHING_PREVIEW_KINDS.has(kind)
  const { blobUrl, loading, error } = useDriveFileBlobUrl(file, token, {
    enabled: needsBlob,
  })

  const [imageZoomIndex, setImageZoomIndex] = useState(0)
  const videoRef = useRef<HTMLVideoElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)

  const navigableFiles = useMemo(() => {
    const sorted = files.length ? sortDriveFilesForPlayer(files) : []
    const previewable = filterDrivePreviewableFiles(sorted)
    const list = previewable.length > 0 ? previewable : sorted
    if (file && !list.some((f) => f.id === file.id)) {
      return sortDriveFilesForPlayer([file, ...list])
    }
    return list
  }, [files, file])

  const navigableFilesRef = useRef(navigableFiles)
  navigableFilesRef.current = navigableFiles

  const currentIndex = useMemo(() => {
    if (!file) return -1
    return navigableFiles.findIndex((f) => f.id === file.id)
  }, [file, navigableFiles])

  const hasPrev = currentIndex > 0
  const hasNext = currentIndex >= 0 && currentIndex < navigableFiles.length - 1
  const positionLabel =
    navigableFiles.length > 1 && currentIndex >= 0
      ? `${currentIndex + 1} / ${navigableFiles.length}`
      : null

  const imageZoom = IMAGE_ZOOM_STEPS[imageZoomIndex] ?? 1

  const goTo = useCallback(
    (delta: -1 | 1) => {
      if (!onFileChange) return
      const list = navigableFilesRef.current
      if (list.length < 2) return

      let index = file ? list.findIndex((f) => f.id === file.id) : -1
      if (index < 0) index = 0

      const nextIndex = index + delta
      if (nextIndex < 0 || nextIndex >= list.length) return

      const next = list[nextIndex]
      if (next) onFileChange(next)
    },
    [file, onFileChange],
  )

  useEffect(() => {
    if (!open) return
    setImageZoomIndex(0)
  }, [open, file?.id])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onOpenChange(false)
        return
      }
      if (e.key === 'ArrowLeft' && hasPrev) {
        e.preventDefault()
        goTo(-1)
      }
      if (e.key === 'ArrowRight' && hasNext) {
        e.preventDefault()
        goTo(1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, hasPrev, hasNext, goTo, onOpenChange])

  useEffect(() => {
    if (!open || kind !== 'video') return
    const el = videoRef.current
    if (!el || !blobUrl) return
    el.load()
    void el.play().catch(() => undefined)
  }, [open, kind, blobUrl, file?.id])

  useEffect(() => {
    if (!open || kind !== 'audio') return
    const el = audioRef.current
    if (!el || !blobUrl) return
    el.load()
    void el.play().catch(() => undefined)
  }, [open, kind, blobUrl, file?.id])

  async function handleDownload() {
    if (!token || !file) return
    try {
      await downloadDriveFile(token, file)
    } catch {
      window.alert('Impossible de télécharger le fichier.')
    }
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[60] bg-[#0c0d10]" />
        <DialogPrimitive.Content
          className="fixed inset-0 z-[60] flex flex-col overflow-hidden outline-none"
          aria-describedby={undefined}
          onPointerDownOutside={(e) => e.preventDefault()}
        >
          <div
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_90%_60%_at_50%_-15%,rgba(26,115,232,0.14),transparent_55%),radial-gradient(ellipse_70%_50%_at_100%_100%,rgba(147,52,230,0.08),transparent_50%)]"
            aria-hidden
          />
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)] [background-size:48px_48px]"
            aria-hidden
          />

          <header className="relative z-10 flex shrink-0 items-center gap-2 border-b border-white/[0.08] bg-[#0c0d10]/75 px-3 py-2.5 text-white backdrop-blur-xl sm:px-4">
            <DialogPrimitive.Close asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="size-9 shrink-0 rounded-lg text-white/85 hover:bg-white/10 hover:text-white"
                aria-label="Fermer"
              >
                <X className="size-5" />
              </Button>
            </DialogPrimitive.Close>

            {file ? (
              <div
                className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06]"
                aria-hidden
              >
                <DriveFileTypeIcon
                  mime={file.mime}
                  name={file.name}
                  className="size-[18px] text-white/80"
                  strokeWidth={1.75}
                />
              </div>
            ) : null}

            <div className="min-w-0 flex-1 px-0.5">
              <div className="flex min-w-0 items-center gap-2">
                <DialogPrimitive.Title className="min-w-0 truncate text-sm font-semibold tracking-tight sm:text-[15px]">
                  {file?.name ?? 'Aperçu'}
                </DialogPrimitive.Title>
                {file ? (
                  <span className="hidden shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white/60 sm:inline">
                    {PREVIEW_KIND_LABEL[kind]}
                  </span>
                ) : null}
              </div>
              {file ? (
                <p className="truncate text-[11px] text-white/50 sm:text-xs">
                  {formatFileSize(file.sizeBytes)}
                  {positionLabel ? ` · ${positionLabel}` : null}
                  <span className="hidden sm:inline">
                    {' · '}
                    {formatDriveDate(file.updatedAt)}
                  </span>
                </p>
              ) : null}
            </div>

            {kind === 'image' && blobUrl && !loading ? (
              <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-white/10 bg-white/[0.04] p-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-8 text-white/90 hover:bg-white/10 hover:text-white disabled:opacity-40"
                  aria-label="Zoom arrière"
                  disabled={imageZoomIndex <= 0}
                  onClick={() => setImageZoomIndex((i) => Math.max(0, i - 1))}
                >
                  <ZoomOut className="size-4" />
                </Button>
                <span className="min-w-[3.25rem] text-center text-[11px] tabular-nums text-white/65">
                  {Math.round(imageZoom * 100)}%
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-8 text-white/90 hover:bg-white/10 hover:text-white disabled:opacity-40"
                  aria-label="Zoom avant"
                  disabled={imageZoomIndex >= IMAGE_ZOOM_STEPS.length - 1}
                  onClick={() =>
                    setImageZoomIndex((i) => Math.min(IMAGE_ZOOM_STEPS.length - 1, i + 1))
                  }
                >
                  <ZoomIn className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-8 text-white/90 hover:bg-white/10 hover:text-white"
                  aria-label="Réinitialiser le zoom"
                  onClick={() => setImageZoomIndex(0)}
                >
                  <RotateCcw className="size-3.5" />
                </Button>
              </div>
            ) : null}

            <Button
              type="button"
              size="sm"
              className={cn(
                'h-9 shrink-0 gap-1.5 rounded-lg border border-white/15',
                'bg-white/10 text-white shadow-sm',
                'hover:bg-white/15 hover:text-white',
              )}
              onClick={() => void handleDownload()}
              disabled={!file}
            >
              <Download className="size-4" aria-hidden />
              <span className="hidden sm:inline">Télécharger</span>
            </Button>
          </header>

          <div className="relative flex min-h-0 flex-1 items-stretch justify-center overflow-hidden">
            {navigableFiles.length > 1 ? (
              <>
                <NavButton
                  side="left"
                  disabled={!hasPrev}
                  label="Fichier précédent"
                  onActivate={() => goTo(-1)}
                />
                <NavButton
                  side="right"
                  disabled={!hasNext}
                  label="Fichier suivant"
                  onActivate={() => goTo(1)}
                />
              </>
            ) : null}

            <div
              className={cn(
                'relative z-0 flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-auto',
                'py-4 pl-[3.75rem] pr-[3.75rem] sm:py-10 sm:pl-[4.75rem] sm:pr-[4.75rem]',
              )}
            >
              <PlayerStage
                kind={kind}
                file={file}
                blobUrl={blobUrl}
                loading={loading}
                error={error}
                imageZoom={imageZoom}
                videoRef={videoRef}
                audioRef={audioRef}
                onDownload={() => void handleDownload()}
              />
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function driveFileExtension(name: string): string {
  const dot = name.lastIndexOf('.')
  if (dot <= 0 || dot === name.length - 1) return 'FICHIER'
  return name.slice(dot + 1).toUpperCase()
}

function playerAmbientClass(mime: string, brand: DriveFileBrandKind | null): string {
  if (brand === 'pdf') return 'bg-[#E5252A]/35'
  if (brand === 'zip' || brand === 'archive') return 'bg-[#F9AB00]/30'
  if (brand === 'video') return 'bg-[#9334E6]/35'
  if (brand === 'audio') return 'bg-[#E37400]/30'
  if (brand === 'document') return 'bg-[#1A73E8]/35'
  if (brand === 'spreadsheet' || brand === 'csv') return 'bg-[#188038]/30'
  if (brand === 'ppt') return 'bg-[#D24726]/35'
  if (mime.startsWith('image/')) return 'bg-[#1A73E8]/25'
  return 'bg-white/15'
}

type MetaChipProps = { children: React.ReactNode }

function MetaChip({ children }: MetaChipProps) {
  return (
    <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-white/65">
      {children}
    </span>
  )
}

type NavButtonProps = {
  side: 'left' | 'right'
  disabled: boolean
  label: string
  onActivate: () => void
}

function NavButton({ side, disabled, label, onActivate }: NavButtonProps) {
  const Icon = side === 'left' ? ChevronLeft : ChevronRight

  function handleActivate(e: { preventDefault: () => void; stopPropagation: () => void }) {
    e.preventDefault()
    e.stopPropagation()
    if (disabled) return
    onActivate()
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      disabled={disabled}
      aria-label={label}
      aria-disabled={disabled}
      onPointerDown={handleActivate}
      onClick={handleActivate}
      className={cn(
        'absolute top-1/2 z-30 size-12 -translate-y-1/2 rounded-full',
        'border border-white/15 bg-black/55 text-white shadow-lg backdrop-blur-md',
        'hover:border-white/25 hover:bg-black/70 hover:text-white',
        'pointer-events-auto touch-manipulation',
        'disabled:pointer-events-none disabled:opacity-30',
        'transition-[opacity,background-color] duration-150',
        side === 'left' ? 'left-2 sm:left-4' : 'right-2 sm:right-4',
      )}
    >
      <Icon className="size-7" strokeWidth={1.5} />
    </Button>
  )
}

type PlayerStageProps = {
  kind: DrivePreviewKind
  file: DriveFile | null
  blobUrl: string | null
  loading: boolean
  error: string | null
  imageZoom: number
  videoRef: React.RefObject<HTMLVideoElement | null>
  audioRef: React.RefObject<HTMLAudioElement | null>
  onDownload: () => void
}

type DriveFilePlayerIconOnlyProps = {
  file: DriveFile
  onDownload: () => void
}

function DriveFilePlayerIconOnly({ file, onDownload }: DriveFilePlayerIconOnlyProps) {
  const theme = driveFileCardTheme(file.mime, file.name, 'none')
  const brandKind = getDriveFileBrandKind(file.mime, file.name)
  const isBrandIcon = brandKind !== null
  const ext = driveFileExtension(file.name)
  const ambient = playerAmbientClass(file.mime, brandKind)

  return (
    <div className="relative w-full max-w-[min(420px,100%)]">
      <div
        className={cn('pointer-events-none absolute -inset-16 rounded-full blur-3xl', ambient)}
        aria-hidden
      />

      <article
        className={cn(
          'relative overflow-hidden rounded-2xl',
          'border border-white/10 bg-gradient-to-b from-white/[0.09] to-white/[0.03]',
          'shadow-[0_24px_80px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.08)]',
          'backdrop-blur-2xl',
        )}
      >
        <div
          className="h-px w-full bg-gradient-to-r from-transparent via-white/25 to-transparent"
          aria-hidden
        />

        <div className="flex flex-col items-center px-6 pb-8 pt-9 sm:px-10 sm:pb-10 sm:pt-11">
          <div className="relative mb-7 sm:mb-8">
            <div
              className={cn(
                'absolute left-1/2 top-1/2 size-28 -translate-x-1/2 -translate-y-1/2 rounded-full blur-2xl',
                ambient,
              )}
              aria-hidden
            />
            <div
              className={cn(
                'relative flex size-[7.5rem] items-center justify-center rounded-2xl sm:size-32',
                'border border-white/12 bg-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]',
                isBrandIcon ? 'bg-white/[0.08]' : theme.iconWrapper,
              )}
            >
              <DriveFileTypeIcon
                mime={file.mime}
                name={file.name}
                className={cn(
                  isBrandIcon ? 'h-[4.5rem] w-16 sm:h-20 sm:w-[4.5rem]' : 'size-14 sm:size-16',
                  !isBrandIcon && theme.icon,
                )}
                strokeWidth={1.15}
              />
            </div>
          </div>

          <span className="mb-3 rounded-full border border-white/10 bg-white/[0.08] px-2.5 py-0.5 text-[10px] font-bold tracking-[0.14em] text-white/70">
            {ext}
          </span>

          <h2
            className="max-w-full truncate text-center text-lg font-semibold tracking-tight text-white sm:text-xl"
            title={file.name}
          >
            {file.name}
          </h2>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <MetaChip>{formatFileSize(file.sizeBytes)}</MetaChip>
            <MetaChip>{formatDriveDate(file.updatedAt)}</MetaChip>
          </div>

          <p className="mt-6 max-w-[18rem] text-center text-[13px] leading-relaxed text-white/45 sm:max-w-xs sm:text-sm">
            Ce type de fichier ne peut pas être prévisualisé dans le navigateur.
          </p>

          <Button
            type="button"
            size="lg"
            className={cn(
              'mt-8 h-11 gap-2 rounded-xl px-6',
              'border border-white/15 bg-white text-[#202124]',
              'shadow-[0_2px_12px_rgba(0,0,0,0.25)]',
              'hover:bg-white/95 hover:text-[#202124]',
            )}
            onClick={onDownload}
          >
            <Download className="size-4" aria-hidden />
            Télécharger le fichier
          </Button>
        </div>
      </article>
    </div>
  )
}

function PlayerLoadingState() {
  return (
    <div className="flex flex-col items-center gap-5" aria-busy>
      <div className="relative flex size-16 items-center justify-center">
        <span
          className="absolute inset-0 animate-ping rounded-full bg-white/10"
          style={{ animationDuration: '1.8s' }}
          aria-hidden
        />
        <span
          className="absolute inset-1 rounded-full border border-white/10"
          aria-hidden
        />
        <Loader2 className="relative size-9 animate-spin text-white/85" aria-hidden />
      </div>
      <p className="text-sm font-medium text-white/70">Chargement de l’aperçu…</p>
    </div>
  )
}

function PlayerErrorState({ message }: { message: string }) {
  return (
    <div
      className={cn(
        'flex max-w-sm flex-col items-center gap-4 rounded-2xl border border-red-400/20',
        'bg-red-500/10 px-8 py-8 text-center backdrop-blur-sm',
      )}
    >
      <div className="flex size-12 items-center justify-center rounded-full bg-red-500/15">
        <FileWarning className="size-6 text-red-300" aria-hidden />
      </div>
      <p className="text-sm leading-relaxed text-red-200/90">{message}</p>
    </div>
  )
}

function PlayerStage({
  kind,
  file,
  blobUrl,
  loading,
  error,
  imageZoom,
  videoRef,
  audioRef,
  onDownload,
}: PlayerStageProps) {
  if (kind === 'presentation' && file) {
    return <DrivePptxPreview file={file} />
  }

  if (kind === 'document' && file) {
    return <DriveDocxPreview file={file} />
  }

  if (kind === 'spreadsheet' && file) {
    return <DriveSpreadsheetPreview file={file} />
  }

  if (kind === 'none' && file) {
    return <DriveFilePlayerIconOnly file={file} onDownload={onDownload} />
  }

  if (loading) {
    return <PlayerLoadingState />
  }

  if (error) {
    return <PlayerErrorState message={error} />
  }

  if (!blobUrl || !file) {
    return <PlayerErrorState message="Aperçu indisponible pour ce fichier." />
  }

  switch (kind) {
    case 'image':
      return (
        <img
          src={blobUrl}
          alt={file.name}
          className="max-h-full max-w-full origin-center rounded-lg object-contain shadow-[0_20px_60px_rgba(0,0,0,0.5)] transition-transform duration-200 ease-out"
          style={{ transform: `scale(${imageZoom})` }}
          draggable={false}
        />
      )

    case 'pdf':
      return (
        <iframe
          title={file.name}
          src={blobUrl}
          className="h-[calc(100vh-4.75rem)] w-full max-w-[min(1200px,100%)] rounded-lg bg-white shadow-[0_20px_60px_rgba(0,0,0,0.45)]"
        />
      )

    case 'video':
      return (
        <video
          ref={videoRef}
          src={blobUrl}
          controls
          playsInline
          className="max-h-[calc(100vh-5.25rem)] max-w-full rounded-xl bg-black shadow-[0_20px_60px_rgba(0,0,0,0.55)] ring-1 ring-white/10"
          controlsList="nodownload"
        >
          <track kind="captions" />
        </video>
      )

    case 'audio':
      return (
        <article
          className={cn(
            'flex w-full max-w-md flex-col items-center gap-8 rounded-2xl px-8 py-10 sm:px-10',
            'border border-white/10 bg-gradient-to-b from-white/[0.09] to-white/[0.03]',
            'shadow-[0_24px_80px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.08)]',
            'backdrop-blur-2xl',
          )}
        >
          <div className="relative">
            <div
              className="absolute inset-0 scale-125 rounded-full bg-[#9334E6]/30 blur-2xl"
              aria-hidden
            />
            <div
              className="relative flex size-32 items-center justify-center rounded-full border border-white/10 bg-gradient-to-br from-[#1A73E8]/50 to-[#9334E6]/40 shadow-lg"
              aria-hidden
            >
              <Music className="size-14 text-white" strokeWidth={1.15} />
            </div>
          </div>
          <div className="w-full min-w-0 text-center">
            <p className="truncate text-base font-semibold text-white" title={file.name}>
              {file.name}
            </p>
            <p className="mt-1 text-xs text-white/50">{formatFileSize(file.sizeBytes)}</p>
          </div>
          <audio
            ref={audioRef}
            src={blobUrl}
            controls
            className="w-full accent-[#8AB4F8]"
            controlsList="nodownload"
          />
        </article>
      )

    default:
      return (
        <PlayerErrorState message="Aperçu non disponible pour ce type de fichier." />
      )
  }
}
