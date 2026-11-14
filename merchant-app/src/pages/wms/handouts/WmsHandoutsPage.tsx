import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { ClipboardList, Plus } from 'lucide-react'
import {
  Avatar,
  Button,
  EmptyState,
  FilterSelect,
  FilterSelectItem,
  Input,
  PageHeader,
  StatusBadge,
} from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { WmsHandoutsSkeleton } from '@/components/skeletons/page-skeletons'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { formatAppTime } from '@/lib/date-format'
import { useI18n } from '@/lib/i18n'
import { useOrdersSse } from '@/lib/orders-queries'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import { cn } from '@/lib/utils'
import { fetchHandouts, type HandoutDetail, type HandoutListItem } from '@/lib/wms-handout-api'

import { HandoutCloseDialog } from './HandoutCloseDialog'
import { HandoutDeclareDialog } from './HandoutDeclareDialog'
import { GapCell, HandoutDrawer } from './HandoutDrawer'
import { HandoutOpenDialog } from './HandoutOpenDialog'
import { HandoutReturnDialog } from './HandoutReturnDialog'
import { printHandoutSlip } from './handout-print'
import { PackTemplatesPanel } from './PackTemplatesPanel'
import { PrepackStockPanel } from './PrepackStockPanel'

type Tab = 'handouts' | 'parcels' | 'templates'
const TABS: Tab[] = ['handouts', 'parcels', 'templates']
const FILTER_CLASS = 'h-9 min-w-[9rem] rounded-lg border border-surface-border bg-surface-2 px-2 text-sm'

type Dialogs =
  | { kind: 'open' }
  | { kind: 'topUp'; handout: HandoutDetail }
  | { kind: 'declare'; handout: HandoutDetail }
  | { kind: 'return'; handout: HandoutDetail }
  | { kind: 'close'; handout: HandoutDetail }
  | null

/** Entrepôt › Dotations: morning handouts per worker, pre-packed parcel stock and templates. */
export function WmsHandoutsPage() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t, locale } = useI18n()
  const [params, setParams] = useSearchParams()
  const { warehouseId, warehouses, loading: whLoading, select } = useWmsWarehouse()
  const [dialog, setDialog] = useState<Dialogs>(null)
  useOrdersSse(token, scope)

  const tab: Tab = TABS.includes(params.get('tab') as Tab) ? (params.get('tab') as Tab) : 'handouts'
  const openId = params.get('h')
  const date = params.get('date') ?? ''
  const set = (patch: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        for (const [k, v] of Object.entries(patch)) {
          if (v) next.set(k, v)
          else next.delete(k)
        }
        return next
      },
      { replace: true },
    )

  const listQ = useQuery({
    queryKey: scope ? queryKeys.orders.wmsHandouts(scope, 'list', { warehouseId, date }) : ['orders', 'handouts', 'list', 'off'],
    queryFn: () => fetchHandouts(token!, { warehouseId, date: date || undefined }),
    enabled: Boolean(token && scope && !whLoading),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  })

  function refreshed(h: HandoutDetail) {
    if (!scope) return
    qc.setQueryData(queryKeys.orders.wmsHandouts(scope, 'detail', h.id), h)
    void qc.invalidateQueries({
      queryKey: [...queryKeys.orders.all(scope), 'wmsTeam'],
      predicate: (q) => !(q.queryKey.includes('detail') && q.queryKey.includes(h.id)),
    })
  }

  if (whLoading || (!listQ.data && listQ.isLoading)) return <WmsHandoutsSkeleton />
  const items = listQ.data?.items ?? []

  return (
    <section className="flex min-h-0 flex-col gap-3 overflow-auto bg-surface-1 p-3 sm:p-4">
      <PageHeader
        title={t('wmsHandout.title')}
        help={t('wmsHandout.subtitle')}
        className="mb-0"
        primaryAction={
          <Button size="sm" onClick={() => setDialog({ kind: 'open' })} disabled={!warehouseId}>
            <Plus className="size-4" />
            {t('wmsHandout.new')}
          </Button>
        }
      />

      <Tabs value={tab} onValueChange={(v) => set({ tab: v === 'handouts' ? null : v })}>
        <TabsList>
          {TABS.map((k) => (
            <TabsTrigger key={k} value={k}>
              {t(`wmsHandout.tab.${k}`)}
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {warehouses.length > 1 ? (
            <FilterSelect
              className={FILTER_CLASS}
              value={warehouseId ?? ''}
              aria-label={t('wmsHandout.open.warehouse')}
              onValueChange={(v) => v && select(v)}
            >
              {warehouses.map((w) => (
                <FilterSelectItem key={w.id} value={w.id}>
                  {w.name}
                </FilterSelectItem>
              ))}
            </FilterSelect>
          ) : null}
          {tab === 'handouts' ? (
            <Input
              type="date"
              className="h-9 w-auto text-sm"
              aria-label={t('wmsHandout.date')}
              value={date || listQ.data?.date || ''}
              onChange={(e) => set({ date: e.target.value || null })}
            />
          ) : null}
        </div>

        <TabsContent value="handouts" className="mt-3">
          {listQ.isError && !listQ.data ? (
            <div role="alert" className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-200">
              {t('wmsHandout.error')}
              <Button size="sm" variant="secondary" onClick={() => void listQ.refetch()}>
                {t('wmsHandout.retry')}
              </Button>
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title={t('wmsHandout.empty.title')}
              description={t('wmsHandout.empty.body')}
              action={
                <Button size="sm" onClick={() => setDialog({ kind: 'open' })} disabled={!warehouseId}>
                  <Plus className="size-4" />
                  {t('wmsHandout.new')}
                </Button>
              }
            />
          ) : (
            <HandoutTable items={items} onOpen={(id) => set({ h: id })} />
          )}
        </TabsContent>
        <TabsContent value="parcels" className="mt-3">
          {tab === 'parcels' ? <PrepackStockPanel warehouseId={warehouseId} canManage /> : null}
        </TabsContent>
        <TabsContent value="templates" className="mt-3">
          {tab === 'templates' ? <PackTemplatesPanel warehouseId={warehouseId} /> : null}
        </TabsContent>
      </Tabs>

      <HandoutDrawer
        handoutId={openId}
        onClose={() => set({ h: null })}
        onTopUp={(h) => setDialog({ kind: 'topUp', handout: h })}
        onDeclare={(h) => setDialog({ kind: 'declare', handout: h })}
        onReturn={(h) => setDialog({ kind: 'return', handout: h })}
        onCloseHandout={(h) => setDialog({ kind: 'close', handout: h })}
      />

      <HandoutOpenDialog
        open={dialog?.kind === 'open' || dialog?.kind === 'topUp'}
        onClose={() => setDialog(null)}
        warehouses={warehouses}
        defaultWarehouseId={warehouseId}
        topUp={
          dialog?.kind === 'topUp'
            ? { id: dialog.handout.id, worker: dialog.handout.worker, warehouseId: dialog.handout.warehouse.id }
            : null
        }
        openHandouts={items}
        onDone={(h) => {
          refreshed(h)
          set({ h: h.id })
          void printHandoutSlip(t, h, locale)
        }}
      />
      <HandoutDeclareDialog
        open={dialog?.kind === 'declare'}
        handout={dialog?.kind === 'declare' ? dialog.handout : null}
        onClose={() => setDialog(null)}
        onDone={refreshed}
      />
      <HandoutReturnDialog
        open={dialog?.kind === 'return'}
        handout={dialog?.kind === 'return' ? dialog.handout : null}
        onClose={() => setDialog(null)}
        onDone={refreshed}
      />
      <HandoutCloseDialog
        open={dialog?.kind === 'close'}
        handout={dialog?.kind === 'close' ? dialog.handout : null}
        onClose={() => setDialog(null)}
        onDone={refreshed}
      />
    </section>
  )
}

function HandoutTable({ items, onOpen }: { items: HandoutListItem[]; onOpen: (id: string) => void }) {
  const { t } = useI18n()
  return (
    <div className="overflow-x-auto rounded-xl border border-surface-border bg-surface-2 shadow-card">
      <table className="w-full min-w-[860px] text-sm">
        <thead className="text-xs uppercase tracking-[0.04em] text-neutral-500">
          <tr>
            <th className="px-3 py-2 text-start font-medium">{t('wmsHandout.col.worker')}</th>
            <th className="px-3 py-2 text-start font-medium">{t('wmsHandout.col.status')}</th>
            <th className="px-3 py-2 text-start font-medium">{t('wmsHandout.col.opened')}</th>
            <th className="px-3 py-2 text-end font-medium">{t('wmsHandout.col.taken')}</th>
            <th className="px-3 py-2 text-end font-medium">{t('wmsHandout.col.parcels')}</th>
            <th className="px-3 py-2 text-end font-medium">{t('wmsHandout.col.returnedGood')}</th>
            <th className="px-3 py-2 text-end font-medium">{t('wmsHandout.col.returnedDamaged')}</th>
            <th className="px-3 py-2 text-end font-medium">{t('wmsHandout.col.gap')}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((h) => {
            const gap = h.totals.held + h.totals.lost
            return (
              <tr
                key={h.id}
                className={cn(
                  'cursor-pointer border-t border-neutral-100 hover:bg-neutral-50 dark:border-white/[0.06] dark:hover:bg-white/[0.03]',
                  h.status === 'CLOSED' && gap > 0 && 'bg-red-50/60 dark:bg-red-950/20',
                )}
                onClick={() => onOpen(h.id)}
              >
                <td className="px-3 py-2">
                  <Button
                    variant="link"
                    className="h-auto gap-2 p-0 text-start font-medium text-foreground"
                    onClick={(e) => {
                      e.stopPropagation()
                      onOpen(h.id)
                    }}
                  >
                    <Avatar name={h.worker.name} size="sm" />
                    <span className="truncate">{h.worker.name}</span>
                  </Button>
                  <p className="ms-8 font-mono text-xs text-neutral-500">{h.location}</p>
                </td>
                <td className="px-3 py-2">
                  <StatusBadge tone={h.status === 'OPEN' ? 'blue' : 'green'}>{t(`wmsHandout.status.${h.status}`)}</StatusBadge>
                </td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums text-neutral-600 dark:text-neutral-300">
                  {h.shiftDate} · {t(`wmsHandout.shift.${h.shift}`)} · {formatAppTime(h.openedAt)}
                </td>
                <td className="px-3 py-2 text-end tabular-nums">{h.totals.taken}</td>
                <td className={cn('px-3 py-2 text-end tabular-nums', !h.parcels && 'text-neutral-400')}>{h.parcels}</td>
                <td className={cn('px-3 py-2 text-end tabular-nums', !h.totals.returnedGood && 'text-neutral-400')}>
                  {h.totals.returnedGood}
                </td>
                <td className={cn('px-3 py-2 text-end tabular-nums', !h.totals.returnedDamaged && 'text-neutral-400')}>
                  {h.totals.returnedDamaged}
                </td>
                <td className="px-3 py-2 text-end">
                  <GapCell n={gap} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
