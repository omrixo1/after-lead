import { Download, FileInput, FileText, MoreVertical, Printer } from 'lucide-react'
import { useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAuth } from '@/auth/auth-context'
import {
  canExportIdeaDumpNote,
  downloadIdeaDumpNoteDoc,
  downloadIdeaDumpNotePdf,
  printIdeaDumpNote,
  type IdeaDumpExportOptions,
} from '@/lib/idea-dump-document-export'
import { ideaDumpDocumentAccept, importIdeaDumpDocument } from '@/lib/idea-dump-document-import'

type IdeaDumpDocumentMenuProps = {
  title: string
  content: string
  exportOptions?: IdeaDumpExportOptions
  onImport?: (payload: { title: string; html: string }) => void
  disabled?: boolean
  variant?: 'icon' | 'label'
}

export function IdeaDumpDocumentMenu({
  title,
  content,
  exportOptions: exportOptionsProp,
  onImport,
  disabled,
  variant = 'icon',
}: IdeaDumpDocumentMenuProps) {
  const { token } = useAuth()
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const exportOptions: IdeaDumpExportOptions = {
    authToken: token,
    ...exportOptionsProp,
  }

  const canExport = canExportIdeaDumpNote(title, content, exportOptions)

  async function runExport(label: string, task: () => void | Promise<void>) {
    if (!canExport || busy) return
    setBusy(label)
    try {
      await task()
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Export impossible'
      window.alert(message)
    } finally {
      setBusy(null)
    }
  }

  async function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !onImport) return
    setBusy('import')
    try {
      const doc = await importIdeaDumpDocument(file)
      onImport(doc)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Import impossible'
      window.alert(message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <input
        ref={fileRef}
        type="file"
        accept={ideaDumpDocumentAccept()}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => void onFileChange(e)}
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          {variant === 'label' ? (
            <Button type="button" variant="outline" size="sm" disabled={disabled || Boolean(busy)}>
              <MoreVertical className="size-4" />
              Document
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={disabled || Boolean(busy)}
              aria-label="Document : imprimer, exporter, importer"
              title="Document"
            >
              <FileText className="size-4" />
            </Button>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[12rem]">
          <DropdownMenuItem
            disabled={!canExport || Boolean(busy)}
            onClick={() => void runExport('print', () => printIdeaDumpNote(title, content, exportOptions))}
          >
            <Printer className="size-3.5" />
            Imprimer
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!canExport || Boolean(busy)}
            onClick={() => void runExport('pdf', () => downloadIdeaDumpNotePdf(title, content, exportOptions))}
          >
            <Download className="size-3.5" />
            Télécharger PDF
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!canExport || Boolean(busy)}
            onClick={() => void runExport('doc', () => downloadIdeaDumpNoteDoc(title, content, exportOptions))}
          >
            <Download className="size-3.5" />
            Télécharger .doc
          </DropdownMenuItem>
          {onImport ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={Boolean(busy)}
                onSelect={(e) => {
                  e.preventDefault()
                  fileRef.current?.click()
                }}
              >
                <FileInput className="size-3.5" />
                Importer PDF ou Word…
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
