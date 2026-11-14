import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { useQueryClient } from '@tanstack/react-query'
import { toast } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { WmsPackStationSkeleton } from '@/components/skeletons/page-skeletons'
import { WmsMyStats } from '@/components/wms/WmsMyStats'
import { WmsOfflineBanner } from '@/components/wms/WmsOfflineBanner'
import { WmsPackPanel } from '@/components/wms/WmsPackPanel'
import { WmsPackQueue } from '@/components/wms/WmsPackQueue'
import { WmsStation } from '@/components/wms/WmsStation'
import { useWmsPackSession } from '@/components/wms/useWmsPackSession'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { useMyAccess } from '@/lib/use-my-access'
import { useOrdersSse, useWmsPackQueueQuery } from '@/lib/orders-queries'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import { cn } from '@/lib/utils'
import { fetchWmsPackQueue } from '@/lib/inventory-api'
import { fetchShippingSettings, verifyScan } from '@/lib/shipping-api'
import { MyHandoutStrip } from '@/pages/wms/handouts/MyHandoutStrip'
import { OrderPrepackBanner } from '@/pages/wms/handouts/OrderPrepackBanner'
import { nextPackOrder, stationOrderRef } from '@/pages/wms/next-order'
import {
  ensureLotForOrder,
  getCurrentLot,
  type ShipmentLotRow,
} from '@/lib/shipping-lots-api'

/**
 * Station colisage plein écran — même checklist que le scan « En préparation ».
 * Bordereau → articles → (lot si lotsEnabled).
 */
export function WmsPackPage() {
  const { token } = useAuth()
  const { t } = useI18n()
  const [params, setParams] = useSearchParams()
  const orderIdParam = params.get('orderId')?.trim() || ''
  const [inputOrder, setInputOrder] = useState(orderIdParam)
  const [scan, setScan] = useState('')
  const [lotsEnabled, setLotsEnabled] = useState(false)
  const [currentLot, setCurrentLot] = useState<ShipmentLotRow | null>(null)
  const { access, can } = useMyAccess(token)
  const canManualConfirm = Boolean(access?.isAdmin || can('wms.pack.manual_confirm'))
  const queryScope = useQueryScope()
  const queryClient = useQueryClient()
  const { warehouseId, loading: whLoading } = useWmsWarehouse()
  const queueQ = useWmsPackQueueQuery(token, queryScope, warehouseId, !orderIdParam && !whLoading)
  useOrdersSse(token, queryScope)
  const [openingId, setOpeningId] = useState<string | null>(null)

  const session = useWmsPackSession({
    token,
    autoCompleteOnAllDone: false,
    onPassed: () => {
      if (queryScope) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.orders.packQueue(queryScope, warehouseId) })
      }
      if (!token || !lotsEnabled || !orderIdParam) return
      void ensureLotForOrder(token, {
        orderId: orderIdParam,
        preferredLotId: currentLot?.id,
      })
        .then((lot) => setCurrentLot(lot))
        .catch(() => undefined)
    },
  })

  useEffect(() => {
    if (!token) return
    void fetchShippingSettings(token)
      .then(async (s) => {
        const on = s.lotsEnabled === true
        setLotsEnabled(on)
        if (on) {
          const cur = await getCurrentLot(token).catch(() => ({ lot: null }))
          setCurrentLot(cur.lot)
        }
      })
      .catch(() => setLotsEnabled(false))
  }, [token])

  const startOrder = useCallback(
    async (id: string) => {
      // The orderId effect below starts the session; same order → start it here.
      if (id === orderIdParam) await session.start(id)
      else setParams({ orderId: id })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session.start, setParams, orderIdParam],
  )

  useEffect(() => {
    if (orderIdParam && token) void session.start(orderIdParam)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderIdParam, token])

  const openOrder = async (raw: string) => {
    const id = raw.trim()
    if (!token || !id) return
    try {
      const verified = await verifyScan(token, { raw: id, context: 'pack' })
      await startOrder(verified.orderId || id)
    } catch {
      await startOrder(id)
    }
  }

  const [goingNext, setGoingNext] = useState(false)
  const onNextOrder = async () => {
    if (!token) return
    setGoingNext(true)
    try {
      const { items } = await fetchWmsPackQueue(token, { warehouseId })
      const next = nextPackOrder(items, orderIdParam)
      if (next) {
        await startOrder(next)
      } else {
        toast.info(t('wms.st.noNextOrder'))
        setParams({})
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('wms.st.err.load'))
    } finally {
      setGoingNext(false)
    }
  }

  const packOrder = orderIdParam && session.pack?.orderId === orderIdParam ? session.pack.order : null

  return (
    <WmsStation
      title={
        packOrder
          ? t('wms.st.order', { ref: stationOrderRef(packOrder) })
          : t('wms.pack.title')
      }
      help={packOrder?.customerName || t('wms.pack.subtitle')}
      meta={<WmsMyStats kind="pack" />}
      back={
        orderIdParam
          ? { to: '/app/wms/pack', label: t('wms.st.packQueue.title') }
          : { to: '/app/orders?stage=packing', label: t('orders.packing') }
      }
    >

      {!orderIdParam ? <MyHandoutStrip /> : null}

      {!orderIdParam ? (
        <div className="mb-4 flex w-full max-w-2xl gap-2">
          <input
            className="h-11 flex-1 rounded-md border bg-background px-3"
            placeholder={t('wms.st.pack.orderPlaceholder')}
            value={inputOrder}
            onChange={(e) => setInputOrder(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && inputOrder.trim()) void openOrder(inputOrder)
            }}
          />
          <Button
            disabled={session.busy || !inputOrder.trim()}
            onClick={() => void openOrder(inputOrder)}
          >
            {t('wms.st.pack.open')}
          </Button>
        </div>
      ) : null}

      <WmsOfflineBanner />

      {session.error ? (
        <p
          className={cn(
            'mb-3 rounded-md border px-3 py-2 text-sm',
            session.wrongFlash
              ? 'border-red-600 bg-red-600 text-white'
              : 'border-destructive/40 bg-destructive/10 text-destructive',
          )}
        >
          {session.error}
        </p>
      ) : null}
      {session.okMsg ? (
        <p className="mb-3 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-800 dark:text-emerald-200">
          {session.okMsg}
        </p>
      ) : null}

      {!orderIdParam ? (
        queueQ.isLoading || whLoading ? (
          <WmsPackStationSkeleton withHeader={false} withScan={false} />
        ) : (
          <WmsPackQueue
            rows={queueQ.data ?? []}
            busyId={openingId}
            onStart={(id) => {
              setOpeningId(id)
              void startOrder(id).finally(() => setOpeningId(null))
            }}
          />
        )
      ) : null}

      {orderIdParam && session.pack?.orderId === orderIdParam ? (
        <OrderPrepackBanner orderId={orderIdParam} passed={session.pack.status === 'PASSED'} />
      ) : null}

      {session.pack ? (
        <WmsPackPanel
          variant="station"
          pack={session.pack}
          busy={session.busy}
          scan={scan}
          onScanChange={setScan}
          onScanSubmit={() => {
            void session.scanLine(scan).then(() => setScan(''))
          }}
          onMarkMissing={(lineId, reason) => {
            void session.markMissing(lineId, reason)
          }}
          onManualConfirm={
            canManualConfirm
              ? (lineId) => {
                  void session.confirmLine(lineId)
                }
              : undefined
          }
          onComplete={() => {
            void session.complete()
          }}
          onReset={() => {
            void session.reset()
          }}
          lotSlot={
            lotsEnabled ? (
              <p className="rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300">
                {currentLot
                  ? t('wms.st.pack.currentLot', { ref: currentLot.ref })
                  : t('wms.st.pack.noLot')}
              </p>
            ) : null
          }
        />
      ) : null}

      {orderIdParam && session.pack?.status === 'PASSED' ? (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button loading={goingNext} onClick={() => void onNextOrder()}>
            {t('wms.st.nextOrder')}
          </Button>
          <Button variant="secondary" onClick={() => setParams({})}>
            {t('wms.st.backToList')}
          </Button>
        </div>
      ) : null}
    </WmsStation>
  )
}
