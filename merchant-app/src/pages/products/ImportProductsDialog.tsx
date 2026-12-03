import { useMemo, useState } from 'react'
import { Upload } from 'lucide-react'

import {
  Dropzone,
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldHelp,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
  type DropzoneValue,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { apiMessageText } from '@/lib/api-text'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  importProductsCatalog,
  type ImportProductRow,
  type ImportProductsReport,
} from '@/lib/inventory-api'
import { px } from '@/pages/products/products-shared'
import { IMPORT_COLUMN_ALIASES as ALIASES } from '@/pages/products/import-column-aliases'

import type { ImportFieldKey as FieldKey } from '@/pages/products/import-column-aliases'

const FIELDS: FieldKey[] = ['title', 'variant', 'sku', 'barcode', 'price', 'cost', 'category', 'stock']
const NONE = '-1'
const MAX_BYTES = 8 * 1024 * 1024

const FIELD_LABEL: Record<FieldKey, MessageKey> = {
  title: 'products.import.field.title',
  variant: 'products.import.field.variant',
  sku: 'products.import.field.sku',
  barcode: 'products.import.field.barcode',
  price: 'products.import.field.price',
  cost: 'products.import.field.cost',
  category: 'products.import.field.category',
  stock: 'products.import.field.stock',
}

function guessMapping(headers: string[]): Record<FieldKey, number> {
  const normalized = headers.map((h) => h.trim().toLowerCase())
  const mapping = {} as Record<FieldKey, number>
  for (const field of FIELDS) {
    const idx = normalized.findIndex((h) => ALIASES[field].some((a) => h === a || h.includes(a)))
    mapping[field] = idx
  }
  return mapping
}

export function ImportProductsDialog({
  open,
  onOpenChange,
  token,
  onDone,
  onError,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  token: string | null
  onDone: () => void
  onError: (message: string) => void
}) {
  const { t, locale } = useI18n()
  const [file, setFile] = useState<DropzoneValue | null>(null)
  const [fileName, setFileName] = useState('')
  const [headers, setHeaders] = useState<string[]>([])
  const [rawRows, setRawRows] = useState<string[][]>([])
  const [mapping, setMapping] = useState<Record<FieldKey, number> | null>(null)
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState<ImportProductsReport | null>(null)
  const [parseError, setParseError] = useState<string | null>(null)

  function clearFile() {
    setFile(null)
    setFileName('')
    setHeaders([])
    setRawRows([])
    setMapping(null)
    setReport(null)
    setParseError(null)
  }

  async function handleFile(next: File) {
    setParseError(null)
    setReport(null)
    try {
      const XLSX = await import('xlsx')
      const buf = await next.arrayBuffer()
      const wb = XLSX.read(buf, { type: 'array' })
      const ws = wb.Sheets[wb.SheetNames[0]!]
      if (!ws) throw new Error(t('products.import.parseError'))
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' })
      const [head, ...rest] = matrix
      const hdrs = (head ?? []).map((c) => String(c ?? ''))
      const rows = rest
        .filter((r) => r.some((c) => String(c ?? '').trim().length > 0))
        .map((r) => hdrs.map((_, i) => String(r[i] ?? '')))
      setFileName(next.name)
      setHeaders(hdrs)
      setRawRows(rows)
      setMapping(guessMapping(hdrs))
    } catch {
      setParseError(t('products.import.parseError'))
      setHeaders([])
      setRawRows([])
      setMapping(null)
    }
  }

  function onDrop(next: DropzoneValue | null) {
    if (!next) {
      clearFile()
      return
    }
    setFile(next)
    if (next.kind === 'url') {
      setParseError(t('products.import.fileOnly'))
      setHeaders([])
      setRawRows([])
      setMapping(null)
      return
    }
    void handleFile(next.file)
  }

  const mappedRows = useMemo<ImportProductRow[]>(() => {
    if (!mapping) return []
    const cell = (row: string[], field: FieldKey) => {
      const idx = mapping[field]
      return idx >= 0 ? (row[idx] ?? '').trim() : ''
    }
    return rawRows.map((row) => ({
      title: cell(row, 'title') || undefined,
      variant: cell(row, 'variant') || undefined,
      sku: cell(row, 'sku') || undefined,
      barcode: cell(row, 'barcode') || undefined,
      price: cell(row, 'price') || undefined,
      cost: cell(row, 'cost') || undefined,
      category: cell(row, 'category') || undefined,
      stock: cell(row, 'stock') || undefined,
    }))
  }, [rawRows, mapping])

  async function runImport() {
    if (!token || !mapping || mapping.sku < 0) return
    setBusy(true)
    try {
      const res = await importProductsCatalog(token, mappedRows)
      setReport(res)
      onDone()
    } catch (e) {
      onError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  const hint = fileName
    ? `${fileName}${rawRows.length ? ` · ${t('products.import.rowsCount', { count: rawRows.length })}` : ''}`
    : t('products.import.noFile')

  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent size="lg">
        <ModalHeader
          icon={<Upload className="size-4" strokeWidth={2} />}
          title={t('products.import.title')}
          onClose={() => onOpenChange(false)}
        />
        <ModalBody>
          <p className="text-[13px] leading-relaxed text-neutral-500">{t('products.import.lead')}</p>
          <Dropzone
            value={file}
            onChange={onDrop}
            accept=".csv,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            maxBytes={MAX_BYTES}
            title={t('products.import.dropTitle')}
            hint={t('products.import.dropHint')}
            pasteUrlLabel={t('products.import.dropUrl')}
            disabled={busy}
            error={parseError}
          />

          {mapping ? (
            <>
              <div>
                <h3 className="mb-2 text-[13px] font-semibold text-neutral-900 dark:text-neutral-50">
                  {t('products.import.mappingTitle')}
                </h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {FIELDS.map((field) => (
                    <div key={field} className="min-w-0">
                      <ModalFieldLabel>{t(FIELD_LABEL[field])}</ModalFieldLabel>
                      <Select
                        value={String(mapping[field])}
                        onValueChange={(v) =>
                          setMapping((m) => (m ? { ...m, [field]: Number(v) } : m))
                        }
                      >
                        <SelectTrigger className="h-9 w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NONE}>{t('products.import.field.none')}</SelectItem>
                          {headers.map((h, i) => (
                            <SelectItem key={i} value={String(i)}>
                              {h || `#${i + 1}`}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
                {mapping.sku < 0 ? (
                  <ModalFieldHelp error>{t('products.import.skuRequired')}</ModalFieldHelp>
                ) : null}
              </div>

              <div>
                <h3 className="mb-2 text-[13px] font-semibold text-neutral-900 dark:text-neutral-50">
                  {t('products.import.previewTitle')}
                </h3>
                <div className="overflow-auto rounded-lg border border-neutral-200 dark:border-neutral-700">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-neutral-50 dark:bg-neutral-800/60">
                        {FIELDS.filter((f) => mapping[f] >= 0).map((f) => (
                          <th key={f} className={px.th}>
                            {t(FIELD_LABEL[f])}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {mappedRows.slice(0, 10).map((row, i) => (
                        <tr key={i} className={px.row}>
                          {FIELDS.filter((f) => mapping[f] >= 0).map((f) => (
                            <td key={f} className={px.td}>
                              {String(row[f] ?? '') || '—'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}

          {report ? (
            <div className="rounded-lg border border-neutral-200 px-3.5 py-3 dark:border-neutral-700">
              <p className="text-[13px] font-medium text-neutral-900 dark:text-neutral-50">
                {t('products.import.report', {
                  created: report.created,
                  updated: report.updated,
                  errors: report.errors.length,
                })}
              </p>
              {report.errors.length ? (
                <>
                  <h4 className="mt-2 text-[12px] font-semibold text-neutral-700 dark:text-neutral-200">
                    {t('products.import.errorsTitle')}
                  </h4>
                  <ul className="mt-1 max-h-32 space-y-0.5 overflow-y-auto text-[12px] text-red-600 dark:text-red-300">
                    {report.errors.slice(0, 50).map((err, i) => (
                      <li key={i}>
                        {t('products.import.line', { line: err.line })} — {apiMessageText({ message: err.reason, messageCode: err.reasonCode, messageParams: err.reasonParams }, locale, t) || err.reason}
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
          ) : null}
        </ModalBody>
        <ModalFooter
          hint={hint}
          cancelLabel={t('common.close')}
          onCancel={() => onOpenChange(false)}
          confirmLabel={t('products.import.start')}
          confirmDisabled={busy || !mapping || mapping.sku < 0 || rawRows.length === 0}
          confirmLoading={busy}
          onConfirm={() => void runImport()}
        />
      </ModalContent>
    </Modal>
  )
}
