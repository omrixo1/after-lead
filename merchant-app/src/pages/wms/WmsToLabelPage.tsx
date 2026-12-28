import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { Button, Input, KpiCard, PageHeader, toast } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { NoActiveCarrierBanner } from '@/components/livreur/NoActiveCarrierBanner'
import { PassToIntigoBanner } from '@/components/livreur/PassToIntigoBanner'
import { SenderAddressBanner } from '@/components/sender/SenderAddressBanner'
import { SenderAddressDialog } from '@/components/sender/SenderAddressDialog'
import { useSenderAddressStatus } from '@/components/sender/use-sender-address'
import { WmsToLabelSkeleton } from '@/components/skeletons/page-skeletons'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { printLabelsFromClick } from '@/lib/shipping-api'
import { useQueryScope } from '@/lib/use-query-scope'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import {
  fetchParcelStation,
  scanParcelLabel,
  type ParcelStation,
} from '@/lib/wms-handout-api'

import { ParcelModeHeaderMeta } from './ParcelModeHeaderMeta'

/** Entrepôt › À étiqueter (PARCEL_ONLY). */
export function WmsToLabelPage() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t } = useI18n()
  const { warehouseId, loading: whLoading } = useWmsWarehouse()
  const [bag, setBag] = useState('')
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const [senderOpen, setSenderOpen] = useState(false)
  const senderAddress = useSenderAddressStatus()

  const stationQ = useQuery({
    queryKey: scope ? queryKeys.orders.wmsHandouts(scope, 'station', warehouseId ?? 'all') : ['orders', 'handouts', 'station', 'off'],
    queryFn: () => fetchParcelStation(token!, warehouseId),
    enabled: Boolean(token && scope && !whLoading),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  })

  const data = stationQ.data
  const orderIds = useMemo(() => data?.items.map((o) => o.orderId) ?? [], [data])

  if (stationQ.isPending && !data) return <WmsToLabelSkeleton />

  async function printAll() {
    if (!token || !orderIds.length) return
    if (senderAddress.missing) {
      setSenderOpen(true)
      return
    }
    setBusy(true)
    try {
      await printLabelsFromClick(token, orderIds)
      if (scope) void qc.invalidateQueries({ queryKey: queryKeys.orders.wmsHandouts(scope) })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  async function submitScan() {
    if (!token || !bag.trim() || !label.trim()) return
    setBusy(true)
    try {
      const res = await scanParcelLabel(token, { labelBarcode: label.trim(), parcelBarcode: bag.trim(), warehouseId })
      toast.success(t('parcelMode.scan.ok', { ref: res.externalNumber || res.trackingNumber || '' }))
      setBag('')
      setLabel('')
      if (scope) void qc.invalidateQueries({ queryKey: queryKeys.orders.wmsHandouts(scope) })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  const station: ParcelStation | undefined = data

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3 overflow-auto bg-surface-1 p-3 sm:p-4">
      <SenderAddressBanner />
      <NoActiveCarrierBanner />
      <PassToIntigoBanner />
      {token ? (
        <SenderAddressDialog token={token} open={senderOpen} lockClose onOpenChange={setSenderOpen} />
      ) : null}
      <PageHeader
        title={t('parcelMode.toLabel.title')}
        help={t('parcelMode.toLabel.help')}
        meta={<ParcelModeHeaderMeta />}
        className="mb-0"
        primaryAction={
          <Button size="sm" onClick={() => void printAll()} disabled={!orderIds.length || busy} loading={busy}>
            <Printer className="size-4" />
            {t('parcelMode.print')}
          </Button>
        }
      />

      {station?.setup.missing.length ? (
        <section className="rounded-xl border border-surface-border bg-surface-2 px-3 py-2 shadow-card">
          <p className="text-body-md font-medium">{t('parcelMode.setup.title')}</p>
          <ul className="mt-1 list-disc ps-5 text-body-sm text-content-secondary">
            {station.setup.missing.map((m) => (
              <li key={m.id}>
                {m.id === 'templates'
                  ? t('parcelMode.setup.templates', { n: m.count ?? 0 })
                  : t(m.id === 'sender' ? 'parcelMode.setup.sender' : 'parcelMode.setup.carrier')}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <KpiCard label={t('parcelMode.kpi.free')} value={station?.counters.freeBags ?? 0} />
        <KpiCard label={t('parcelMode.kpi.toLabel')} value={station?.counters.toLabel ?? 0} />
        <KpiCard label={t('parcelMode.kpi.shortage')} value={station?.counters.shortageOrders ?? 0} />
        <KpiCard label={t('parcelMode.kpi.ready')} value={station?.counters.readyToShip ?? 0} />
      </div>

      <section className="rounded-xl border border-surface-border bg-surface-2 p-3 shadow-card">
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <Input
            value={bag}
            onChange={(e) => setBag(e.target.value)}
            placeholder={t('parcelMode.scan.bag')}
            aria-label={t('parcelMode.scan.bag')}
          />
          <Input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={t('parcelMode.scan.label')}
            aria-label={t('parcelMode.scan.label')}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submitScan()
            }}
          />
          <Button size="sm" onClick={() => void submitScan()} disabled={!bag.trim() || !label.trim() || busy}>
            {t('parcelMode.scan.submit')}
          </Button>
        </div>
      </section>

      {station?.shortages.length ? (
        <section className="rounded-xl border border-surface-border bg-surface-2 shadow-card">
          <header className="border-b border-surface-border px-3 py-2 text-body-md font-medium">{t('parcelMode.shortage.title')}</header>
          <ul className="divide-y divide-surface-border">
            {station.shortages.map((f) => (
              <li key={f.templateId ?? f.name} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1 truncate">{f.name}</span>
                <span className="text-body-sm text-content-secondary">{t('parcelMode.shortage.bags', { n: f.bags })}</span>
                <Button asChild size="sm" variant="secondary">
                  <Link to="/app/wms/dotations?new=orders">{t('parcelMode.shortage.launch')}</Link>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!station?.groups.length ? (
        <p className="px-1 text-body-md text-muted-foreground">{t('parcelMode.empty.toLabel')}</p>
      ) : (
        station.groups.map((g) => (
          <section key={g.key} className="overflow-hidden rounded-xl border border-surface-border bg-surface-2 shadow-card">
            <header className="flex items-center justify-between border-b border-surface-border px-3 py-2">
              <h2 className="text-body-md font-medium">{g.name}</h2>
              <span className="text-body-sm text-content-secondary">
                {g.orders.length === 1 ? t('parcelMode.group.orders.one') : t('parcelMode.group.orders', { n: g.orders.length })}
              </span>
            </header>
            <table className="w-full text-body-sm">
              <thead>
                <tr className="text-start text-content-secondary">
                  <th className="px-3 py-2 font-medium">{t('parcelMode.col.order')}</th>
                  <th className="px-3 py-2 font-medium">{t('parcelMode.col.client')}</th>
                  <th className="px-3 py-2 font-medium">{t('parcelMode.col.bag')}</th>
                  <th className="px-3 py-2 font-medium">{t('parcelMode.col.carrier')}</th>
                </tr>
              </thead>
              <tbody>
                {g.orders.map((o) => (
                  <tr key={o.orderId} className="border-t border-surface-border">
                    <td className="px-3 py-2 tabular-nums">{o.externalNumber || o.orderId.slice(0, 8)}</td>
                    <td className="px-3 py-2">{o.customerName || t('parcelMode.dash')}</td>
                    <td className="px-3 py-2">
                      {o.bags.map((b) => t('parcelMode.bag.qty', { n: b.qty, name: b.name })).join(t('parcelMode.bag.join'))}
                    </td>
                    <td className="px-3 py-2">{o.carrier?.name || t('parcelMode.dash')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))
      )}
    </div>
  )
}
