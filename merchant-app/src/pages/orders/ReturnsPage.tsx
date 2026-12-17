import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { PackageX, ScanLine } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { KpiStrip } from '@/components/charts'
import { CompactEmpty } from '@/components/layout/CompactEmpty'
import { PageHeaderRow, SegmentTabs } from '@/components/layout/PageHeaderRow'
import { ScanBatchModal, type ScanBatchRow } from '@/components/scan/ScanBatchModal'
import { ReturnsPageSkeleton } from '@/components/skeletons/page-skeletons'
import { Button } from '@/components/ui/button'
import { fetchOrders } from '@/lib/orders-api'
import { useI18n } from '@/lib/i18n'
import type { MessageKey } from '@/lib/i18n'
import { useOrderExactCountQuery } from '@/lib/orders-queries'
import { queryKeys } from '@/lib/query-keys'
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'

import { OrdersListView } from './OrdersListView'

const RETURN_STATUSES = ['RETURN_QC', 'RETURN_IN_TRANSIT', 'RETURNED', 'LOST'] as const
type ReturnStatus = (typeof RETURN_STATUSES)[number]
type ReturnTab = 'all' | ReturnStatus

const KPI_COPY: Record<ReturnStatus, { label: MessageKey; def: MessageKey }> = {
  RETURN_QC: { label: 'returnsUi.kpi.qc', def: 'returnsUi.kpi.qc.def' },
  RETURN_IN_TRANSIT: { label: 'returnsUi.kpi.inTransit', def: 'returnsUi.kpi.inTransit.def' },
  RETURNED: { label: 'returnsUi.kpi.restocked', def: 'returnsUi.kpi.restocked.def' },
  LOST: { label: 'returnsUi.kpi.lost', def: 'returnsUi.kpi.lost.def' },
}

export function ReturnsPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const { can } = useMyAccess(token)
  const canReceive = can('returns.manage') || can('delivery.manage') || can('orders.manage')
  const [scanOpen, setScanOpen] = useState(false)
  const [rows, setRows] = useState<ScanBatchRow[]>([])
  const [tab, setTab] = useState<ReturnTab>('all')
  const countsQ = useOrderExactCountQuery(token, scope, {}, [...RETURN_STATUSES])
  const byStatus = countsQ.data?.byStatus
  const countOf = (status: ReturnStatus) => (byStatus ? (byStatus[status] ?? 0) : null)
  const allCount = byStatus ? RETURN_STATUSES.reduce((sum, s) => sum + (byStatus[s] ?? 0), 0) : null

  // First paint: keep the route-shaped skeleton until counts + first list page resolve (one phase).
  const listBootstrapQ = useQuery({
    queryKey: scope
      ? queryKeys.orders.list(scope, {
          status: RETURN_STATUSES.join(','),
          page: 1,
          pageSize: 50,
        } as Record<string, unknown>)
      : ['orders', 'list', 'returns-boot'],
    queryFn: () =>
      fetchOrders(token!, { status: RETURN_STATUSES.join(','), page: 1, pageSize: 50 }),
    enabled: Boolean(token && scope),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  })
  const firstPaintPending =
    (countsQ.isPending && !countsQ.data) || (listBootstrapQ.isPending && !listBootstrapQ.data)

  const scanButton = canReceive ? (
    <Button type="button" variant="primary" onClick={() => setScanOpen(true)}>
      <ScanLine />
      {t('returnsUi.scan')}
      {rows.length > 0 ? (
        <span className="rounded-md bg-primary-foreground/15 px-1.5 text-body-xs tabular-nums">{rows.length}</span>
      ) : null}
    </Button>
  ) : null

  const summary = (
    <div data-skeleton-block="kpi">
      <KpiStrip
        aria-label={t('returnsUi.kpi.strip')}
        loading={!byStatus}
        items={RETURN_STATUSES.map((status) => ({
          key: status,
          label: t(KPI_COPY[status].label),
          value: countOf(status) ?? 0,
          definition: t(KPI_COPY[status].def),
          onClick: () => setTab((cur) => (cur === status ? 'all' : status)),
          active: tab === status,
        }))}
      />
    </div>
  )

  const tabs = (
    <SegmentTabs<ReturnTab>
      ariaLabel={t('returnsUi.tabs')}
      value={tab}
      onChange={setTab}
      items={[
        { id: 'all', label: t('returnsUi.tab.all'), count: allCount },
        ...RETURN_STATUSES.map((status) => ({ id: status, label: t(KPI_COPY[status].label), count: countOf(status) })),
      ]}
    />
  )

  const empty =
    allCount === 0 ? (
      <CompactEmpty
        icon={PackageX}
        title={t('returnsUi.empty.title')}
        line={t('returnsUi.empty.line')}
        action={scanButton}
      />
    ) : (
      <CompactEmpty icon={PackageX} title={t('returnsUi.empty.noMatch')} line={t('returnsUi.empty.noMatchLine')} />
    )

  if (firstPaintPending) {
    return <ReturnsPageSkeleton />
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface-1">
      <OrdersListView
        emptyKey="orders.returns.empty"
        label={t('nav.orders.returns')}
        status={tab === 'all' ? RETURN_STATUSES.join(',') : tab}
        header={<PageHeaderRow actions={scanButton} />}
        summary={summary}
        tabs={tabs}
        empty={empty}
      />
      {canReceive ? (
        <ScanBatchModal
          open={scanOpen}
          onOpenChange={setScanOpen}
          mode="returns"
          rows={rows}
          onRowsChange={setRows}
        />
      ) : null}
    </div>
  )
}