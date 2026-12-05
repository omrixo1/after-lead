import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, RefreshCw } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import {
 StickyChromeFrame,
 StickyTableShell,
 useStickyTableChrome,
} from '@/components/layout/StickyTableShell'
import { Button } from '@/components/ui/button'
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
 const chrome = useStickyTableChrome()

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

 const waveTableClass = 'w-full min-w-[720px] text-left text-body-md'
 const waveHeadClass =
 'border-b border-subtle text-body-xs uppercase tracking-wide text-ink-disabled border-default'
 const waveThClass = 'px-3 py-2 font-medium'

 return (
 <StickyTableShell className="min-h-0 flex-1" contentClassName="flex flex-col gap-4">
 <div className="flex flex-wrap items-start justify-between gap-3">
 <div>
 <h2 className="text-heading-lg tracking-tight text-ink text-ink-disabled">
 {t('wmsWave.board.title')}
 </h2>
 <p className="mt-0.5 text-heading-md text-ink-secondary">{t('wmsWave.board.subtitle')}</p>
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
 <p className="rounded-lg border border-tone-critical bg-tone-critical px-3 py-2 text-body-md text-tone-critical-fg border-tone-critical bg-tone-critical-fg/40 text-tone-critical">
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
 <h3 className="mb-2 text-th uppercase tracking-wide text-ink-secondary">
 {t('wmsWave.suggestions')}
 </h3>
 {suggestions.length === 0 ? (
 <p className="text-body-md text-ink-secondary">{t('wmsWave.noSuggestions')}</p>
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
 className="rounded-[20px] bg-surface shadow-card border-0 px-4 py-3 text-left transition hover:border-default hover:shadow-sm border-default bg-surface-0"
 >
 <span className="text-body-xs uppercase tracking-wide text-ink-disabled">
 {t(`wmsWave.kind.${s.kind}` as MessageKey)}
 </span>
 <span className="mt-1 block text-heading-md text-ink text-ink-disabled">
 {s.title}
 </span>
 </button>
 ))}
 </div>
 )}
 </section>

 <section>
 <h3 className="mb-2 text-th uppercase tracking-wide text-ink-secondary">
 {t('wmsWave.list')}
 </h3>
 {waves.length === 0 ? (
 <p className="rounded-xl border border-dashed border-default px-4 py-10 text-center text-body-md text-ink-secondary border-default">
 {t('wmsWave.empty')}
 </p>
 ) : (
 <div className="min-w-0 overflow-visible rounded-xl border border-default border-default">
 <StickyChromeFrame
 chrome={chrome}
 toolbar={
 <div
 ref={chrome.toolbarRowRef}
 className="border-b border-default bg-card px-3 py-2 border-default"
 >
 <span className="text-th uppercase tracking-wide text-ink-secondary">
 {t('wmsWave.list')}
 </span>
 </div>
 }
 >
 <div className="overflow-x-auto overflow-y-clip">
 <table className={waveTableClass}>
 <thead data-dt-column-header>
 <tr className={waveHeadClass}>
 <th className={waveThClass}>{t('wmsWave.col.code')}</th>
 <th className={waveThClass}>{t('wmsWave.col.kind')}</th>
 <th className={waveThClass}>{t('wmsWave.col.orders')}</th>
 <th className={waveThClass}>{t('wmsWave.col.units')}</th>
 <th className={waveThClass}>{t('wmsWave.col.picker')}</th>
 <th className={waveThClass}>{t('wmsWave.col.status')}</th>
 <th className={waveThClass}>{t('wmsWave.col.progress')}</th>
 </tr>
 </thead>
 </table>
 </div>
 </StickyChromeFrame>
 <div className="overflow-x-auto">
 <table className={waveTableClass}>
 <tbody>
 {waves.map((w) => (
 <tr
 key={w.id}
 className="cursor-pointer border-b border-subtle last:border-0 hover:bg-surface-hover/80 border-default hover:bg-surface/[0.03]"
 onClick={() => navigate(`/app/wms/pick/wave/${w.id}`)}
 >
 <td className="px-3 py-2.5 font-mono text-[12.5px] font-medium">{w.code}</td>
 <td className="px-3 py-2.5">{t(`wmsWave.kind.${w.kind}` as MessageKey)}</td>
 <td className="px-3 py-2.5">{w.orderCount}</td>
 <td className="px-3 py-2.5">{w.unitCount}</td>
 <td className="px-3 py-2.5 text-ink text-ink-disabled">
 {w.assignedName || t('wmsWave.unassigned')}
 </td>
 <td className="px-3 py-2.5">
 <StatusPill status={w.status} t={t} />
 </td>
 <td className="px-3 py-2.5">
 <div className="flex items-center gap-2">
 <div className="h-1.5 w-24 overflow-hidden rounded-full bg-fill bg-surface-0">
 <div
 className="h-full rounded-full bg-tone-success"
 style={{ width: `${Math.min(100, w.progressPct)}%` }}
 />
 </div>
 <span className="text-body-xs text-ink-secondary">{w.progressPct}%</span>
 </div>
 </td>
 </tr>
 ))}
 </tbody>
 </table>
 </div>
 </div>
 )}
 </section>

 {kpis && kpis.workload.length > 0 ? (
 <section>
 <h3 className="mb-2 text-th uppercase tracking-wide text-ink-secondary">
 {t('wmsWave.workload')}
 </h3>
 <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
 {kpis.workload.map((w) => (
 <li
 key={w.userId}
 className="rounded-lg border border-default px-3 py-2 text-body-md border-default"
 >
 <span className="font-medium text-ink text-ink-disabled">
 {w.name || w.userId.slice(-6)}
 </span>
 <span className="ms-2 text-ink-secondary">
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
 'rounded-[20px] bg-surface shadow-card border-0 px-4 py-3 bg-surface-0',
 tone === 'warn'
 ? 'border-tone-warning border-tone-warning/50'
 : 'border-default border-default',
 compact && 'py-2',
 )}
 >
 <p className="text-[11.5px] font-medium text-ink-secondary">{label}</p>
 <p className={cn('mt-1 font-semibold tabular-nums text-ink text-ink-disabled', compact ? 'text-lg' : 'text-2xl')}>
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
 'rounded-full px-2 py-0.5 text-body-xs',
 status === 'DONE' && 'bg-tone-success text-tone-success-fg',
 status === 'PICKING' && 'bg-tone-info text-tone-info-fg',
 status === 'SORTING' && 'bg-tone-warning text-tone-warning-fg',
 status === 'OPEN' && 'bg-fill text-ink',
 status === 'CANCELLED' && 'bg-fill text-ink-disabled',
 )}
 >
 {t(`wmsWave.status.${status}` as MessageKey)}
 </span>
 )
}
