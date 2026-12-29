import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FilterChip, IndexTable as DataTable, toast, WizardProgress, type DataTableColumn } from '@afterlead/ui'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dropzone,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  type DropzoneValue,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { ApiError, parseApiRetryAfter } from '@/lib/api'
import { apiMessageText } from '@/lib/api-text'
import { useBoutiquesQuery } from '@/lib/config-queries'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  cancelLeadImport,
  fetchLeadImportBatch,
  fetchLeadImportBatches,
  previewLeadImport,
  retryLeadImportErrors,
  startLeadImport,
  type LeadImportErrorRow,
  type LeadImportRowInput,
  type LeadPreviewBucket,
  type LeadPreviewRow,
} from '@/lib/lead-import-api'
import { queryKeys } from '@/lib/query-keys'
import { LeadImportUndoConfirm } from '@/pages/orders/LeadImportUndoConfirm'
import { LeadImportsRecent, visibleLeadImportBatches } from '@/pages/orders/LeadImportsRecent'
import { tunisToday } from '@/lib/tunis-day'
import { useQueryScope } from '@/lib/use-query-scope'

const FILTERS: LeadPreviewBucket[] = ['valid', 'fileDuplicate', 'existingDuplicate', 'blacklist', 'invalid']
const FILTER_KEY: Record<LeadPreviewBucket, MessageKey> = {
  valid: 'leads.filter.valid',
  fileDuplicate: 'leads.filter.fileDuplicate',
  existingDuplicate: 'leads.filter.existingDuplicate',
  blacklist: 'leads.filter.blacklist',
  invalid: 'leads.filter.invalid',
}
const CANCEL_MS = 10 * 60 * 1000

function campaignDate(): string {
  const [year, month, day] = tunisToday().split('-')
  return `${day}/${month}/${year}`
}

function parsePaste(text: string): LeadImportRowInput[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(/[;,\t]/).map((p) => p.trim())
      if (parts.length === 1) return { phone: parts[0] }
      return { phone: parts[0], name: parts[1], product: parts[2], note: parts[3] }
    })
}

function guessCol(headers: string[], aliases: string[]): number {
  const normalized = headers.map((h) => h.trim().toLowerCase())
  return normalized.findIndex((h) => aliases.some((a) => h === a || h.includes(a)))
}

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}

function downloadErrorsCsv(rows: LeadImportErrorRow[]) {
  const header = 'phone,name,product,note,reason'
  const body = rows
    .map((row) => [row.phone, row.name, row.product ?? '', row.note ?? '', row.reason].map(csvEscape).join(','))
    .join('\n')
  const blob = new Blob([`${header}\n${body}\n`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'lead-import-errors.csv'
  a.click()
  URL.revokeObjectURL(url)
}

export function ImportLeadsDialog({
  open,
  onOpenChange,
  token,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  token: string | null
  onDone: () => void
}) {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const defaultCampaign = t('leads.campaignToday', { date: campaignDate() })
  const scope = useQueryScope()
  const qc = useQueryClient()
  const boutiquesQ = useBoutiquesQuery(token, scope)
  const batchesQ = useQuery({
    queryKey: scope ? queryKeys.orders.leadImports(scope) : ['orders', 'leadImports', 'off'],
    queryFn: () => fetchLeadImportBatches(token!),
    enabled: Boolean(open && token && scope),
  })
  const recentCount = visibleLeadImportBatches(batchesQ.data ?? [], false).length
  const [view, setView] = useState<'import' | 'recent'>('import')
  const shops = boutiquesQ.data?.items ?? []
  const [paste, setPaste] = useState('')
  const [fileRows, setFileRows] = useState<LeadImportRowInput[]>([])
  const [file, setFile] = useState<DropzoneValue | null>(null)
  const [rows, setRows] = useState<LeadPreviewRow[] | null>(null)
  const [counts, setCounts] = useState<Record<string, number> | null>(null)
  const [filter, setFilter] = useState<LeadPreviewBucket>('valid')
  const [importDuplicates, setImportDuplicates] = useState(false)
  const [boutiqueId, setBoutiqueId] = useState('')
  const [label, setLabel] = useState(defaultCampaign)
  const [campaignInvalid, setCampaignInvalid] = useState(false)
  const [defaultProduct, setDefaultProduct] = useState('')
  const [priority, setPriority] = useState<'before' | 'after' | 'mixed'>('mixed')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [batchId, setBatchId] = useState<string | null>(null)
  const [campaignLabel, setCampaignLabel] = useState('')
  const [progress, setProgress] = useState<{
    processed: number
    total: number
    imported: number
    failed: number
    skippedDuplicates: number
    status: string
    errorRows: LeadImportErrorRow[]
  } | null>(null)
  const [undoTarget, setUndoTarget] = useState<{
    id: string
    campaign: string
    count: number
    createdAt: number
  } | null>(null)
  const [undoBusy, setUndoBusy] = useState(false)
  const toastIdRef = useRef<string | null>(null)
  const onDoneRef = useRef(onDone)
  const onOpenChangeRef = useRef(onOpenChange)
  const openRef = useRef(open)
  const finishedRef = useRef<string | null>(null)
  onDoneRef.current = onDone
  onOpenChangeRef.current = onOpenChange
  openRef.current = open

  const inputRows = useMemo(() => (fileRows.length ? fileRows : parsePaste(paste)), [fileRows, paste])
  const running = progress?.status === 'running'
  const locked = busy || running

  function fail(err: unknown) {
    if (err instanceof ApiError && err.status === 429) return
    const body = err && typeof err === 'object' && 'body' in err ? (err as { body?: unknown }).body : err
    setError(apiMessageText(body as never, locale, t, err instanceof Error ? err.message : t('common.error')))
  }

  function resetForm() {
    setPaste('')
    setFileRows([])
    setFile(null)
    setRows(null)
    setCounts(null)
    setFilter('valid')
    setImportDuplicates(false)
    setDefaultProduct('')
    setPriority('mixed')
    setLabel(t('leads.campaignToday', { date: campaignDate() }))
    setCampaignInvalid(false)
    setError(null)
    setBatchId(null)
    setProgress(null)
    setCampaignLabel('')
  }

  useEffect(() => {
    if (!boutiqueId && shops.length === 1) setBoutiqueId(shops[0].id)
  }, [boutiqueId, shops])

  useEffect(() => {
    if (open && toastIdRef.current) {
      toast.dismiss(toastIdRef.current)
      toastIdRef.current = null
    }
    if (!open) setView('import')
  }, [open])

  useEffect(() => {
    if (!batchId || !token) return
    let stop = false
    let delay = 1000
    const tick = async () => {
      try {
        const batch = await fetchLeadImportBatch(token, batchId)
        if (stop) return
        delay = 1000
        const c = batch.counts
        const next = {
          processed: Number(c.processed ?? 0),
          total: Number(c.total ?? 0),
          imported: Number(c.imported ?? 0),
          failed: Number(c.failed ?? 0),
          skippedDuplicates: Number(c.skippedDuplicates ?? 0),
          status: String(c.status ?? ''),
          errorRows: c.errorRows ?? [],
        }
        setProgress(next)
        const progressLabel = t('leads.importing', { processed: next.processed, total: next.total })
        if (!openRef.current && next.status === 'running') {
          if (!toastIdRef.current) toastIdRef.current = toast.loading(progressLabel)
          else toast.update(toastIdRef.current, { message: progressLabel })
        }
        if (next.status === 'running') {
          window.setTimeout(() => void tick(), delay)
          return
        }
        if (finishedRef.current === batchId) return
        finishedRef.current = batchId
        onDoneRef.current()
        if (scope) void qc.invalidateQueries({ queryKey: queryKeys.orders.leadImports(scope) })
        if (toastIdRef.current) {
          toast.dismiss(toastIdRef.current)
          toastIdRef.current = null
        }
        const failed = next.failed > 0 || next.status === 'failed'
        if (failed) {
          onOpenChangeRef.current(true)
          return
        }
        if (next.status === 'done' || next.status === 'cancelled') {
          const campaign = batch.label || campaignLabel
          const message =
            next.skippedDuplicates > 0
              ? t('leads.doneToastSkipped', {
                  imported: next.imported,
                  campaign,
                  skipped: next.skippedDuplicates,
                })
              : t('leads.doneToast', { imported: next.imported, campaign })
          const createdAt = new Date(batch.createdAt).getTime()
          toast.success(message, {
            durationMs: CANCEL_MS,
            actions: [
              {
                label: t('leads.viewLeads'),
                onClick: () => {
                  const params = new URLSearchParams({
                    leadImportBatchId: batchId,
                    leadCampaign: campaign,
                    status: 'pending',
                  })
                  navigate(`/app/orders?${params.toString()}`)
                },
              },
              {
                label: t('leads.cancelImport'),
                onClick: () => {
                  if (Date.now() - createdAt > CANCEL_MS) return
                  void fetchLeadImportBatch(token, batchId)
                    .then((fresh) => {
                      setUndoTarget({
                        id: batchId,
                        campaign: fresh.label || campaign,
                        count: fresh.untouched,
                        createdAt,
                      })
                    })
                    .catch((err) => fail(err))
                },
              },
            ],
          })
          resetForm()
          onOpenChangeRef.current(false)
        }
      } catch (err) {
        if (stop) return
        if (err instanceof ApiError && err.status === 429) {
          const wait = (parseApiRetryAfter(err) ?? 2) * 1000
          delay = Math.min(Math.max(delay * 2, wait), 8000)
          window.setTimeout(() => void tick(), delay)
          return
        }
        fail(err)
      }
    }
    void tick()
    return () => {
      stop = true
    }
  }, [batchId, token, t, navigate, campaignLabel, qc, scope])

  async function handleFile(next: File) {
    const XLSX = await import('xlsx')
    const buf = await next.arrayBuffer()
    const wb = XLSX.read(buf, { type: 'array' })
    const ws = wb.Sheets[wb.SheetNames[0]!]
    if (!ws) return
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' })
    const first = (matrix[0] ?? []).map((c) => String(c ?? ''))
    const headerLike = first.some((h) =>
      ['phone', 'téléphone', 'telephone', 'tel', 'mobile', 'gsm', 'name', 'nom', 'product', 'produit', 'sku'].some(
        (a) => h.trim().toLowerCase() === a || h.trim().toLowerCase().includes(a),
      ),
    )
    const headers = headerLike ? first : []
    const rest = headerLike ? matrix.slice(1) : matrix
    const phoneI = guessCol(headers, ['phone', 'téléphone', 'telephone', 'tel', 'mobile', 'gsm'])
    const nameI = guessCol(headers, ['name', 'nom', 'client'])
    const productI = guessCol(headers, ['product', 'produit', 'sku', 'article'])
    const noteI = guessCol(headers, ['note', 'notes', 'commentaire'])
    const phoneCol = phoneI >= 0 ? phoneI : 0
    setFileRows(
      rest
        .filter((r) => r.some((c) => String(c ?? '').trim()))
        .map((r) => ({
          phone: String(r[phoneCol] ?? ''),
          name: nameI >= 0 ? String(r[nameI] ?? '') : undefined,
          product: productI >= 0 ? String(r[productI] ?? '') : undefined,
          note: noteI >= 0 ? String(r[noteI] ?? '') : undefined,
        })),
    )
  }

  async function runPreview() {
    if (!token || locked) return
    if (inputRows.length > 5000) {
      setError(t('leads.max'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await previewLeadImport(token, inputRows)
      setRows(res.rows)
      setCounts(res.counts)
      setFilter('valid')
    } catch (err) {
      fail(err)
    } finally {
      setBusy(false)
    }
  }

  async function runImport() {
    if (!token || locked) return
    setBusy(true)
    setError(null)
    try {
      const res = await startLeadImport(token, {
        boutiqueId,
        label,
        queuePriority: priority,
        importDuplicates,
        defaultProduct: defaultProduct.trim() || undefined,
        rows: inputRows,
      })
      finishedRef.current = null
      setCampaignLabel(label)
      setBatchId(res.id)
      setProgress({
        processed: 0,
        total: res.counts.total,
        imported: 0,
        failed: 0,
        skippedDuplicates: Number(res.counts.skippedDuplicates ?? 0),
        status: 'running',
        errorRows: [],
      })
    } catch (err) {
      fail(err)
    } finally {
      setBusy(false)
    }
  }

  async function runRetry() {
    if (!token || !batchId) return
    setBusy(true)
    setError(null)
    try {
      const res = await retryLeadImportErrors(token, batchId)
      finishedRef.current = null
      setProgress({
        processed: 0,
        total: res.counts.total,
        imported: Number(res.counts.imported ?? 0),
        failed: 0,
        skippedDuplicates: Number(res.counts.skippedDuplicates ?? 0),
        status: 'running',
        errorRows: [],
      })
      setBatchId(res.id)
    } catch (err) {
      fail(err)
    } finally {
      setBusy(false)
    }
  }

  const importCount = !rows
    ? 0
    : rows.filter((r) => r.bucket === 'valid' || (importDuplicates && (r.bucket === 'fileDuplicate' || r.bucket === 'existingDuplicate'))).length
  const skippedDuplicates =
    !rows || importDuplicates ? 0 : (counts?.fileDuplicate ?? 0) + (counts?.existingDuplicate ?? 0)
  const missing: MessageKey[] = []
  if (!rows) missing.push('leads.missing.preview')
  if (!boutiqueId) missing.push('leads.missing.boutique')
  if (!label.trim()) missing.push('leads.missing.campaign')
  const importBlocked = locked || missing.length > 0
  const importLabel = running
    ? t('leads.importing', { processed: progress?.processed ?? 0, total: progress?.total ?? 0 })
    : skippedDuplicates > 0
      ? importCount === 1
        ? t('leads.startCountOneSkipped', { skipped: skippedDuplicates })
        : t('leads.startCountSkipped', { n: importCount, skipped: skippedDuplicates })
      : importCount === 1
        ? t('leads.startCountOne')
        : t('leads.startCount', { n: importCount })
  const summaryLabel =
    skippedDuplicates > 0
      ? t('leads.summarySkipped', { n: importCount, skipped: skippedDuplicates })
      : t('leads.summary', { n: importCount })
  const showErrors = Boolean(progress && (progress.failed > 0 || progress.status === 'failed') && progress.status !== 'running')

  const visible = (rows ?? []).filter((r) => r.bucket === filter)
  const columns: DataTableColumn<LeadPreviewRow>[] = [
    { id: 'phone', header: t('leads.col.phone'), cell: (r) => r.phone ?? r.phoneRaw },
    { id: 'name', header: t('leads.col.name'), cell: (r) => r.name || '—' },
    { id: 'product', header: t('leads.col.product'), cell: (r) => r.product || '—' },
    { id: 'status', header: t('leads.col.status'), cell: (r) => t(FILTER_KEY[r.bucket]) },
    {
      id: 'order',
      header: t('leads.col.order'),
      cell: (r) =>
        r.existingOrderId ? (
          <Link to={`/app/orders?order=${encodeURIComponent(r.existingOrderId)}`} className="underline">
            {r.existingExternalNumber || r.existingOrderId}
          </Link>
        ) : (
          '—'
        ),
    },
  ]

  return (
    <>
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent className="max-w-3xl">
        <ModalHeader
          title={view === 'recent' ? t('leads.recentTitle') : t('leads.title')}
          description={view === 'recent' ? undefined : t('leads.desc')}
        >
          {view === 'recent' ? (
            <Button type="button" variant="link" size="sm" className="mt-1 px-0" onClick={() => setView('import')}>
              {t('leads.recentBack')}
            </Button>
          ) : (
            <Button type="button" variant="link" size="sm" className="mt-1 px-0" onClick={() => setView('recent')}>
              {t('leads.recentLink', { n: recentCount })}
            </Button>
          )}
        </ModalHeader>
        <ModalBody className="flex flex-col gap-3">
          {view === 'recent' ? (
            <LeadImportsRecent
              token={token}
              onChanged={onDone}
              onViewLeads={() => onOpenChange(false)}
            />
          ) : (
          <>
          {error ? <p className="text-body-sm text-danger">{error}</p> : null}
          <label className="flex flex-col gap-1 text-body-sm">
            {t('leads.paste')}
            <Textarea
              className="min-h-24"
              value={paste}
              disabled={locked}
              onChange={(e) => {
                setPaste(e.target.value)
                setFileRows([])
                setRows(null)
              }}
              placeholder={t('leads.pasteHint')}
            />
          </label>
          <Dropzone
            value={file}
            disabled={locked}
            onChange={(next) => {
              setFile(next)
              if (next && next.kind !== 'url') void handleFile(next.file)
              if (!next) setFileRows([])
              setRows(null)
            }}
            accept=".csv,.xlsx,.xls"
            maxBytes={8 * 1024 * 1024}
            title={t('leads.file')}
            hint={t('leads.file')}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-body-sm">
              {t('leads.boutique')}
              <Select value={boutiqueId} onValueChange={setBoutiqueId} disabled={locked}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {shops.map((s: { id: string; name: string }) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-body-sm">
              {t('leads.campaignRequired')}
              <Input
                id="lead-campaign"
                value={label}
                disabled={locked}
                aria-invalid={campaignInvalid || undefined}
                onChange={(e) => {
                  setLabel(e.target.value)
                  if (e.target.value.trim()) setCampaignInvalid(false)
                }}
                placeholder={t('leads.campaignHint')}
              />
              {campaignInvalid ? <span className="text-body-xs text-danger">{t('leads.campaignMissing')}</span> : null}
            </label>
            <label className="flex flex-col gap-1 text-body-sm">
              {t('leads.defaultProduct')}
              <Input value={defaultProduct} disabled={locked} onChange={(e) => setDefaultProduct(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-body-sm">
              {t('leads.priority')}
              <Select value={priority} disabled={locked} onValueChange={(v) => setPriority(v as typeof priority)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="before">{t('leads.priority.before')}</SelectItem>
                  <SelectItem value="after">{t('leads.priority.after')}</SelectItem>
                  <SelectItem value="mixed">{t('leads.priority.mixed')}</SelectItem>
                </SelectContent>
              </Select>
            </label>
          </div>
          <label className="flex items-center gap-2 text-body-sm">
            <Checkbox
              checked={importDuplicates}
              disabled={locked}
              onCheckedChange={(v) => setImportDuplicates(v === true)}
            />
            {t('leads.importAnyway')}
          </label>
          {rows ? <p className="text-body-sm text-content-secondary">{summaryLabel}</p> : null}
          {counts ? (
            <div className="flex flex-wrap gap-1.5">
              {FILTERS.map((id) => (
                <FilterChip key={id} selected={filter === id} onClick={() => !locked && setFilter(id)}>
                  {t(FILTER_KEY[id])} · {counts[id] ?? 0}
                </FilterChip>
              ))}
            </div>
          ) : null}
          {rows ? (
            <DataTable
              columns={columns}
              rows={visible}
              rowKey={(r) => String(r.index)}
              pageSize={8}
              aria-label={t('leads.preview')}
            />
          ) : null}
          {progress ? (
            <div className="flex flex-col gap-1">
              <WizardProgress
                value={progress.processed}
                total={progress.total || 1}
                label={t('leads.progress', { processed: progress.processed, total: progress.total })}
              />
              <p className="text-body-xs text-content-secondary">
                {showErrors
                  ? t('leads.partial', { imported: progress.imported, failed: progress.failed || progress.errorRows.length })
                  : t('leads.progress', { processed: progress.processed, total: progress.total })}
              </p>
            </div>
          ) : null}
          </>
          )}
        </ModalBody>
        <ModalFooter>
          <Button type="button" variant="secondary" disabled={running} onClick={() => onOpenChange(false)}>
            {t('common.close')}
          </Button>
          {view === 'recent' ? null : showErrors ? (
            <>
              <Button
                type="button"
                variant="secondary"
                disabled={locked || !(progress?.errorRows.length)}
                onClick={() => downloadErrorsCsv(progress?.errorRows ?? [])}
              >
                {t('leads.downloadErrors')}
              </Button>
              <Button type="button" disabled={locked} onClick={() => void runRetry()}>
                {t('leads.retryErrors')}
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="secondary" disabled={locked || inputRows.length === 0} onClick={() => void runPreview()}>
                {t('leads.preview')}
              </Button>
              <span
                className="inline-flex"
                onClick={() => {
                  if (!importBlocked || locked || label.trim()) return
                  setCampaignInvalid(true)
                  document.getElementById('lead-campaign')?.focus()
                }}
              >
                <Button
                  type="button"
                  disabled={importBlocked}
                  disabledReason={
                    missing.length ? t('leads.missingList', { items: missing.map((key) => t(key)).join(' / ') }) : undefined
                  }
                  onClick={() => void runImport()}
                >
                  {importLabel}
                </Button>
              </span>
            </>
          )}
        </ModalFooter>
      </ModalContent>
    </Modal>
    <LeadImportUndoConfirm
      open={undoTarget != null}
      campaign={undoTarget?.campaign ?? ''}
      count={undoTarget?.count ?? 0}
      loading={undoBusy}
      onOpenChange={(next) => {
        if (!next && !undoBusy) setUndoTarget(null)
      }}
      onConfirm={() => {
        if (!token || !undoTarget) return
        if (Date.now() - undoTarget.createdAt > CANCEL_MS) {
          setUndoTarget(null)
          return
        }
        setUndoBusy(true)
        void cancelLeadImport(token, undoTarget.id)
          .then((res) => {
            toast.success(t('leads.cancelDone', { removed: res.removed }))
            setUndoTarget(null)
            onDoneRef.current()
          })
          .catch((err) => fail(err))
          .finally(() => setUndoBusy(false))
      }}
    />
    </>
  )
}
