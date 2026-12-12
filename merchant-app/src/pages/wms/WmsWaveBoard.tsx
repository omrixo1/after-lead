import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, RefreshCw } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { StickyTableShell } from '@/components/layout/StickyTableShell'
import { Button } from '@/components/ui/button'
import { IndexTable as DataTable, type DataTableColumn } from '@afterlead/ui'
import { Dialog, ModalBody, ModalContent, ModalFieldLabel, ModalFooter, ModalHeader } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  createPlannedWave,
  fetchWaveBoardKpis,
  fetchWaveSuggestions,
  fetchWaves,
  type BoardKpis,
  type PickWaveKind,
  type PickWavePriorityMode,
  type WaveRow,
  type WaveSuggestion,
} from '@/lib/wms-wave-api'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import { cn } from '@/lib/utils'
import { WmsStationSkeleton } from '@/components/skeletons/page-skeletons'
import { StatusPill as UiStatusPill } from '@afterlead/ui'

/** Tableau de bord Préparation : KPIs + suggestions + liste de vagues (pas de liste de commandes). */
export function WmsWaveBoard({ parcelOnly = false }: { parcelOnly?: boolean }) {
  const { token } = useAuth()
  const { t } = useI18n()
  const navigate = useNavigate()
  const { warehouseId, loading: whLoading } = useWmsWarehouse()
  const [kpis, setKpis] = useState<BoardKpis | null>(null)
  const [suggestions, setSuggestions] = useState<WaveSuggestion[]>([])
  const [waves, setWaves] = useState<WaveRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [kind, setKind] = useState<PickWaveKind>(parcelOnly ? 'LABEL_ONLY' : 'MONO')
  const [priorityMode, setPriorityMode] = useState<PickWavePriorityMode>('OLDEST')
  const [maxOrders, setMaxOrders] = useState(100)
  useEffect(() => {
    if (parcelOnly) setKind('LABEL_ONLY')
  }, [parcelOnly])

  const reload = useCallback(async () => {
    if (!token || !warehouseId) return
    setLoading(true)
    try {
      const [k, s, w] = await Promise.all([
        fetchWaveBoardKpis(token, warehouseId),
        fetchWaveSuggestions(token, warehouseId),
        fetchWaves(token, warehouseId, { take: 50 }),
      ])
      setKpis(k)
      setSuggestions(s.items)
      setWaves(w.items)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('wmsWave.error'))
    } finally {
      setLoading(false)
    }
  }, [token, warehouseId, t])

  useEffect(() => {
    void reload()
  }, [reload])

  async function onCreate(body: Parameters<typeof createPlannedWave>[1]) {
    if (!token || !warehouseId || busy) return
    setBusy(true)
    try {
      const res = await createPlannedWave(token, { ...body, warehouseId })
      setCreateOpen(false)
      await reload()
      navigate(`/app/wms/pick/wave/${res.wave.id}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('wmsWave.error'))
    } finally {
      setBusy(false)
    }
  }

  const waveColumns = useMemo((): Array<DataTableColumn<WaveRow>> => {
    return [
      {
        id: 'code',
        header: t('wmsWave.col.code'),
        primary: true,
        secondary: false,
        sortValue: (w) => w.code,
        cell: (w) => <span className="font-mono text-[12.5px]">{w.code}</span>,
      },
      {
        id: 'kind',
        header: t('wmsWave.col.kind'),
        secondary: false,
        sortValue: (w) => w.kind,
        cell: (w) => t(`wmsWave.kind.${w.kind}` as MessageKey),
      },
      {
        id: 'orders',
        header: t('wmsWave.col.orders'),
        align: 'end',
        secondary: true,
        sortValue: (w) => w.orderCount,
        cell: (w) => w.orderCount,
      },
      {
        id: 'units',
        header: t('wmsWave.col.units'),
        align: 'end',
        secondary: true,
        sortValue: (w) => w.unitCount,
        cell: (w) => w.unitCount,
      },
      {
        id: 'picker',
        header: t('wmsWave.col.picker'),
        secondary: true,
        sortValue: (w) => w.assignedName ?? '',
        cell: (w) => (
          <span className="text-content-secondary">{w.assignedName || t('wmsWave.unassigned')}</span>
        ),
      },
      {
        id: 'status',
        header: t('wmsWave.col.status'),
        secondary: true,
        cell: (w) => <WaveStatusPill status={w.status} t={t} />,
      },
      {
        id: 'progress',
        header: t('wmsWave.col.progress'),
        secondary: true,
        sortValue: (w) => w.progressPct,
        cell: (w) => (
          <div className="flex items-center gap-2">
            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
              <div
                className="h-full rounded-full bg-emerald-500"
                style={{ width: `${Math.min(100, w.progressPct)}%` }}
              />
            </div>
            <span className="text-body-xs text-content-secondary">{w.progressPct}%</span>
          </div>
        ),
      },
    ]
  }, [t])

  if (whLoading || (loading && !kpis)) {
    return <WmsStationSkeleton withHeader={false} />
  }

  return (
    <StickyTableShell className="min-h-0 flex-1" contentClassName="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-heading-lg tracking-tight text-neutral-900 dark:text-neutral-100">
            {t('wmsWave.board.title')}
          </h2>
          <p className="mt-0.5 text-heading-md text-neutral-500">{t('wmsWave.board.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => void reload()} disabled={busy}>
            <RefreshCw className="size-3.5" />
            {t('wmsWave.retry')}
          </Button>
          <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="size-3.5" />
            {t('wmsWave.create')}
          </Button>
          {!parcelOnly ? (
            <Button type="button" variant="ghost" size="sm" asChild>
              <Link to="/app/wms/preparation?tab=commande-seule">{t('wmsWave.fallback')}</Link>
            </Button>
          ) : null}
        </div>
      </div>

      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-body-md text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      ) : null}

      {kpis ? (
        <div className={cn('grid gap-2', parcelOnly ? 'sm:grid-cols-2' : 'sm:grid-cols-2 xl:grid-cols-4')}>
          <KpiCard label={t('wmsWave.kpi.labelOnly')} value={kpis.buckets.labelOnly} />
          {!parcelOnly ? <KpiCard label={t('wmsWave.kpi.mono')} value={kpis.buckets.mono} /> : null}
          {!parcelOnly ? <KpiCard label={t('wmsWave.kpi.multi')} value={kpis.buckets.multi} /> : null}
          <KpiCard label={t('wmsWave.kpi.blocked')} value={kpis.buckets.blocked} tone="warn" />
        </div>
      ) : null}

      {kpis ? (
        <div className="grid gap-2 sm:grid-cols-3">
          <KpiCard label={t('wmsWave.kpi.packing')} value={kpis.progress.packing} compact />
          <KpiCard label={t('wmsWave.kpi.ready')} value={kpis.progress.readyToShip} compact />
          <KpiCard label={t('wmsWave.kpi.shipped')} value={kpis.progress.shipped} compact />
        </div>
      ) : null}

      <section>
        <h3 className="mb-2 text-th uppercase tracking-wide text-neutral-500">
          {t('wmsWave.suggestions')}
        </h3>
        {suggestions.length === 0 ? (
          <p className="text-body-md text-neutral-500">{t('wmsWave.noSuggestions')}</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {suggestions.slice(0, 9).map((s) => (
              <button
                key={s.key}
                type="button"
                disabled={busy}
                onClick={() =>
                  void onCreate({
                    warehouseId: warehouseId!,
                    kind: s.kind,
                    orderIds: s.orderIds,
                    suggestionKey: s.key,
                    variantIds: s.variantId ? [s.variantId] : undefined,
                  })
                }
                className="rounded-xl border border-neutral-200 bg-white px-4 py-3 text-left transition hover:border-neutral-300 hover:shadow-sm dark:border-neutral-800 dark:bg-neutral-900"
              >
                <span className="text-body-xs uppercase tracking-wide text-neutral-400">
                  {t(`wmsWave.kind.${s.kind}` as MessageKey)}
                </span>
                <span className="mt-1 block text-heading-md text-neutral-900 dark:text-neutral-100">
                  {s.title}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      <section>
        <DataTable
          rows={waves}
          columns={waveColumns}
          rowKey={(w) => w.id}
          title={t('wmsWave.list')}
          onRowClick={(w) => navigate(`/app/wms/pick/wave/${w.id}`)}
          emptyTitle={t('wmsWave.empty')}
          pageSize={50}
          aria-label={t('wmsWave.list')}
        />
      </section>

      {kpis && kpis.workload.length > 0 ? (
        <section>
          <h3 className="mb-2 text-th uppercase tracking-wide text-neutral-500">
            {t('wmsWave.workload')}
          </h3>
          <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {kpis.workload.map((w) => (
              <li
                key={w.userId}
                className="rounded-lg border border-neutral-200 px-3 py-2 text-body-md dark:border-neutral-800"
              >
                <span className="font-medium text-neutral-800 dark:text-neutral-100">
                  {w.name || w.userId.slice(-6)}
                </span>
                <span className="ms-2 text-neutral-500">
                  {w.waves} · {w.orders}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <ModalContent size="md">
          <ModalHeader
            title={t('wmsWave.createTitle')}
            description={t('wmsWave.createDesc')}
            onClose={() => setCreateOpen(false)}
          />
          <ModalBody className="grid gap-3">
            <div>
              <ModalFieldLabel>{t('wmsWave.field.kind')}</ModalFieldLabel>
              <Select
                value={kind}
                onValueChange={(v) => setKind(v as PickWaveKind)}
                disabled={parcelOnly}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="LABEL_ONLY">{t('wmsWave.kind.LABEL_ONLY')}</SelectItem>
                  {!parcelOnly ? <SelectItem value="MONO">{t('wmsWave.kind.MONO')}</SelectItem> : null}
                  {!parcelOnly ? <SelectItem value="MULTI">{t('wmsWave.kind.MULTI')}</SelectItem> : null}
                </SelectContent>
              </Select>
            </div>
            <div>
              <ModalFieldLabel>{t('wmsWave.field.priority')}</ModalFieldLabel>
              <Select value={priorityMode} onValueChange={(v) => setPriorityMode(v as PickWavePriorityMode)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="OLDEST">{t('wmsWave.priority.OLDEST')}</SelectItem>
                  <SelectItem value="SLA">{t('wmsWave.priority.SLA')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <ModalFieldLabel htmlFor="wave-max-orders">{t('wmsWave.field.maxOrders')}</ModalFieldLabel>
              <Input
                id="wave-max-orders"
                type="number"
                min={1}
                max={2000}
                value={maxOrders}
                onChange={(e) => setMaxOrders(Number(e.target.value) || 1)}
              />
            </div>
          </ModalBody>
          <ModalFooter
            cancelLabel={t('common.cancel')}
            onCancel={() => setCreateOpen(false)}
            confirmLabel={t('wmsWave.createSubmit')}
            confirmDisabled={busy || !warehouseId}
            onConfirm={() =>
              void onCreate({
                warehouseId: warehouseId!,
                kind,
                priorityMode,
                maxOrders,
              })
            }
          />
        </ModalContent>
      </Dialog>
    </StickyTableShell>
  )
}

function KpiCard({
  label,
  value,
  tone,
  compact,
}: {
  label: string
  value: number
  tone?: 'warn'
  compact?: boolean
}) {
  return (
    <div
      className={cn(
        'rounded-xl border bg-white px-4 py-3 dark:bg-neutral-900',
        tone === 'warn'
          ? 'border-amber-200 dark:border-amber-900/50'
          : 'border-neutral-200 dark:border-neutral-800',
        compact && 'py-2',
      )}
    >
      <p className="text-[11.5px] font-medium text-neutral-500">{label}</p>
      <p className={cn('mt-1 font-semibold tabular-nums text-neutral-900 dark:text-neutral-100', compact ? 'text-lg' : 'text-2xl')}>
        {value}
      </p>
    </div>
  )
}

function WaveStatusPill({
  status,
  t,
}: {
  status: WaveRow['status']
  t: (key: MessageKey, vars?: Record<string, string | number>) => string
}) {
  const tone =
    status === 'DONE'
      ? ('success' as const)
      : status === 'PICKING' || status === 'SORTING'
        ? ('info' as const)
        : status === 'CANCELLED'
          ? ('neutral' as const)
          : ('caution' as const)
  const progress =
    status === 'DONE' || status === 'CANCELLED'
      ? ('complete' as const)
      : status === 'OPEN'
        ? ('incomplete' as const)
        : ('partial' as const)
  return (
    <UiStatusPill
      label={t(`wmsWave.status.${status}` as MessageKey)}
      tone={tone}
      progress={progress}
      muted={status === 'CANCELLED'}
    />
  )
}
