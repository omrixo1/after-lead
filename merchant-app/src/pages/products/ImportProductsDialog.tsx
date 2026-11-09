import { useMemo, useState } from 'react'
import { Loader2, Upload } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  importProductsCatalog,
  type ImportProductRow,
  type ImportProductsReport,
} from '@/lib/inventory-api'
import { cn } from '@/lib/utils'
import { px } from '@/pages/products/products-shared'

type FieldKey = 'title' | 'variant' | 'sku' | 'barcode' | 'price' | 'cost' | 'category' | 'stock'

const FIELDS: FieldKey[] = ['title', 'variant', 'sku', 'barcode', 'price', 'cost', 'category', 'stock']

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

const ALIASES: Record<FieldKey, string[]> = {
  title: ['title', 'nom', 'name', 'produit', 'product', 'titre'],
  variant: ['variant', 'variante', 'option', 'taille', 'couleur'],
  sku: ['sku', 'reference', 'référence', 'ref', 'code'],
  barcode: ['barcode', 'code-barres', 'codebarres', 'ean', 'gtin'],
  price: ['price', 'prix', 'tarif', 'prix de vente'],
  cost: ['cost', 'cout', 'coût', "prix d'achat", 'achat'],
  category: ['category', 'categorie', 'catégorie', 'famille'],
  stock: ['stock', 'quantite', 'quantité', 'qty', 'qté', 'inventaire'],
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
  const { t } = useI18n()
  const [fileName, setFileName] = useState('')
  const [headers, setHeaders] = useState<string[]>([])
  const [rawRows, setRawRows] = useState<string[][]>([])
  const [mapping, setMapping] = useState<Record<FieldKey, number> | null>(null)
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState<ImportProductsReport | null>(null)
  const [parseError, setParseError] = useState<string | null>(null)

  async function handleFile(file: File) {
    setParseError(null)
    setReport(null)
    try {
      const XLSX = await import('xlsx')
      const buf = await file.arrayBuffer()
      const wb = XLSX.read(buf, { type: 'array' })
      const ws = wb.Sheets[wb.SheetNames[0]!]
      if (!ws) throw new Error(t('products.import.parseError'))
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' })
      const [head, ...rest] = matrix
      const hdrs = (head ?? []).map((c) => String(c ?? ''))
      const rows = rest
        .filter((r) => r.some((c) => String(c ?? '').trim() !== ''))
        .map((r) => hdrs.map((_, i) => String(r[i] ?? '')))
      setFileName(file.name)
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t('products.import.title')}</DialogTitle>
        </DialogHeader>
        <div className="max-h-[64vh] space-y-4 overflow-y-auto py-2 pe-1">
          <p className="text-[13px] text-neutral-500 dark:text-neutral-400">{t('products.import.lead')}</p>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3.5 text-[13px] font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800">
              <Upload className="size-3.5" />
              {t('products.import.chooseFile')}
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void handleFile(f)
                  e.target.value = ''
                }}
              />
            </label>
            <span className="text-[12px] text-neutral-500 dark:text-neutral-400">
              {fileName || t('products.import.noFile')}
              {rawRows.length ? ` · ${t('products.import.rowsCount', { count: rawRows.length })}` : ''}
            </span>
          </div>

          {parseError ? <p className="text-[12px] text-red-600 dark:text-red-300">{parseError}</p> : null}

          {mapping ? (
            <>
              <div>
                <h3 className="mb-2 text-[13px] font-semibold text-neutral-900 dark:text-neutral-50">
                  {t('products.import.mappingTitle')}
                </h3>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {FIELDS.map((field) => (
                    <div key={field}>
                      <label className={px.label} htmlFor={`imp-${field}`}>
                        {t(FIELD_LABEL[field])}
                      </label>
                      <select
                        id={`imp-${field}`}
                        value={mapping[field]}
                        onChange={(e) =>
                          setMapping((m) => (m ? { ...m, [field]: Number(e.target.value) } : m))
                        }
                        className={cn(px.select, 'w-full')}
                      >
                        <option value={-1}>{t('products.import.field.none')}</option>
                        {headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h || `#${i + 1}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
                {mapping.sku < 0 ? (
                  <p className="mt-2 text-[12px] text-red-600 dark:text-red-300">
                    {t('products.import.skuRequired')}
                  </p>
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
                        {t('products.import.line', { line: err.line })} — {err.reason}
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            {t('common.close')}
          </Button>
          <Button
            type="button"
            disabled={busy || !mapping || mapping.sku < 0 || rawRows.length === 0}
            onClick={() => void runImport()}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
            {t('products.import.start')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
