import { useEffect, useState, type DragEvent, type ReactNode } from 'react'
import { Loader2, MoreVertical, Upload } from 'lucide-react'

import {
  DriveFileContextMenu,
  DriveFileOptionsDropdown,
} from '@/components/drive/drive-file-action-menus'
import { useDriveContext } from '@/pages/drive/drive-context'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/auth/auth-context'
import { useDriveFileDrag } from '@/hooks/use-drive-file-drag'
import { useDriveDocThumbnail } from '@/hooks/use-drive-doc-thumbnail'
import { useDriveFileBlobUrl } from '@/hooks/use-drive-file-blob-url'
import { useDrivePdfThumbnail } from '@/hooks/use-drive-pdf-thumbnail'
import { formatDriveDate, formatFileSize, truncateDriveFileName } from '@/lib/drive-constants'
import { downloadDriveFile } from '@/lib/drive-api'
import { driveFileCardTheme } from '@/lib/drive-file-card-theme'
import {
  driveCardNeedsBlob,
  driveCardVisualKind,
  type DriveCardVisualKind,
} from '@/lib/drive-file-visual'
import { DriveFileBrandPlate, DriveFileTypeIcon } from '@/components/drive/drive-file-type-icon'
import { getDriveFileBrandKind } from '@/lib/drive-file-brand'
import { DrivePptxCardThumbnail } from '@/components/drive/drive-pptx-card-thumbnail'
import { isDriveDocxFile, isDrivePowerpointFile } from '@/lib/drive-file-icons'
import { drivePreviewKind } from '@/lib/drive-preview'
import type { DrivePendingUpload } from '@/lib/drive-pending-upload'
import type { DriveFile } from '@/lib/drive-storage'
import type { WorkspaceHubViewMode } from '@/lib/workspace-hub-view'
import { cn } from '@/lib/utils'

/** Hauteur carte grille — vignette + pied sans espace intermédiaire */
export const DRIVE_FILE_CARD_CLASS = 'h-[196px] w-full'
const DRIVE_FILE_CARD_FOOTER_CLASS = 'h-10 shrink-0'

const DRIVE_NEW_FILE_BUTTON_CLASS =
  'inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-dashed px-4 sm:h-11'

const DRIVE_FILE_CARD_MENU_BTN_CLASS = cn(
  'absolute right-2 top-2 z-[4] size-8 shrink-0 rounded-full p-0',
  'border border-[#DADCE0]/90 bg-white/95 text-[#5F6368] shadow-[0_1px_3px_rgba(60,64,67,0.18)]',
  'backdrop-blur-[2px]',
  'hover:border-[#C4C7CC] hover:bg-white hover:text-[#202124]',
  'focus-visible:ring-2 focus-visible:ring-[#1A73E8]/45 focus-visible:ring-offset-0',
  'data-[state=open]:border-[#C4C7CC] data-[state=open]:bg-white data-[state=open]:text-[#202124]',
  'dark:border-border/90 dark:bg-card/95 dark:hover:bg-card',
)

type DriveFileCardThumbnailProps = {
  mime: string
  name: string
  file?: DriveFile
  token?: string | null
}

function DriveFileIconFallback({
  mime,
  name,
  visual,
}: {
  mime: string
  name: string
  visual: DriveCardVisualKind
}) {
  const previewKind = drivePreviewKind(mime, name)
  const theme = driveFileCardTheme(mime, name, previewKind)
  const isExecutable = visual === 'executable'
  const brandKind = getDriveFileBrandKind(mime, name)
  const isBrandIcon = brandKind !== null

  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-3 py-2">
      <span
        className={cn(
          'flex items-center justify-center',
          isBrandIcon ? 'h-11 w-10' : isExecutable ? 'size-16 rounded-xl' : 'size-[52px] rounded-xl',
          !isBrandIcon && theme.iconWrapper,
        )}
      >
        <DriveFileTypeIcon
          mime={mime}
          name={name}
          className={cn(
            isBrandIcon ? 'h-11 w-10' : isExecutable ? 'size-9' : 'size-7',
            !isBrandIcon && theme.icon,
          )}
        />
      </span>
    </div>
  )
}

export function DriveFileCardThumbnail({ mime, name, file, token }: DriveFileCardThumbnailProps) {
  const visual = driveCardVisualKind(mime, name)
  const needsBlob = driveCardNeedsBlob(visual)
  const [mediaError, setMediaError] = useState(false)

  useEffect(() => {
    setMediaError(false)
  }, [file?.id])

  const { blobUrl, loading: blobLoading, error: blobError } = useDriveFileBlobUrl(
    file ?? null,
    token,
    { enabled: needsBlob && Boolean(file) },
  )
  const { thumbUrl: pdfThumb, loading: pdfLoading } = useDrivePdfThumbnail(file ?? null, token, {
    enabled: visual === 'pdf' && Boolean(file),
  })
  const isDocx = isDriveDocxFile(mime, name)
  const isPptx =
    visual === 'presentation' &&
    isDrivePowerpointFile(mime, name) &&
    (name.toLowerCase().endsWith('.pptx') ||
      name.toLowerCase().endsWith('.pptm') ||
      name.toLowerCase().endsWith('.ppsx'))
  const { html: docHtml, loading: docLoading } = useDriveDocThumbnail(file ?? null, token, {
    enabled: visual === 'document' && isDocx && Boolean(file),
  })
  const [pptxThumbFailed, setPptxThumbFailed] = useState(false)

  useEffect(() => {
    setPptxThumbFailed(false)
  }, [file?.id])

  const loading = blobLoading || pdfLoading || docLoading
  const fetchFailed = Boolean(blobError) || mediaError

  const showImage = visual === 'image' && blobUrl && !fetchFailed
  const showPdfThumb = visual === 'pdf' && pdfThumb && !fetchFailed
  const showVideo = visual === 'video' && blobUrl && !fetchFailed
  const showDoc = visual === 'document' && isDocx && docHtml && !fetchFailed
  const showPptx =
    isPptx && Boolean(file) && Boolean(token) && !fetchFailed && !pptxThumbFailed
  const brandKind = getDriveFileBrandKind(mime, name)

  const showBrandPlate =
    brandKind !== null &&
    !loading &&
    !showPdfThumb &&
    !showImage &&
    !showVideo &&
    !showDoc &&
    !showPptx

  const showGenericLoadingPulse =
    loading && !showBrandPlate && !showImage && !showVideo && !showDoc && !showPptx

  const showIcon =
    !showBrandPlate &&
    (visual === 'executable' ||
      visual === 'icon' ||
      (visual === 'document' && !showDoc) ||
      (visual === 'presentation' && !showPptx) ||
      fetchFailed ||
      (!loading && !showImage && !showPdfThumb && !showVideo && !showDoc && !showPptx))

  return (
    <div
      className={cn(
        'absolute inset-0 overflow-hidden',
        showImage || showPdfThumb || showVideo || showDoc || showPptx
          ? 'bg-[#E8EAED] dark:bg-muted/60'
          : 'bg-[#F8F9FA] dark:bg-muted/40',
      )}
    >
      {showGenericLoadingPulse ? (
        <div className="absolute inset-0 animate-pulse bg-[#ECEEF2]/80 dark:bg-muted/80" aria-hidden />
      ) : null}

      {showBrandPlate ? <DriveFileBrandPlate mime={mime} name={name} /> : null}

      {showImage ? (
        <img
          src={blobUrl}
          alt=""
          className="absolute inset-0 size-full object-cover"
          draggable={false}
          onError={() => setMediaError(true)}
        />
      ) : null}

      {showPdfThumb ? (
        <>
          <img
            src={pdfThumb}
            alt=""
            className="absolute inset-0 size-full object-cover object-top bg-white"
            draggable={false}
            onError={() => setMediaError(true)}
          />
          <span
            className="pointer-events-none absolute bottom-2 left-2 rounded px-1.5 py-0.5 text-[10px] font-bold leading-none tracking-wide text-white"
            style={{ backgroundColor: '#E5252A' }}
            aria-hidden
          >
            PDF
          </span>
        </>
      ) : null}

      {showVideo ? (
        <video
          src={blobUrl}
          muted
          playsInline
          preload="metadata"
          className="absolute inset-0 size-full object-cover"
          onLoadedMetadata={(e) => {
            const el = e.currentTarget
            if (el.duration > 0.15) el.currentTime = 0.1
          }}
          onError={() => setMediaError(true)}
        />
      ) : null}

      {showDoc ? (
        <div className="absolute inset-0 overflow-hidden bg-white">
          <div
            className="pointer-events-none absolute left-0 top-0 w-[340px] max-w-none origin-top-left scale-[0.42] p-4 text-[11px] leading-relaxed text-[#202124]"
            dangerouslySetInnerHTML={{ __html: docHtml }}
          />
        </div>
      ) : null}

      {showPptx && file && token ? (
        <DrivePptxCardThumbnail
          file={file}
          token={token}
          onError={() => setPptxThumbFailed(true)}
        />
      ) : null}

      {showIcon ? <DriveFileIconFallback mime={mime} name={name} visual={visual} /> : null}
    </div>
  )
}

type DriveFileCardProps = {
  file: DriveFile
  onDelete: () => void
  previewScope?: DriveFile[]
  sortHandle?: ReactNode
  className?: string
}

export function DriveFileCard({
  file,
  onDelete,
  previewScope,
  sortHandle,
  className,
}: DriveFileCardProps) {
  const { token } = useAuth()
  const { openFilePlayer } = useDriveContext()
  const fileDrag = useDriveFileDrag({ fileId: file.id, fileName: file.name })

  function handleFileDragStart(e: DragEvent<HTMLElement>) {
    if ((e.target as HTMLElement).closest('[data-drive-sort-handle]')) {
      e.preventDefault()
      return
    }
    fileDrag.onDragStart(e)
  }

  const meta = `${formatFileSize(file.sizeBytes)} · ${formatDriveDate(file.updatedAt)}`
  const displayName = truncateDriveFileName(file.name)

  async function handleDownload() {
    if (!token) return
    try {
      await downloadDriveFile(token, file)
    } catch {
      window.alert('Impossible de télécharger le fichier.')
    }
  }

  function handleCardActivate() {
    openFilePlayer(file, previewScope)
  }

  const fileActions = {
    fileName: file.name,
    onOpen: () => openFilePlayer(file, previewScope),
    onDownload: () => void handleDownload(),
    onDelete,
  }

  return (
    <DriveFileContextMenu actions={fileActions}>
    <article
      draggable={fileDrag.draggable}
      onDragStart={handleFileDragStart}
      onDragEnd={fileDrag.onDragEnd}
      className={cn(
        DRIVE_FILE_CARD_CLASS,
        'group relative flex min-w-0 flex-col overflow-hidden rounded-xl border border-[#DADCE0] bg-white',
        'shadow-[0_1px_2px_rgba(60,64,67,0.08)] transition-shadow duration-150',
        'hover:shadow-[0_1px_3px_rgba(60,64,67,0.16),0_4px_12px_rgba(60,64,67,0.08)]',
        'dark:border-border dark:bg-card',
        fileDrag.dragging && 'opacity-50 ring-2 ring-[#1A73E8]/50',
        className,
      )}
    >
      <div className="relative min-h-0 flex-1">
        {sortHandle}
        <div className="absolute inset-0 overflow-hidden rounded-t-xl">
          <DriveFileCardThumbnail mime={file.mime} name={file.name} file={file} token={token} />

          <button
            type="button"
            onClick={handleCardActivate}
            className={cn(
              'absolute inset-0 z-[1] outline-none',
              'focus-visible:ring-2 focus-visible:ring-[#1A73E8]/40 focus-visible:ring-inset',
            )}
            aria-label={`Ouvrir ${file.name}`}
          />
        </div>

        <DriveFileOptionsDropdown
          actions={fileActions}
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className={DRIVE_FILE_CARD_MENU_BTN_CLASS}
              aria-label={`Options pour ${file.name}`}
              onClick={(e) => e.stopPropagation()}
            >
              <MoreVertical className="size-4" strokeWidth={2} />
            </Button>
          }
        />
      </div>

      <footer
        className={cn(
          DRIVE_FILE_CARD_FOOTER_CLASS,
          'relative flex w-full min-w-0 max-w-full items-center overflow-hidden border-t border-[#E8EAED] bg-white px-2.5 dark:border-border dark:bg-card',
        )}
        title={`${file.name} · ${meta}`}
      >
        <p className="w-full min-w-0 truncate text-[12px] font-normal leading-none text-[#202124] dark:text-foreground">
          {displayName}
        </p>
      </footer>
    </article>
    </DriveFileContextMenu>
  )
}

type DriveUploadFileCardProps = {
  onClick: () => void
  disabled?: boolean
  title?: string
  className?: string
}

type DriveFileCardSkeletonProps = {
  pending: DrivePendingUpload
  className?: string
}

function DriveUploadProgressBar({ className }: { className?: string }) {
  return (
    <div
      className={cn('absolute inset-x-0 bottom-0 h-1 overflow-hidden bg-black/[0.06] dark:bg-white/10', className)}
      aria-hidden
    >
      <div className="drive-upload-progress-bar h-full w-1/3 rounded-full bg-[var(--brand-orange)]" />
    </div>
  )
}

function DriveUploadStatusLabel({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-[10px] font-medium text-[var(--brand-orange)]',
        className,
      )}
    >
      <Loader2 className="size-3 shrink-0 animate-spin" aria-hidden />
      Importation…
    </span>
  )
}

export function DriveFileCardSkeleton({ pending, className }: DriveFileCardSkeletonProps) {
  const previewKind = drivePreviewKind(pending.mime, pending.name)
  const theme = driveFileCardTheme(pending.mime, pending.name, previewKind)
  const brandKind = getDriveFileBrandKind(pending.mime, pending.name)

  return (
    <article
      className={cn(
        DRIVE_FILE_CARD_CLASS,
        'relative flex flex-col overflow-hidden rounded-xl border border-dashed border-[#DADCE0]/90 bg-white',
        'shadow-[0_1px_2px_rgba(60,64,67,0.06)] ring-1 ring-[var(--brand-orange)]/20',
        'dark:border-border dark:bg-card',
        className,
      )}
      aria-busy="true"
      aria-label={`Import de ${pending.name} en cours`}
    >
      <div className={cn('relative min-h-0 flex-1 overflow-hidden', theme.thumbBg)}>
        <div className="absolute inset-0 skeleton-shimmer bg-[#ECEEF2]/70 dark:bg-muted/60" aria-hidden />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-3 py-2">
          <span
            className={cn(
              'flex items-center justify-center opacity-45',
              brandKind !== null ? 'h-11 w-10' : 'size-[52px] rounded-xl',
              brandKind === null && theme.iconWrapper,
            )}
          >
            <DriveFileTypeIcon
              mime={pending.mime}
              name={pending.name}
              className={cn(
                brandKind !== null ? 'h-11 w-10' : 'size-7',
                brandKind === null && theme.icon,
              )}
            />
          </span>
        </div>
        <DriveUploadProgressBar />
      </div>
      <footer
        className={cn(
          DRIVE_FILE_CARD_FOOTER_CLASS,
          'flex w-full min-w-0 max-w-full items-center justify-between gap-2 overflow-hidden border-t border-[#E8EAED] bg-white px-2.5 dark:border-border dark:bg-card',
        )}
        title={pending.name}
      >
        <p className="min-w-0 flex-1 truncate text-[12px] leading-none text-[#202124] dark:text-foreground">
          {truncateDriveFileName(pending.name)}
        </p>
        <DriveUploadStatusLabel className="shrink-0" />
      </footer>
    </article>
  )
}

type DriveFileListRowSkeletonProps = {
  pending: DrivePendingUpload
  view: WorkspaceHubViewMode
  className?: string
}

export function DriveFileListRowSkeleton({
  pending,
  view,
  className,
}: DriveFileListRowSkeletonProps) {
  const compact = view === 'compact'
  const previewKind = drivePreviewKind(pending.mime, pending.name)
  const theme = driveFileCardTheme(pending.mime, pending.name, previewKind)

  return (
    <article
      className={cn(
        'relative flex min-w-0 items-center gap-3 overflow-hidden rounded-xl border border-dashed border-[#E8EAED]/90 bg-white',
        'ring-1 ring-[var(--brand-orange)]/15 dark:border-border dark:bg-card',
        compact ? 'px-2 py-1.5' : 'px-3 py-2',
        className,
      )}
      aria-busy="true"
      aria-label={`Import de ${pending.name} en cours`}
    >
      <div
        className={cn(
          'relative shrink-0 overflow-hidden rounded-lg skeleton-shimmer',
          theme.thumbBg,
          compact ? 'size-8' : 'size-11',
        )}
      >
        <div className="absolute inset-0 flex items-center justify-center opacity-40">
          <DriveFileTypeIcon
            mime={pending.mime}
            name={pending.name}
            className={cn(compact ? 'size-4' : 'size-5', theme.icon)}
          />
        </div>
      </div>
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            'block truncate font-medium text-[#202124] dark:text-foreground',
            compact ? 'text-[13px] leading-tight' : 'text-sm',
          )}
          title={pending.name}
        >
          {truncateDriveFileName(pending.name)}
        </span>
        <span
          className={cn(
            'mt-0.5 block truncate text-[#868C98] dark:text-muted-foreground',
            compact ? 'text-[11px]' : 'text-xs',
          )}
        >
          {formatFileSize(pending.sizeBytes)}
        </span>
      </span>
      <DriveUploadStatusLabel />
    </article>
  )
}

/** Skeleton d’import — grille ou liste selon la vue hub. */
export function DriveFileUploadSkeleton({
  pending,
  view,
  className,
}: DriveFileCardSkeletonProps & { view: WorkspaceHubViewMode }) {
  if (view === 'grid') {
    return <DriveFileCardSkeleton pending={pending} className={className} />
  }
  return <DriveFileListRowSkeleton pending={pending} view={view} className={className} />
}

export function DriveUploadFileCard({
  onClick,
  disabled,
  title,
  className,
}: DriveUploadFileCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        DRIVE_NEW_FILE_BUTTON_CLASS,
        'border-[#D1D5DB] bg-white/80 text-[#6B7280] shadow-sm',
        'transition-colors hover:border-[#9CA3AF] hover:bg-white hover:text-[#374151]',
        'disabled:cursor-not-allowed disabled:opacity-50',
        'dark:border-border dark:bg-card/50 dark:hover:bg-card dark:hover:text-foreground',
        className,
      )}
    >
      <Upload className="size-4 shrink-0 opacity-70" aria-hidden />
      <span className="text-sm font-medium">Importer</span>
    </button>
  )
}
