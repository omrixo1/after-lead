import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { IndexTable as DataTable, type DataTableColumn, useConfirm } from '@afterlead/ui'
import { Button } from '@/components/ui/button'
import { Dialog, ModalBody, ModalContent, ModalFieldLabel, ModalFooter, ModalHeader } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { usePageLocationDetail } from '@/components/layout/page-location-detail'
import { useI18n } from '@/lib/i18n'
import { useRetainedValue } from '@afterlead/ui'
import { formatPosMoney } from '@/lib/pos-money'
import {
  cancelPosSale,
  getPosClose,
  getPosRegister,
  getPosSale,
  listPosSales,
  submitPosClose,
  type PosSale,
} from '@/lib/pos-api'
import { useMyAccess } from '@/lib/use-my-access'
import { printPosReceipt } from '@/print/pos-receipt'
import { cn } from '@/lib/utils'
import { usePosDeviceKey } from '@/pages/pos/pos-device'
import { formatAppDateTime, formatAppTime } from '@/lib/date-format'

export function PosSalesPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const { can } = useMyAccess(token)
  const deviceKey = usePosDeviceKey()
  const [items, setItems] = useState<PosSale[]>([])
  const [todayOnly, setTodayOnly] = useState(true)
  const [deviceOnly, setDeviceOnly] = useState(true)
  const [closeOpen, setCloseOpen] = useState(false)
  const [cashCounted, setCashCounted] = useState('')
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof getPosClose>> | null>(null)
  const summaryShown = useRetainedValue(closeOpen ? summary : null)

  async function refresh() {
    if (!token) return
    const res = await listPosSales(token, {
      today: todayOnly,
      deviceKey: deviceOnly ? deviceKey : undefined,
      limit: 80,
    })
    setItems(res.items)
  }

  useEffect(() => {
    void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, todayOnly, deviceOnly, deviceKey])

  const saleColumns = useMemo((): Array<DataTableColumn<PosSale>> => {
    return [
      {
        id: 'number',
        header: t('pos.sales.number'),
        cell: (s) => (
          <Link className="font-medium text-primary hover:underline" to={`/app/pos/ventes/${s.id}`}>
            {s.number}
          </Link>
        ),
      },
      {
        id: 'time',
        header: t('pos.sales.time'),
        cell: (s) => (
          <span className="text-neutral-600">{formatAppTime(s.createdAt)}</span>
        ),
      },
      { id: 'customer', header: t('pos.sales.customer'), cell: (s) => s.customerName },
      {
        id: 'total',
        header: t('pos.sales.total'),
        align: 'end',
        primary: true,
        cell: (s) => formatPosMoney(s.total),
      },
      {
        id: 'method',
        header: t('pos.sales.method'),
        cell: (s) => (s.paymentMethod === 'CASH' ? t('pos.pay.cash') : t('pos.pay.other')),
      },
      {
        id: 'seller',
        header: t('pos.sales.seller'),
        cell: (s) => <span className="text-neutral-600">{s.sellerName ?? '—'}</span>,
      },
    ]
  }, [t])

  async function openClose() {
    if (!token) return
    const s = await getPosClose(token, deviceKey)
    setSummary(s)
    setCashCounted(String(s.cashExpected))
    setCloseOpen(true)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-heading-lg">{t('pos.sales.title')}</h1>
        <div className="flex flex-wrap gap-2">
          <FilterChip active={todayOnly} onClick={() => setTodayOnly((v) => !v)}>
            {t('pos.sales.today')}
          </FilterChip>
          <FilterChip active={deviceOnly} onClick={() => setDeviceOnly((v) => !v)}>
            {t('pos.sales.thisRegister')}
          </FilterChip>
          <Button type="button" variant="secondary" size="sm" onClick={() => void openClose()}>
            {t('pos.sales.close')}
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1">
        <DataTable
          className="h-full"
          rows={items}
          columns={saleColumns}
          rowKey={(s) => s.id}
          pageSize={Math.max(items.length, 1)}
          emptyTitle={t('pos.sales.empty')}
          aria-label={t('pos.sales.title')}
        />
      </div>

      <Dialog open={closeOpen && summary != null} onOpenChange={setCloseOpen}>
        <ModalContent size="sm">
          {summaryShown ? (
            <>
            <ModalHeader title={t('pos.sales.close')} description={summaryShown.sessionDate} onClose={() => setCloseOpen(false)} />
            <ModalBody>
            <dl className="space-y-2 text-body-md">
              <div className="flex justify-between">
                <dt>{t('pos.close.salesCount')}</dt>
                <dd className="tabular-nums font-medium">{summaryShown.salesCount}</dd>
              </div>
              <div className="flex justify-between">
                <dt>{t('pos.close.cashExpected')}</dt>
                <dd className="tabular-nums font-medium">{formatPosMoney(summaryShown.cashExpected)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>{t('pos.close.otherExpected')}</dt>
                <dd className="tabular-nums">{formatPosMoney(summaryShown.otherExpected)}</dd>
              </div>
            </dl>
            <div className="mt-4">
              <ModalFieldLabel htmlFor="pos-close-cash">{t('pos.close.cashCounted')}</ModalFieldLabel>
              <Input
                id="pos-close-cash"
                type="number"
                step="0.001"
                value={cashCounted}
                onChange={(e) => setCashCounted(e.target.value)}
              />
            </div>
            <p className="mt-2 text-body-md">
              {t('pos.close.difference')}:{' '}
              <strong className="tabular-nums">
                {formatPosMoney(Number(cashCounted || 0) - summaryShown.cashExpected)}
              </strong>
            </p>
            </ModalBody>
            <ModalFooter
              cancelLabel={t('common.cancel')}
              onCancel={() => setCloseOpen(false)}
              confirmLabel={t('common.save')}
              onConfirm={() => {
                if (!token) return
                void submitPosClose(token, {
                  deviceKey,
                  cashCounted: Number(cashCounted),
                }).then(() => {
                  setCloseOpen(false)
                  void refresh()
                })
              }}
            />
            </>
          ) : null}
        </ModalContent>
      </Dialog>

      {/* keep can referenced for cancel on detail */}
      <span className="sr-only">{can('pos.cancel') ? '1' : '0'}</span>
    </div>
  )
}

export function PosSaleDetailPage() {
  const { id = '' } = useParams()
  const { t } = useI18n()
  const confirm = useConfirm()
  const { token } = useAuth()
  const { can } = useMyAccess(token)
  const deviceKey = usePosDeviceKey()
  const navigate = useNavigate()
  const [sale, setSale] = useState<PosSale | null>(null)
  usePageLocationDetail(sale?.number ?? null)

  useEffect(() => {
    if (!token || !id) return
    void getPosSale(token, id).then(setSale).catch(() => setSale(null))
  }, [token, id])

  if (!sale) {
    return <div className="p-6 text-sm text-neutral-500">{t('common.loading')}</div>
  }

  return (
    <div className="mx-auto w-full max-w-lg p-6">
      <button
        type="button"
        className="mb-4 text-button text-neutral-500"
        onClick={() => navigate('/app/pos/ventes')}
      >
        ← {t('pos.sales.title')}
      </button>
      <div className="rounded-2xl border border-surface-border bg-surface-2 shadow-card p-5">
        <h1 className="text-heading-lg">{sale.number}</h1>
        <p className="mt-1 text-page-title text-neutral-500">
          {formatAppDateTime(sale.createdAt)} · {sale.customerName}
        </p>
        <p className="mt-4 text-display-sm tabular-nums">{formatPosMoney(sale.total)}</p>
        <p className="text-body-md text-neutral-500">
          {sale.paymentMethod === 'CASH' ? t('pos.pay.cash') : t('pos.pay.other')}
          {sale.sellerName ? ` · ${sale.sellerName}` : ''}
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => {
              if (!token) return
              void getPosRegister(token, deviceKey)
                .catch(() => null)
                .then((reg) => printPosReceipt(sale, { documentLocale: reg?.documentLocale }))
            }}>
            {t('pos.sales.reprint')}
          </Button>
          {can('pos.cancel') && sale.status !== 'CANCELLED' ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                if (!token) return
                void confirm({
                  title: t('pos.sales.cancelConfirm'),
                  tone: 'danger',
                  confirmLabel: t('pos.sales.cancel'),
                  cancelLabel: t('common.cancel'),
                }).then((ok) => {
                  if (ok) void cancelPosSale(token, sale.id).then((next) => setSale(next))
                })
              }}
            >
              {t('pos.sales.cancel')}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'h-8 rounded-full px-3 text-body-sm',
        active
          ? 'bg-primary text-primary-foreground'
          : 'border border-neutral-200 bg-surface-2 dark:border-neutral-700',
      )}
    >
      {children}
    </button>
  )
}
