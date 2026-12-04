import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Check, ScanBarcode } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { WmsPickBoardSkeleton, WmsStationSkeleton } from '@/components/skeletons/page-skeletons'
import { WmsMyStats } from '@/components/wms/WmsMyStats'
import { StickyTableShell } from '@/components/layout/StickyTableShell'
import { WmsPickBoard } from '@/components/wms/WmsPickBoard'
import { WmsOtherWarehouseNotice } from '@/components/wms/WarehouseSwitcher'
import { WmsOfflineBanner } from '@/components/wms/WmsOfflineBanner'
import { WmsStation, WmsStationColumns } from '@/components/wms/WmsStation'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import {
  assignWmsPickTask,
  claimWmsPickTask,
  confirmWmsPickLine,
  createWmsPickTasks,
  fetchWmsPickBoard,
  fetchWmsPickTask,
  shortWmsPickLine,
  type WmsPickTask,
  type WmsPickTaskLine,
} from '@/lib/inventory-api'
import { nextPickTask, stationOrderRef } from '@/pages/wms/next-order'
import { useOrdersSse, useWmsPickBoardQuery } from '@/lib/orders-queries'
import { queryKeys } from '@/lib/query-keys'
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'

function pickLineTitle(line: WmsPickTaskLine): string {
  return line.variant?.displayTitle || line.variant?.title || line.variantId
}

/**
 * PWA préparation (picking) — écran tactile mobile.
 * Flux : liste tâches → lignes triées chemin → hint FIFO → scan / confirmer.
 * Short : attente stock ou expédition partielle (si réglage).
 */
export function WmsPickPage() {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const navigate = useNavigate()
  const { taskId } = useParams<{ taskId?: string }>()
  const { warehouseId, loading: whLoading } = useWmsWarehouse()
  const queryScope = useQueryScope()
  const queryClient = useQueryClient()
  const { access, can } = useMyAccess(token)
  const canClaim = Boolean(access?.isAdmin || can('wms.pick') || can('inventory.adjust'))
  const canAssign = Boolean(access?.isAdmin)
  const boardQ = useWmsPickBoardQuery(token, queryScope, warehouseId, !taskId && !whLoading)
  useOrdersSse(token, taskId ? null : queryScope)
  const [boardBusy, setBoardBusy] = useState<string | null>(null)
  const [task, setTask] = useState<WmsPickTask | null>(null)
  const [loading, setLoading] = useState(Boolean(taskId))
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [scan, setScan] = useState('')
  const [shortLine, setShortLine] = useState<WmsPickTaskLine | null>(null)
  const [shortReason, setShortReason] = useState(() => t('wms.pack.missing.rupture'))

  const refreshBoard = () => {
    if (queryScope) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.pickBoard(queryScope, warehouseId) })
    }
  }

  const runBoardAction = async (id: string, action: () => Promise<unknown>, done: string) => {
    setBoardBusy(id)
    try {
      await action()
      toast.success(done)
      return true
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('wms.st.err.load'))
      return false
    } finally {
      setBoardBusy(null)
      refreshBoard()
    }
  }

  const onClaim = async (id: string) => {
    if (!token) return
    if (await runBoardAction(id, () => claimWmsPickTask(token, id), t('wms.st.pickBoard.claimed'))) {
      navigate(`/app/wms/pick/${id}`)
    }
  }

  const onAssign = (id: string, userId: string | null) => {
    if (!token) return
    void runBoardAction(id, () => assignWmsPickTask(token, id, userId), t('wms.st.pickBoard.assigned'))
  }

  const onCreateTask = (orderId: string) => {
    if (!token || !warehouseId) return
    void runBoardAction(
      orderId,
      () => createWmsPickTasks(token, { warehouseId, orderIds: [orderId] }),
      t('wms.st.pickBoard.taskCreated'),
    )
  }

  const reloadTask = useCallback(async () => {
    if (!token || !taskId) return
    setLoading(true)
    try {
      setTask(await fetchWmsPickTask(token, taskId))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('wms.st.err.load'))
    } finally {
      setLoading(false)
    }
  }, [token, taskId, t])

  useEffect(() => {
    if (taskId) void reloadTask()
  }, [taskId, reloadTask])

  const nextLine = task?.lines.find((l) => l.qtyPicked < l.qtyExpected && !l.shortReason)

  const confirm = async (line: WmsPickTaskLine, qty?: number) => {
    if (!token || !task) return
    const take = qty ?? line.qtyExpected - line.qtyPicked
    setBusy(line.id)
    try {
      await confirmWmsPickLine(token, task.id, line.id, take)
      await reloadTask()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('wms.st.err.confirm'))
    } finally {
      setBusy(null)
    }
  }

  const resolveShort = async (resolution: 'AWAIT_STOCK' | 'PARTIAL_SHIP') => {
    if (!token || !task || !shortLine) return
    setBusy(shortLine.id)
    try {
      await shortWmsPickLine(token, task.id, shortLine.id, shortReason, resolution)
      setShortLine(null)
      await reloadTask()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('wms.st.pick.shortFailed'))
    } finally {
      setBusy(null)
    }
  }

  const [goingNext, setGoingNext] = useState(false)
  const onNextOrder = async () => {
    if (!token || !task) return
    setGoingNext(true)
    try {
      const next = nextPickTask(await fetchWmsPickBoard(token, task.warehouseId), user?.id ?? null, task.id)
      if (!next || (next.claim && !canClaim)) {
        toast.info(t('wms.st.noNextOrder'))
        navigate('/app/wms/pick')
        return
      }
      if (next.claim) await claimWmsPickTask(token, next.id)
      navigate(`/app/wms/pick/${next.id}`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('wms.st.err.load'))
    } finally {
      setGoingNext(false)
      refreshBoard()
    }
  }

  const onScan = async () => {
    if (!nextLine || !scan.trim()) return
    const q = scan.trim().toUpperCase()
    const locOk =
      nextLine.location?.code?.toUpperCase() === q ||
      nextLine.location?.barcode?.toUpperCase() === q
    const varOk =
      nextLine.variant?.barcode?.toUpperCase() === q ||
      nextLine.variant?.sku?.toUpperCase() === q
    setScan('')
    if (locOk || varOk) await confirm(nextLine)
    else setError(t('wms.st.pick.codeMismatch'))
  }

  const waveIds = [...new Set((boardQ.data?.tasks ?? []).map((t) => t.waveId).filter(Boolean))] as string[]
  const boardError = !taskId && boardQ.error instanceof Error ? boardQ.error.message : null

  return (
    <WmsStation
      title={
        taskId && task?.orderId
          ? t('wms.st.order', { ref: stationOrderRef(task.order ?? { id: task.orderId, externalNumber: null }) })
          : t('wms.pick.title')
      }
      help={taskId && task?.order?.customerName ? task.order.customerName : t('wms.pick.subtitle')}
      meta={<WmsMyStats kind="pick" />}
      back={taskId ? { to: '/app/wms/pick', label: t('wms.pick.title') } : undefined}
    >

      <WmsOfflineBanner />

      {error || boardError ? (
        <p className="mb-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error ?? boardError}
        </p>
      ) : null}

      {!taskId && (whLoading || boardQ.isLoading) ? (
        <WmsPickBoardSkeleton withHeader={false} />
      ) : loading || whLoading ? (
        <WmsStationSkeleton withHeader={false} />
      ) : !taskId ? (
        <StickyTableShell className="min-h-0 flex-1" contentClassName="gap-3">
          {waveIds.length > 0 ? (
            <div className="rounded-lg border bg-muted/30 px-3 py-2 text-sm">
              <p className="text-xs text-muted-foreground">{t('wms.st.pick.openWaves')}</p>
              <ul className="mt-1 space-y-1">
                {waveIds.map((wid) => (
                  <li key={wid} className="flex gap-2">
                    <Link className="underline" to={`/app/wms/pick/wave/${wid}`}>
                      {t('wms.st.pick.consolidate', { id: wid.slice(-6) })}
                    </Link>
                    <Link className="underline" to={`/app/wms/pick/wave/${wid}/sort`}>
                      {t('wms.st.wave.sort')}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {boardQ.data ? (
            <WmsPickBoard
              board={boardQ.data}
              meId={user?.id ?? null}
              canClaim={canClaim}
              canAssign={canAssign}
              busyId={boardBusy}
              onClaim={(id) => void onClaim(id)}
              onAssign={onAssign}
              onCreateTask={onCreateTask}
            />
          ) : null}
        </StickyTableShell>
      ) : task && task.warehouseId !== warehouseId ? (
        <WmsOtherWarehouseNotice warehouseId={task.warehouseId} backTo="/app/wms/pick" />
      ) : task ? (
        <WmsStationColumns>
          {shortLine ? (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 shadow-sm">
              <p className="font-medium">{t('wms.st.pick.shortTitle')}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {pickLineTitle(shortLine)} @ {shortLine.location?.code}
              </p>
              <input
                className="mt-3 h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={shortReason}
                onChange={(e) => setShortReason(e.target.value)}
                placeholder={t('wms.st.pick.shortReason')}
              />
              <div className="mt-3 flex flex-col gap-2">
                <Button
                  disabled={busy === shortLine.id}
                  onClick={() => void resolveShort('AWAIT_STOCK')}
                >
                  {t('wms.short.awaitStock')}
                </Button>
                <Button
                  variant="secondary"
                  disabled={busy === shortLine.id}
                  onClick={() => void resolveShort('PARTIAL_SHIP')}
                >
                  {t('wms.short.partialShip')}
                </Button>
                <Button variant="ghost" onClick={() => setShortLine(null)}>
                  {t('common.cancel')}
                </Button>
              </div>
            </div>
          ) : nextLine ? (
            <div className="rounded-xl border bg-card p-4 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {t('wms.structure.pick.stop', {
                  n: task.lines.findIndex((l) => l.id === nextLine.id) + 1,
                  total: task.lines.length,
                })}
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold">{nextLine.location?.code ?? '—'}</p>
              <p className="mt-3 text-sm font-medium">{pickLineTitle(nextLine)}</p>
              <p className="text-xs text-muted-foreground">
                {nextLine.variant?.sku ?? nextLine.variant?.barcode ?? ''}
              </p>
              <p className="mt-2 text-lg">
                × {nextLine.qtyExpected - nextLine.qtyPicked}
                <span className="text-sm text-muted-foreground">
                  {' '}
                  / {nextLine.qtyExpected}
                </span>
              </p>
              {nextLine.fifoHint ? (
                <p className="mt-3 rounded-md bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-100">
                  {nextLine.fifoHint}
                </p>
              ) : null}
              <div className="mt-4 flex gap-2">
                <div className="relative flex-1">
                  <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    className="h-11 w-full rounded-md border bg-background pl-9 pr-3 text-base"
                    placeholder={t('wms.st.scan')}
                    value={scan}
                    onChange={(e) => setScan(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void onScan()
                    }}
                    autoFocus
                  />
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <Button
                  className="flex-1"
                  loading={busy === nextLine.id}
                  onClick={() => void confirm(nextLine)}
                >
                  <Check className="size-4" />
                  {t('wms.st.confirm')}
                </Button>
                <Button
                  variant="outline"
                  disabled={busy === nextLine.id}
                  onClick={() => {
                    setShortReason(t('wms.pack.missing.rupture'))
                    setShortLine(nextLine)
                  }}
                >
                  {t('wms.st.pick.short')}
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed px-4 py-10 text-center">
              <Check className="mx-auto size-8 text-emerald-600" />
              <p className="mt-2 font-medium">{t('wms.st.pick.done')}</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button loading={goingNext} onClick={() => void onNextOrder()}>
                  {t('wms.st.nextOrder')}
                </Button>
                <Button asChild variant="secondary">
                  <Link to="/app/wms/pick">{t('wms.st.backToList')}</Link>
                </Button>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t('wms.structure.pick.path')}
            </p>
            <ol className="space-y-1">
              {task.lines.map((l, i) => {
                const done = l.qtyPicked >= l.qtyExpected || Boolean(l.shortReason)
                return (
                  <li
                    key={l.id}
                    className={cn(
                      'flex items-center gap-2 rounded-md px-3 py-2 text-sm',
                      done ? 'text-muted-foreground line-through' : 'bg-muted/40',
                      nextLine?.id === l.id && 'ring-1 ring-foreground/20',
                    )}
                  >
                    <span
                      className={cn(
                        'flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums',
                        nextLine?.id === l.id
                          ? 'bg-foreground text-background'
                          : 'bg-neutral-200 text-neutral-700 dark:bg-white/10 dark:text-neutral-200',
                      )}
                    >
                      {i + 1}
                    </span>
                    <span className="font-mono text-xs">{l.location?.code}</span>
                    <span className="min-w-0 flex-1 truncate px-2">{pickLineTitle(l)}</span>
                    <span className="tabular-nums">
                      {l.qtyPicked}/{l.qtyExpected}
                    </span>
                  </li>
                )
              })}
            </ol>
          </div>
        </WmsStationColumns>
      ) : null}
    </WmsStation>
  )
}
