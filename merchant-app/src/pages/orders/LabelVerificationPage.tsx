import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Check, CircleAlert, ScanBarcode, Tag, TriangleAlert, X } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  EmptyState,
  FilterSelect,
  FilterSelectItem,
  Input,
  PageHeader,
  toast,
} from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { LabelVerificationSkeleton } from '@/components/skeletons/page-skeletons'
import { QrCameraPane } from '@/components/scan/QrCameraPane'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { useI18n } from '@/lib/i18n'
import {
  fetchLabelBatches,
  fetchLabelMissing,
  fetchLabelProgress,
  postLabelLeave,
  postLabelScan,
  type LabelMissingItem,
  type LabelProgress,
  type LabelScanResult,
} from '@/lib/label-verification-api'
import { useOrdersSse } from '@/lib/orders-queries'
import { queryKeys } from '@/lib/query-keys'
import { scanBeep } from '@/lib/scan-sounds'
import { printLabelsFromClick } from '@/lib/shipping-api'
import { useQueryScope } from '@/lib/use-query-scope'
import { useStoreScope } from '@/lib/use-store-scope'
import { cn } from '@/lib/utils'

import {
  ALL_BATCHES,
  batchOptionLabel,
  buildScanView,
  bumpSession,
  cleanRef,
  defaultBatchId,
  type ScanTone,
  type ScanView,
  type SessionCounts,
} from './label-verification-view'

const TONE_PANEL: Record<ScanTone, string> = {
  ok: 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-50',
  warn: 'border-orange-300 bg-orange-50 text-orange-950 dark:border-orange-800/60 dark:bg-orange-950/50 dark:text-orange-50',
  err: 'border-red-300 bg-red-50 text-red-950 dark:border-red-800/60 dark:bg-red-950/50 dark:text-red-50',
}

const CAMERA_REPEAT_MS = 2500

type Shown = ScanView & { key: number }
type RecentRow = { key: number; tone: ScanTone; text: string }

/** Expédition › Vérification: scan each printed label; the order then becomes « Prêt à expédier ». */
export function LabelVerificationPage() {
  const { token } = useAuth()
  const { t } = useI18n()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { boutiqueId } = useStoreScope()
  const [params, setParams] = useSearchParams()
  const inventoryQ = useInventorySettingsQuery(token, scope)
  const parcelOnly = inventoryQ.data?.reservationMode === 'PARCEL_ONLY'

  const [pickedBatch, setPickedBatch] = useState<string | null>(null)
  const [scan, setScan] = useState('')
  const [shown, setShown] = useState<Shown | null>(null)
  const [recent, setRecent] = useState<RecentRow[]>([])
  const [session, setSession] = useState<SessionCounts>({ scanned: 0, duplicates: 0 })
  const [camera, setCamera] = useState(false)
  const [summaryOpen, setSummaryOpen] = useState(false)
  const scanRef = useRef<HTMLInputElement>(null)
  const seq = useRef(0)
  const inflight = useRef(new Set<string>())
  const lastCamera = useRef<{ code: string; at: number } | null>(null)

  useOrdersSse(token, scope, { softKeys: ['wmsTeam'], pollMs: 120_000 })

  const batchesKey = useMemo(
    () => (scope ? queryKeys.orders.wmsHandouts(scope, 'labelBatches') : (['orders', 'labelBatches', 'off'] as const)),
    [scope],
  )
  const batchesQ = useQuery({
    queryKey: batchesKey,
    queryFn: () => fetchLabelBatches(token!),
    enabled: Boolean(token && scope && parcelOnly),
    staleTime: 10_000,
    refetchOnWindowFocus: false,
  })
  const batches = useMemo(() => batchesQ.data?.items ?? [], [batchesQ.data])

  const batchId = pickedBatch ?? (batchesQ.data ? defaultBatchId(batches, params.get('batch')) : null)
  const apiBatchId = batchId && batchId !== ALL_BATCHES ? batchId : null

  const progressKey = useMemo(
    () =>
      scope
        ? queryKeys.orders.wmsHandouts(scope, 'labelProgress', batchId ?? '')
        : (['orders', 'labelProgress', 'off'] as const),
    [scope, batchId],
  )
  const progressQ = useQuery({
    queryKey: progressKey,
    queryFn: () => fetchLabelProgress(token!, apiBatchId),
    enabled: Boolean(token && scope && parcelOnly && batchId),
    staleTime: 10_000,
    refetchOnWindowFocus: false,
  })
  const progress: LabelProgress = progressQ.data ?? { scanned: 0, total: 0 }

  useEffect(() => {
    scanRef.current?.focus()
  }, [batchesQ.isSuccess])

  const refocus = useCallback(() => {
    if (summaryOpen) return
    window.requestAnimationFrame(() => scanRef.current?.focus())
  }, [summaryOpen])

  function pickBatch(next: string) {
    setPickedBatch(next)
    setSession({ scanned: 0, duplicates: 0 })
    setShown(null)
    setRecent([])
    if (params.has('batch')) {
      const nextParams = new URLSearchParams(params)
      nextParams.delete('batch')
      setParams(nextParams, { replace: true })
    }
    refocus()
  }

  function show(view: ScanView) {
    const key = ++seq.current
    setShown({ ...view, key })
    setRecent((prev) => [{ key, tone: view.tone, text: view.headline }, ...prev].slice(0, 8))
    scanBeep(view.tone)
  }

  const submitScan = useCallback(
    (raw: string) => {
      const barcode = raw.trim()
      if (!token || !barcode || !batchId) return
      if (inflight.current.has(barcode)) return
      inflight.current.add(barcode)
      postLabelScan(token, { barcode, batchId: apiBatchId, boutiqueId })
        .then((res: LabelScanResult) => {
          show(buildScanView(t, res))
          setSession((prev) => bumpSession(prev, res))
          qc.setQueryData(progressKey, res.progress)
          if (res.result === 'ok') void qc.invalidateQueries({ queryKey: batchesKey })
        })
        .catch(() => {
          show({ tone: 'err', headline: t('labelVerify.error') })
        })
        .finally(() => {
          inflight.current.delete(barcode)
          refocus()
        })
    },
    [token, batchId, apiBatchId, boutiqueId, t, qc, progressKey, batchesKey, refocus],
  )

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const code = scan
    setScan('')
    submitScan(code)
    refocus()
  }

  function onCameraDecode(text: string) {
    const now = Date.now()
    const last = lastCamera.current
    if (last && last.code === text && now - last.at < CAMERA_REPEAT_MS) return
    lastCamera.current = { code: text, at: now }
    submitScan(text)
  }

  function closeSummary() {
    setSummaryOpen(false)
    void qc.invalidateQueries({ queryKey: batchesKey })
    void qc.invalidateQueries({ queryKey: progressKey })
    window.requestAnimationFrame(() => scanRef.current?.focus())
  }

  if (inventoryQ.isLoading || (parcelOnly && batchesQ.isLoading)) return <LabelVerificationSkeleton />

  if (inventoryQ.data && !parcelOnly) {
    return (
      <div className="flex w-full flex-col">
        <PageHeader title={t('labelVerify.title')} />
        <EmptyState icon={Tag} title={t('labelVerify.parcelOnly')} />
      </div>
    )
  }

  const noBatch = batches.length === 0
  const ToneIcon = shown?.tone === 'ok' ? Check : shown?.tone === 'warn' ? TriangleAlert : X

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <PageHeader
        title={t('labelVerify.title')}
        help={t('labelVerify.subtitle')}
        meta={
          <Button size="sm" variant="secondary" disabled={!batchId} onClick={() => setSummaryOpen(true)}>
            {t('labelVerify.finish')}
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterSelect
          className="h-10 min-w-[16rem] rounded-lg border border-surface-border bg-surface-2 px-2 text-sm"
          value={batchId ?? ALL_BATCHES}
          aria-label={t('labelVerify.batch.label')}
          onValueChange={(v) => pickBatch(v || ALL_BATCHES)}
        >
          {batches.map((b) => (
            <FilterSelectItem key={b.id} value={b.id}>
              {batchOptionLabel(t, b)}
            </FilterSelectItem>
          ))}
          <FilterSelectItem value={ALL_BATCHES}>{t('labelVerify.batch.all')}</FilterSelectItem>
        </FilterSelect>
        <div
          aria-live="polite"
          className="rounded-lg bg-surface-2 px-3 py-1.5 text-lg font-semibold tabular-nums text-foreground shadow-card"
        >
          {t('labelVerify.counter', { scanned: progress.scanned, total: progress.total })}
        </div>
      </div>

      {noBatch && batchId === ALL_BATCHES ? (
        <p className="text-sm text-neutral-500">{t('labelVerify.batch.none')}</p>
      ) : null}

      <form onSubmit={onSubmit} className="flex items-center gap-2">
        <Input
          ref={scanRef}
          value={scan}
          onChange={(e) => setScan(e.target.value)}
          onBlur={(e) => {
            // Click on empty space → back to the scan field; a click on a control (batch picker, camera) keeps its focus.
            if (!summaryOpen && !e.relatedTarget) refocus()
          }}
          placeholder={t('labelVerify.scan.placeholder')}
          aria-label={t('labelVerify.scan.label')}
          className="h-14 flex-1 font-mono text-xl"
          autoComplete="off"
          autoFocus
        />
        <Button type="submit" size="lg" disabled={!scan.trim() || !batchId}>
          <ScanBarcode className="size-5" />
          {t('labelVerify.scan.label')}
        </Button>
        <Button
          type="button"
          size="lg"
          variant={camera ? 'primary' : 'secondary'}
          aria-pressed={camera}
          aria-label={camera ? t('labelVerify.scan.cameraOff') : t('labelVerify.scan.camera')}
          onClick={() => setCamera((v) => !v)}
        >
          <Camera className="size-5" />
        </Button>
      </form>

      {camera ? (
        <QrCameraPane
          active
          elementId="label-verify-camera"
          onDecode={onCameraDecode}
          className="mx-auto w-full max-w-sm overflow-hidden rounded-xl"
        />
      ) : null}

      <div
        key={shown?.key ?? 'idle'}
        role={shown?.tone === 'err' ? 'alert' : 'status'}
        aria-live="assertive"
        className={cn(
          'flex min-h-40 flex-col items-center justify-center gap-2 rounded-2xl border-2 px-6 py-8 text-center',
          shown
            ? cn(TONE_PANEL[shown.tone], 'animate-in fade-in zoom-in-95 duration-150 motion-reduce:animate-none')
            : 'border-dashed border-surface-border bg-surface-2 text-neutral-500',
        )}
      >
        {shown ? (
          <>
            <ToneIcon className="size-10 shrink-0" aria-hidden />
            <p className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{shown.headline}</p>
            {shown.detail ? <p className="text-base font-medium opacity-80">{shown.detail}</p> : null}
            {shown.hint ? <p className="text-sm opacity-75">{shown.hint}</p> : null}
          </>
        ) : (
          <>
            <ScanBarcode className="size-9" aria-hidden />
            <p className="text-lg font-medium">{t('labelVerify.waiting')}</p>
          </>
        )}
      </div>

      {recent.length > 1 ? (
        <section aria-label={t('labelVerify.recent')} className="space-y-1.5">
          <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-neutral-500">
            {t('labelVerify.recent')}
          </h2>
          <ul className="divide-y divide-neutral-100 rounded-xl border border-surface-border bg-surface-2 dark:divide-white/[0.06]">
            {recent.slice(1).map((r) => (
              <li key={r.key} className="flex items-center gap-2 px-3 py-2 text-sm">
                {r.tone === 'ok' ? (
                  <Check className="size-4 shrink-0 text-emerald-600" aria-hidden />
                ) : r.tone === 'warn' ? (
                  <TriangleAlert className="size-4 shrink-0 text-orange-500" aria-hidden />
                ) : (
                  <CircleAlert className="size-4 shrink-0 text-red-600" aria-hidden />
                )}
                <span className="truncate">{r.text}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <SummaryDialog
        open={summaryOpen}
        onClose={closeSummary}
        batchId={apiBatchId}
        session={session}
        progress={progress}
      />
    </div>
  )
}

function SummaryDialog({
  open,
  onClose,
  batchId,
  session,
  progress,
}: {
  open: boolean
  onClose: () => void
  batchId: string | null
  session: SessionCounts
  progress: LabelProgress
}) {
  const { token } = useAuth()
  const { t } = useI18n()
  const scope = useQueryScope()
  const [done, setDone] = useState<Record<string, 'reprinted' | 'left'>>({})
  const [busy, setBusy] = useState<string | null>(null)

  const missingQ = useQuery({
    queryKey: scope
      ? queryKeys.orders.wmsHandouts(scope, 'labelMissing', batchId ?? ALL_BATCHES)
      : (['orders', 'labelMissing', 'off'] as const),
    queryFn: () => fetchLabelMissing(token!, batchId),
    enabled: Boolean(open && token && scope),
    staleTime: 0,
    gcTime: 0,
  })
  const items: LabelMissingItem[] = missingQ.data?.items ?? []

  async function reprint(row: LabelMissingItem) {
    if (!token) return
    setBusy(row.orderId)
    try {
      await printLabelsFromClick(token, [row.orderId])
      setDone((prev) => ({ ...prev, [row.orderId]: 'reprinted' }))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('labelVerify.error'))
    } finally {
      setBusy(null)
    }
  }

  async function leave(row: LabelMissingItem) {
    if (!token) return
    setBusy(row.orderId)
    try {
      await postLabelLeave(token, [row.orderId])
      setDone((prev) => ({ ...prev, [row.orderId]: 'left' }))
    } catch {
      toast.error(t('labelVerify.error'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-xl bg-surface-2 sm:max-w-xl">
        <DialogHeader className="px-4 pt-4">
          <DialogTitle>{t('labelVerify.summary.title')}</DialogTitle>
        </DialogHeader>
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-4 pb-4">
          <dl className="grid grid-cols-3 gap-2 text-center">
            <Stat label={t('labelVerify.summary.scanned')} value={session.scanned} tone="ok" />
            <Stat label={t('labelVerify.summary.duplicates')} value={session.duplicates} tone="warn" />
            <Stat
              label={t('labelVerify.summary.missing')}
              value={missingQ.data ? items.length : '…'}
              tone={items.length ? 'err' : 'ok'}
            />
          </dl>
          <p className="text-sm tabular-nums text-neutral-500">
            {t('labelVerify.counter', { scanned: progress.scanned, total: progress.total })}
          </p>

          {missingQ.isError ? (
            <p role="alert" className="text-sm text-red-700 dark:text-red-300">
              {t('labelVerify.summary.error')}
            </p>
          ) : missingQ.data && items.length === 0 ? (
            <p className="flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-300">
              <Check className="size-4" aria-hidden />
              {t('labelVerify.summary.allGood')}
            </p>
          ) : items.length ? (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-foreground">{t('labelVerify.summary.missingTitle')}</h3>
              <ul className="divide-y divide-neutral-100 rounded-xl border border-surface-border dark:divide-white/[0.06]">
                {items.map((row) => {
                  const state = done[row.orderId]
                  return (
                    <li key={row.orderId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0">
                        <p className="font-mono text-sm font-semibold">
                          #{cleanRef(row.externalNumber ?? row.trackingNumber ?? row.orderId.slice(0, 10))}
                        </p>
                        {row.customerName ? (
                          <p className="truncate text-xs text-neutral-500">{row.customerName}</p>
                        ) : null}
                      </div>
                      {state ? (
                        <span className="text-sm font-medium text-neutral-600 dark:text-neutral-300">
                          {state === 'reprinted'
                            ? t('labelVerify.summary.reprinted')
                            : t('labelVerify.summary.left')}
                        </span>
                      ) : (
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busy === row.orderId}
                            onClick={() => void reprint(row)}
                          >
                            {t('labelVerify.summary.reprint')}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy === row.orderId}
                            onClick={() => void leave(row)}
                          >
                            {t('labelVerify.summary.leave')}
                          </Button>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          ) : null}

          <div className="flex justify-end">
            <Button onClick={onClose}>{t('labelVerify.summary.close')}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone: ScanTone }) {
  return (
    <div className={cn('rounded-xl border px-2 py-3', TONE_PANEL[tone])}>
      <dd className="text-2xl font-bold tabular-nums">{value}</dd>
      <dt className="text-xs font-medium opacity-80">{label}</dt>
    </div>
  )
}
