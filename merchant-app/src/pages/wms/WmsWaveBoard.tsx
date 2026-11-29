import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, RefreshCw } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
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

  if (whLoading || (loading && !kpis)) {
    return <WmsStationSkeleton withHeader={false} />
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
            {t('wmsWave.board.title')}
          </h2>
          <p className="mt-0.5 text-[13px] text-neutral-500">{t('wmsWave.board.subtitle')}</p>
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
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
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
        <h3 className="mb-2 text-[12px] font-medium uppercase tracking-wide text-neutral-500">
          {t('wmsWave.suggestions')}
        </h3>
        {suggestions.length === 0 ? (
          <p className="text-[13px] text-neutral-500">{t('wmsWave.noSuggestions')}</p>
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
                <span className="text-[11px] font-medium uppercase tracking-wide text-neutral-400">
                  {t(`wmsWave.kind.${s.kind}` as MessageKey)}
                </span>
                <span className="mt-1 block text-[14px] font-medium text-neutral-900 dark:text-neutral-100">
                  {s.title}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      <section>
        <h3 className="mb-2 text-[12px] font-medium uppercase tracking-wide text-neutral-500">
          {t('wmsWave.list')}
        </h3>
        {waves.length === 0 ? (
          <p className="rounded-xl border border-dashed border-neutral-200 px-4 py-10 text-center text-[13px] text-neutral-500 dark:border-neutral-800">
            {t('wmsWave.empty')}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
            <table className="w-full min-w-[720px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-neutral-100 text-[11px] uppercase tracking-wide text-neutral-400 dark:border-neutral-800">
                  <th className="px-3 py-2 font-medium">{t('wmsWave.col.code')}</th>
                  <th className="px-3 py-2 font-medium">{t('wmsWave.col.kind')}</th>
                  <th className="px-3 py-2 font-medium">{t('wmsWave.col.orders')}</th>
                  <th className="px-3 py-2 font-medium">{t('wmsWave.col.units')}</th>
                  <th className="px-3 py-2 font-medium">{t('wmsWave.col.picker')}</th>
                  <th className="px-3 py-2 font-medium">{t('wmsWave.col.status')}</th>
                  <th className="px-3 py-2 font-medium">{t('wmsWave.col.progress')}</th>
                </tr>
              </thead>
              <tbody>
                {waves.map((w) => (
                  <tr
                    key={w.id}
                    className="cursor-pointer border-b border-neutral-50 last:border-0 hover:bg-neutral-50/80 dark:border-neutral-900 dark:hover:bg-white/[0.03]"
                    onClick={() => navigate(`/app/wms/pick/wave/${w.id}`)}
                  >
                    <td className="px-3 py-2.5 font-mono text-[12.5px] font-medium">{w.code}</td>
                    <td className="px-3 py-2.5">{t(`wmsWave.kind.${w.kind}` as MessageKey)}</td>
                    <td className="px-3 py-2.5">{w.orderCount}</td>
                    <td className="px-3 py-2.5">{w.unitCount}</td>
                    <td className="px-3 py-2.5 text-neutral-600 dark:text-neutral-300">
                      {w.assignedName || t('wmsWave.unassigned')}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusPill status={w.status} t={t} />
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${Math.min(100, w.progressPct)}%` }}
                          />
                        </div>
                        <span className="text-[11px] text-neutral-500">{w.progressPct}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {kpis && kpis.workload.length > 0 ? (
        <section>
          <h3 className="mb-2 text-[12px] font-medium uppercase tracking-wide text-neutral-500">
            {t('wmsWave.workload')}
          </h3>
          <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {kpis.workload.map((w) => (
              <li
                key={w.userId}
                className="rounded-lg border border-neutral-200 px-3 py-2 text-[13px] dark:border-neutral-800"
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
        <DialogContent className="gap-4">
          <DialogHeader className="px-5 pt-5">
            <DialogTitle>{t('wmsWave.createTitle')}</DialogTitle>
            <DialogDescription>{t('wmsWave.createDesc')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 px-5 py-2">
            <label className="grid gap-1 text-[12.5px]">
              <span className="text-neutral-500">{t('wmsWave.field.kind')}</span>
              <select
                className="h-9 rounded-lg border border-neutral-200 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-900"
                value={kind}
                onChange={(e) => setKind(e.target.value as PickWaveKind)}
                disabled={parcelOnly}
              >
                <option value="LABEL_ONLY">{t('wmsWave.kind.LABEL_ONLY')}</option>
                {!parcelOnly ? <option value="MONO">{t('wmsWave.kind.MONO')}</option> : null}
                {!parcelOnly ? <option value="MULTI">{t('wmsWave.kind.MULTI')}</option> : null}
              </select>
            </label>
            <label className="grid gap-1 text-[12.5px]">
              <span className="text-neutral-500">{t('wmsWave.field.priority')}</span>
              <select
                className="h-9 rounded-lg border border-neutral-200 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-900"
                value={priorityMode}
                onChange={(e) => setPriorityMode(e.target.value as PickWavePriorityMode)}
              >
                <option value="OLDEST">{t('wmsWave.priority.OLDEST')}</option>
                <option value="SLA">{t('wmsWave.priority.SLA')}</option>
              </select>
            </label>
            <label className="grid gap-1 text-[12.5px]">
              <span className="text-neutral-500">{t('wmsWave.field.maxOrders')}</span>
              <input
                type="number"
                min={1}
                max={2000}
                className="h-9 rounded-lg border border-neutral-200 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-900"
                value={maxOrders}
                onChange={(e) => setMaxOrders(Number(e.target.value) || 1)}
              />
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              disabled={busy || !warehouseId}
              onClick={() =>
                void onCreate({
                  warehouseId: warehouseId!,
                  kind,
                  priorityMode,
                  maxOrders,
                })
              }
            >
              {t('wmsWave.createSubmit')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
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

function StatusPill({
  status,
  t,
}: {
  status: WaveRow['status']
  t: (key: MessageKey, vars?: Record<string, string | number>) => string
}) {
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-[11px] font-medium',
        status === 'DONE' && 'bg-green-50 text-green-700',
        status === 'PICKING' && 'bg-sky-50 text-sky-700',
        status === 'SORTING' && 'bg-amber-50 text-amber-800',
        status === 'OPEN' && 'bg-neutral-100 text-neutral-600',
        status === 'CANCELLED' && 'bg-neutral-100 text-neutral-400',
      )}
    >
      {t(`wmsWave.status.${status}` as MessageKey)}
    </span>
  )
}
