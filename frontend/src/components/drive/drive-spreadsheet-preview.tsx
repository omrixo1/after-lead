import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { fetchAuthenticatedDriveFileBuffer } from '@/lib/drive-authenticated-media'
import {
  DRIVE_OFFICE_PREVIEW_HTML_CLASS,
  DRIVE_OFFICE_PREVIEW_PANEL_CLASS,
} from '@/lib/drive-office-preview-styles'
import type { DriveFile } from '@/lib/drive-storage'
import { cn } from '@/lib/utils'

type DriveSpreadsheetPreviewProps = {
  file: DriveFile
  className?: string
}

export function DriveSpreadsheetPreview({ file, className }: DriveSpreadsheetPreviewProps) {
  const { token } = useAuth()
  const [html, setHtml] = useState<string | null>(null)
  const [sheetTitle, setSheetTitle] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) {
      setError('Non connecté')
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)
    setError(null)
    setHtml(null)
    setSheetTitle(null)

    void (async () => {
      try {
        const buffer = await fetchAuthenticatedDriveFileBuffer(file, token)
        if (cancelled) return

        const XLSX = await import('xlsx')
        const workbook = XLSX.read(buffer, { type: 'array' })
        const firstSheet = workbook.SheetNames[0]
        if (!firstSheet) {
          throw new Error('Feuille de calcul vide.')
        }

        const tableHtml = XLSX.utils.sheet_to_html(workbook.Sheets[firstSheet], {
          id: 'drive-sheet-preview',
          editable: false,
        })

        if (!cancelled) {
          setSheetTitle(
            workbook.SheetNames.length > 1
              ? `${firstSheet} (${workbook.SheetNames.length} feuilles)`
              : firstSheet,
          )
          setHtml(tableHtml)
          setLoading(false)
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Aperçu Excel indisponible')
          setLoading(false)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [file.id, file.url, token])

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
          {sheetTitle ? (
            <p className="mb-4 text-xs font-medium uppercase tracking-wide text-[#5f6368]">
              {sheetTitle}
            </p>
          ) : null}
          <div
            className={cn(DRIVE_OFFICE_PREVIEW_HTML_CLASS, 'overflow-x-auto')}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </article>
      ) : null}
    </div>
  )
}
