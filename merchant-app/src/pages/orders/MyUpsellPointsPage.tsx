import { useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { formatMoney } from '@afterlead/shared'
import { ChevronDown, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'

import {
  Button,
  Card,
  EmptyState,
  FilterChip,
  IndexTable as DataTable,
  KpiCard,
  PageHeader,
  StatusBadge,
  toast,
  type DataTableColumn,
  type SoftTone,
} from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { MyUpsellPointsSkeleton } from '@/components/skeletons/page-skeletons'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  PeriodPicker,
  defaultPeriodRange,
  type PeriodPresetKey,
  type PeriodValue,
} from '@/components/ui/period-picker'
import { formatAppDateTime } from '@/lib/date-format'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { resolveCodTotal } from '@/lib/money'
import {
  API_TO_UI_STATUS,
  UI_TO_API_STATUS,
  fetchOrderDetail,
  type OrderDetail,
} from '@/lib/orders-api'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import {
  amountStepTnd,
  formatAjoutLabel,
  formatUpsellPoints,
} from '@/lib/upsell-points-history'
import { fetchMyUpsellHistory, type UpsellMeHistory } from '@/lib/upsell-points-api'
import { cn } from '@/lib/utils'
import { OrderDrawer, type OrderDrawerRow } from '@/pages/orders/OrderDrawer'
import type { OrderUiStatus } from '@/pages/orders/order-actions'
import { orderListStatusLabel, orderRowStatusTone } from '@/pages/orders/order-status-label'
import { useStageLabel } from '@/lib/stage-label'

const PERIOD_PRESETS: PeriodPresetKey[] = ['month', 'lastMonth', '30d']
const STATUS_FILTERS = ['ALL', 'PENDING', 'VALIDATED', 'CANCELLED'] as const
type StatusFilter = (typeof STATUS_FILTERS)[number]

const STATUS_TONE: Record<string, SoftTone> = {
  PENDING: 'warning',
  VALIDATED: 'success',
  PAID: 'success',
  CANCELLED: 'critical',
}

const PAGE_WRAP = 'mx-auto w-full max-w-[960px] space-y-4'

function periodRange(value: PeriodValue) {
  if (value.preset === 'custom' && value.from && value.to) {
    return { from: value.from, to: value.to }
  }
  return defaultPeriodRange(value.preset)
}

function orderNumber(externalNumber: string | null, orderId: string) {
  const raw = (externalNumber ?? '').replace(/^#+/, '').trim()
  return `#${raw || orderId.slice(0, 8)}`
}

function detailToDrawerRow(detail: OrderDetail): OrderDrawerRow {
  const cod = resolveCodTotal({ total: detail.total, shippingFee: detail.shippingFee })
  const raw = detail.externalNumber?.replace(/^#+/, '').trim()
  return {
    internalId: detail.id,
    id: raw || detail.id,
    customer: detail.customerName || '—',
    phone: detail.phone || '',
    city: detail.city || '—',
    governorate: detail.governorate,
    address: detail.address || '',
    status: (API_TO_UI_STATUS[detail.status] as OrderUiStatus) || 'pending',
    cancelReason: detail.cancelReason ?? null,
    total: formatMoney(cod.total, detail.currency),
    fee: formatMoney(cod.fee, detail.currency),
    subtotal: formatMoney(detail.linesSubtotal ?? 0, detail.currency),
    discount:
      (detail.discount ?? 0) > 0 ? `−${formatMoney(detail.discount ?? 0, detail.currency)}` : null,
    discountLabel: detail.discountLabel ?? null,
    date: formatAppDateTime(detail.createdAt),
    createdAt: detail.createdAt,
    source: detail.connection?.name || detail.source || '—',
    sourceRaw: detail.source || null,
    channelName: detail.salesChannel?.name ?? null,
    boutiqueName: detail.boutique?.name ?? null,
    isCod: detail.isCod,
    articleCount: detail.lines?.length ?? 0,
  }
}

export function MyUpsellPointsPage() {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const scope = useQueryScope()
  const stageLabel = useStageLabel()
  const [period, setPeriod] = useState<PeriodValue>({ preset: 'month' })
  const [status, setStatus] = useState<StatusFilter>('ALL')
  const [howOpen, setHowOpen] = useState(true)
  const range = periodRange(period)

  const historyQ = useQuery({
    queryKey:
      scope
        ? queryKeys.confirmation.upsellMe(scope, { from: range.from, to: range.to, status })
        : ['confirmation', 'upsellMe', 'idle'],
    queryFn: () => fetchMyUpsellHistory(token!, { from: range.from, to: range.to, status }),
    enabled: Boolean(token && scope),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  })

  const data = historyQ.data
  const [openOrderId, setOpenOrderId] = useState<string | null>(null)
  const [drawerNotes, setDrawerNotes] = useState('')
  const [drawerInternalNote, setDrawerInternalNote] = useState('')

  const detailQ = useQuery({
    queryKey:
      scope && openOrderId
        ? queryKeys.orders.detail(scope, openOrderId)
        : ['orders', 'detail', 'idle'],
    queryFn: () => fetchOrderDetail(token!, openOrderId!),
    enabled: Boolean(token && scope && openOrderId),
    staleTime: 15_000,
  })

  const drawerOrder = detailQ.data ? detailToDrawerRow(detailQ.data) : null

  useEffect(() => {
    if (!detailQ.data) return
    setDrawerNotes(detailQ.data.deliveryNote?.trim() || detailQ.data.shippingNotes?.trim() || '')
    setDrawerInternalNote(detailQ.data.internalNote?.trim() || '')
  }, [detailQ.data])

  useEffect(() => {
    if (!detailQ.isError || !openOrderId) return
    toast.error(t('upsell.me.orderError'))
    setOpenOrderId(null)
  }, [detailQ.isError, openOrderId, t])

  const columns = useMemo((): Array<DataTableColumn<UpsellMeHistory['rows'][number]>> => {
    return [
      {
        id: 'date',
        header: t('upsell.me.col.date'),
        cell: (r) => formatAppDateTime(r.createdAt),
        sortValue: (r) => r.createdAt,
      },
      {
        id: 'order',
        header: t('upsell.me.col.order'),
        cell: (r) => (
          <button
            type="button"
            className="font-medium text-content hover:underline"
            onClick={(e) => {
              e.stopPropagation()
              setOpenOrderId(r.orderId)
            }}
          >
            {orderNumber(r.externalNumber, r.orderId)}
          </button>
        ),
        sortValue: (r) => r.externalNumber || r.orderId,
      },
      {
        id: 'ajout',
        header: t('upsell.me.col.ajout'),
        cell: (r) => formatAjoutLabel(r.ajout, t),
      },
      {
        id: 'points',
        header: t('upsell.me.col.points'),
        align: 'end',
        primary: true,
        cell: (r) => `+${formatUpsellPoints(r.points)}`,
        sortValue: (r) => r.points,
      },
      {
        id: 'status',
        header: t('upsell.me.col.status'),
        cell: (r) => (
          <StatusBadge tone={STATUS_TONE[r.status] ?? 'neutral'}>
            {t(`upsell.me.status.${r.status}` as MessageKey)}
          </StatusBadge>
        ),
      },
      {
        id: 'validatedAt',
        header: t('upsell.me.col.validatedAt'),
        cell: (r) => (r.validatedAt ? formatAppDateTime(r.validatedAt) : '—'),
        sortValue: (r) => r.validatedAt ?? '',
      },
    ]
  }, [t])

  if ((!data && historyQ.isPending) || (!scope && !historyQ.data)) {
    return <MyUpsellPointsSkeleton />
  }

  const periodEmpty = Boolean(data && data.kpis.validatedPoints + data.kpis.pendingPoints + data.kpis.cancelledPoints === 0 && data.rows.length === 0 && status === 'ALL')
  const thisMonth = period.preset === 'month'

  return (
    <div className={PAGE_WRAP}>
      <PageHeader
        title={t('upsell.points.myPoints')}
        secondaryActions={
          <PeriodPicker
            presets={PERIOD_PRESETS}
            allowCustom
            size="sm"
            align="end"
            ariaLabel={t('upsell.me.period')}
            value={period}
            onChange={setPeriod}
          />
        }
      />
      <p className="-mt-3 text-body-md text-content-secondary">{t('upsell.me.subtitle')}</p>

      {historyQ.error ? (
        <p className="text-body-md text-destructive">{t('upsell.me.loadError')}</p>
      ) : null}

      {data ? (
        <>
          <Card className="p-5">
            <p className="text-body-sm font-medium text-content-secondary">{t('upsell.me.heroLabel')}</p>
            <p className="mt-1 text-display-lg font-semibold tracking-tight tabular-nums text-content">
              {formatUpsellPoints(data.kpis.validatedPoints)}
              <span className="ms-2 text-body-lg font-medium text-content-secondary">
                {t('upsell.me.pts')}
              </span>
            </p>
            <p className="mt-2 text-body-md text-content">
              {t('upsell.me.payroll', { amount: formatMoney(data.convertedValidatedTnd) })}
            </p>
            <p className="mt-1 text-body-sm text-content-secondary">
              {t('upsell.me.pendingLine', { n: formatUpsellPoints(data.kpis.pendingPoints) })}
            </p>
          </Card>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard
              className="min-h-[96px]"
              label={t('upsell.me.kpi.validated')}
              value={formatUpsellPoints(data.kpis.validatedPoints)}
            />
            <KpiCard
              className="min-h-[96px]"
              label={t('upsell.me.kpi.pending')}
              value={formatUpsellPoints(data.kpis.pendingPoints)}
              hint={t('upsell.me.kpi.pendingHint')}
            />
            <KpiCard
              className="min-h-[96px]"
              label={t('upsell.me.kpi.cancelled')}
              value={formatUpsellPoints(data.kpis.cancelledPoints)}
              hint={t('upsell.me.kpi.cancelledHint')}
            />
            <KpiCard
              className="min-h-[96px]"
              label={t('upsell.me.kpi.withAdd')}
              value={String(data.kpis.ordersWithAdd)}
              hint={t('upsell.me.kpi.withAddHint', { rate: data.kpis.addRate })}
            />
          </div>

          <Collapsible open={howOpen} onOpenChange={setHowOpen}>
            <Card>
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-3 text-start"
                >
                  <h2 className="text-heading-md text-content">{t('upsell.me.howTitle')}</h2>
                  <ChevronDown
                    className={cn(
                      'size-4 shrink-0 text-content-secondary transition-transform',
                      howOpen && 'rotate-180',
                    )}
                  />
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <HowIEarn rules={data.rules} />
              </CollapsibleContent>
            </Card>
          </Collapsible>

          {periodEmpty ? (
            <Card>
              <EmptyState
                icon={Sparkles}
                title={t(thisMonth ? 'upsell.me.empty.title' : 'upsell.me.empty.titlePeriod')}
                description={t('upsell.me.empty.desc')}
                action={
                  <Button asChild>
                    <Link to="/app/orders/confirmation">{t('upsell.me.empty.back')}</Link>
                  </Button>
                }
              />
            </Card>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {STATUS_FILTERS.map((key) => (
                  <FilterChip
                    key={key}
                    selected={status === key}
                    onClick={() => setStatus(key)}
                  >
                    {t(
                      key === 'ALL'
                        ? 'upsell.me.filter.all'
                        : (`upsell.me.filter.${key.toLowerCase()}` as MessageKey),
                    )}
                  </FilterChip>
                ))}
              </div>
              <DataTable
                rows={data.rows}
                columns={columns}
                rowKey={(r) => r.id}
                pageSize={20}
                title={t('upsell.me.ledger')}
                emptyTitle={t('upsell.me.filterEmpty')}
                aria-label={t('upsell.me.ledger')}
                loading={historyQ.isFetching && !data}
              />
            </div>
          )}
        </>
      ) : null}

      <OrderDrawer
        open={openOrderId != null}
        onOpenChange={(open) => {
          if (!open) setOpenOrderId(null)
        }}
        order={drawerOrder}
        detail={detailQ.data ?? null}
        detailLoading={detailQ.isPending}
        statusLabel={
          drawerOrder
            ? orderListStatusLabel(drawerOrder, t, stageLabel, UI_TO_API_STATUS)
            : ''
        }
        statusTone={drawerOrder ? orderRowStatusTone(drawerOrder) : 'stone'}
        role={user?.membershipRole}
        drawerNotes={drawerNotes}
        drawerInternalNote={drawerInternalNote}
        onNotesChange={setDrawerNotes}
        onInternalNoteChange={setDrawerInternalNote}
        onNotesBlur={() => undefined}
        onInternalNoteBlur={() => undefined}
        onPackageOpenChange={() => undefined}
        onAction={() => undefined}
      />
    </div>
  )
}

function HowIEarn({ rules }: { rules: UpsellMeHistory['rules'] }) {
  const { t } = useI18n()
  if (!rules.enabled) {
    return <p className="mt-3 text-body-md text-content-secondary">{t('upsell.me.how.disabled')}</p>
  }
  const tndPerPoint = formatMoney(rules.tndPerPoint)
  const amountStep = amountStepTnd(rules.pointsPerTndAdded)
  return (
    <div className="mt-3 space-y-1">
      {rules.method === 'QUANTITY'
        ? rules.quantitySteps.map((step) => (
            <div
              key={`${step.from}-${step.to ?? 'more'}`}
              className="flex items-center gap-2 border-t border-surface-border-subtle py-2 first:border-t-0"
            >
              <span className="rounded-md bg-surface-secondary px-2 py-0.5 text-body-sm font-medium tabular-nums">
                {step.to == null
                  ? t('upsell.me.how.beyond', { units: step.from })
                  : t('upsell.me.how.step', { from: step.from, to: step.to })}
              </span>
              <span className="ms-auto text-body-md font-semibold tabular-nums text-content">
                {t('upsell.me.how.stepPts', { n: formatUpsellPoints(step.points) })}
              </span>
            </div>
          ))
        : (
            <p className="text-body-md text-content">
              {t('upsell.me.how.amount', { amount: formatMoney(amountStep) })}
            </p>
          )}
      {rules.fixedPointsQuantityUpsell > 0 ? (
        <p className="text-body-md text-content">
          {t('upsell.me.how.bonusQty', { n: rules.fixedPointsQuantityUpsell })}
        </p>
      ) : null}
      {rules.fixedPointsCrossSell > 0 ? (
        <p className="text-body-md text-content">
          {t('upsell.me.how.bonusCross', { n: rules.fixedPointsCrossSell })}
        </p>
      ) : null}
      {rules.fixedPointsUpgrade > 0 ? (
        <p className="text-body-md text-content">
          {t('upsell.me.how.bonusUpgrade', { n: rules.fixedPointsUpgrade })}
        </p>
      ) : null}
      {rules.productBonuses.map((bonus, i) => (
        <p key={`${bonus.productId ?? bonus.sku ?? i}`} className="text-body-md text-content">
          {t('upsell.me.how.productBonus', {
            title: bonus.title || bonus.sku || t('upsell.me.ajout.bonusPlain'),
            n: bonus.points,
          })}
        </p>
      ))}
      {rules.hasProductOverrides ? (
        <p className="text-body-sm text-content-secondary">{t('upsell.me.how.overrides')}</p>
      ) : null}
      <p className="pt-2 text-body-sm text-content-secondary">
        {t('upsell.me.how.pointWorth', { amount: tndPerPoint })}
        {' · '}
        {rules.validateOn === 'COD_COLLECTED'
          ? t('upsell.me.how.validatedCod')
          : t('upsell.me.how.validatedDelivered')}
      </p>
    </div>
  )
}
