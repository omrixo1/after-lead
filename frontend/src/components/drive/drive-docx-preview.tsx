import { Loader2 } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { useDriveDocThumbnail } from '@/hooks/use-drive-doc-thumbnail'
import {
  DRIVE_OFFICE_PREVIEW_HTML_CLASS,
  DRIVE_OFFICE_PREVIEW_PANEL_CLASS,
} from '@/lib/drive-office-preview-styles'
import type { DriveFile } from '@/lib/drive-storage'
import { cn } from '@/lib/utils'

type DriveDocxPreviewProps = {
  file: DriveFile
  className?: string
}

export function DriveDocxPreview({ file, className }: DriveDocxPreviewProps) {
  const { token } = useAuth()
  const { html, loading, error } = useDriveDocThumbnail(file, token, { enabled: true })

  return (
    <div className={cn('relative w-full', className)}>
      {loading ? (
        <div
          className={cn(
            DRIVE_OFFICE_PREVIEW_PANEL_CLASS,
            'flex min-h-[320px] items-center justify-center',
          )}
          aria-busy
        >
          <Loader2 className="size-10 animate-spin text-[#5f6368]" aria-hidden />
        </div>
      ) : null}

      {error ? (
        <p className="rounded-lg bg-white/10 px-4 py-3 text-center text-sm text-red-200">
          {error}
        </p>
      ) : null}

      {html && !loading ? (
        <article className={DRIVE_OFFICE_PREVIEW_PANEL_CLASS}>
          <div
            className={DRIVE_OFFICE_PREVIEW_HTML_CLASS}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </article>
      ) : null}
    </div>
  )
}
