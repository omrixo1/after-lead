import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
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
        <h1 className="text-[18px] font-semibold">{t('pos.sales.title')}</h1>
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

      <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-surface-border bg-surface-2 shadow-card">
        <table className="w-full min-w-[720px] text-start text-[13px]">
          <thead className="border-b border-neutral-200 text-neutral-500 dark:border-neutral-700">
            <tr>
              <th className="px-3 py-2 font-medium">{t('pos.sales.number')}</th>
              <th className="px-3 py-2 font-medium">{t('pos.sales.time')}</th>
              <th className="px-3 py-2 font-medium">{t('pos.sales.customer')}</th>
              <th className="px-3 py-2 font-medium">{t('pos.sales.total')}</th>
              <th className="px-3 py-2 font-medium">{t('pos.sales.method')}</th>
              <th className="px-3 py-2 font-medium">{t('pos.sales.seller')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((s) => (
              <tr key={s.id} className="border-b border-neutral-100 dark:border-neutral-800">
                <td className="px-3 py-2">
                  <Link className="font-medium text-primary hover:underline" to={`/app/pos/ventes/${s.id}`}>
                    {s.number}
                  </Link>
                </td>
                <td className="px-3 py-2 tabular-nums text-neutral-600">
                  {formatAppTime(s.createdAt)}
                </td>
                <td className="px-3 py-2">{s.customerName}</td>
                <td className="px-3 py-2 tabular-nums font-medium">{formatPosMoney(s.total)}</td>
                <td className="px-3 py-2">
                  {s.paymentMethod === 'CASH' ? t('pos.pay.cash') : t('pos.pay.other')}
                </td>
                <td className="px-3 py-2 text-neutral-600">{s.sellerName ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length === 0 ? (
          <p className="p-8 text-center text-[13px] text-neutral-500">{t('pos.sales.empty')}</p>
        ) : null}
      </div>

      <Dialog open={closeOpen && summary != null} onOpenChange={setCloseOpen}>
        <DialogContent className="max-w-md bg-surface-2 p-5">
          {summaryShown ? (
            <>
            <DialogTitle className="text-[16px] font-semibold tracking-normal">{t('pos.sales.close')}</DialogTitle>
            <DialogDescription className="mt-1 text-[13px] text-neutral-500">{summaryShown.sessionDate}</DialogDescription>
            <dl className="mt-4 space-y-2 text-[13px]">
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
            <label className="mt-4 block">
              <span className="text-[12px] text-neutral-500">{t('pos.close.cashCounted')}</span>
              <input
                className="mt-1 h-10 w-full rounded-xl border border-neutral-200 px-3 dark:border-neutral-700 dark:bg-neutral-950"
                type="number"
                step="0.001"
                value={cashCounted}
                onChange={(e) => setCashCounted(e.target.value)}
              />
            </label>
            <p className="mt-2 text-[13px]">
              {t('pos.close.difference')}:{' '}
              <strong className="tabular-nums">
                {formatPosMoney(Number(cashCounted || 0) - summaryShown.cashExpected)}
              </strong>
            </p>
            <div className="mt-4 flex gap-2">
              <Button type="button" variant="secondary" className="flex-1" onClick={() => setCloseOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                variant="primary"
                className="flex-1"
                onClick={() => {
                  if (!token) return
                  void submitPosClose(token, {
                    deviceKey,
                    cashCounted: Number(cashCounted),
                  }).then(() => {
                    setCloseOpen(false)
                    void refresh()
                  })
                }}
              >
                {t('common.save')}
              </Button>
            </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* keep can referenced for cancel on detail */}
      <span className="sr-only">{can('pos.cancel') ? '1' : '0'}</span>
    </div>
  )
}

export function PosSaleDetailPage() {
  const { id = '' } = useParams()
  const { t } = useI18n()
  const { token } = useAuth()
  const { can } = useMyAccess(token)
  const deviceKey = usePosDeviceKey()
  const navigate = useNavigate()
  const [sale, setSale] = useState<PosSale | null>(null)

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
        className="mb-4 text-[13px] text-neutral-500"
        onClick={() => navigate('/app/pos/ventes')}
      >
        ← {t('pos.sales.title')}
      </button>
      <div className="rounded-2xl border border-surface-border bg-surface-2 shadow-card p-5">
        <h1 className="text-[18px] font-semibold">{sale.number}</h1>
        <p className="mt-1 text-[13px] text-neutral-500">
          {formatAppDateTime(sale.createdAt)} · {sale.customerName}
        </p>
        <p className="mt-4 text-[28px] font-semibold tabular-nums">{formatPosMoney(sale.total)}</p>
        <p className="text-[13px] text-neutral-500">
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
                if (!token || !window.confirm(t('pos.sales.cancelConfirm'))) return
                void cancelPosSale(token, sale.id).then((next) => setSale(next))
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
        'h-8 rounded-full px-3 text-[12px] font-medium',
        active
          ? 'bg-primary text-primary-foreground'
          : 'border border-neutral-200 bg-surface-2 dark:border-neutral-700',
      )}
    >
      {children}
    </button>
  )
}
