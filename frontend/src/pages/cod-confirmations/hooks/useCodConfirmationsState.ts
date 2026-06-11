import { useCallback, useEffect, useRef, useState } from 'react'
import type { QueryClient } from '@tanstack/react-query'

import type { DeliveryUiOption } from '@/lib/cod-confirm-draft'
import {
  customerLabel,
  phoneFromOrder,
  upsertCodConfirmation,
  type CodConfirmationStatus,
  type CodDeliveryType,
  type CodOrderConfirmation,
  type ShopifyOrder,
} from '@/lib/shopify-api'
import type { CodStatusFilter } from '@/pages/cod-confirmations/lib/cod-labels'
import type {
  CodOrdersQueryData,
  CodOrdersQueryKey,
} from '@/pages/cod-confirmations/hooks/useCodOrdersQuery'

export type UseCodConfirmationsStateParams = {
  queryClient: QueryClient
  codOrdersQueryKey: CodOrdersQueryKey
  codStatusFilter: CodStatusFilter
  token: string | null
  selectedShopDomain: string | null
  skipNextCodConfirmationsSyncFromQueryRef: React.MutableRefObject<boolean>
}

export function useCodConfirmationsState({
  queryClient,
  codOrdersQueryKey,
  codStatusFilter,
  token,
  selectedShopDomain,
  skipNextCodConfirmationsSyncFromQueryRef,
}: UseCodConfirmationsStateParams) {
  const [confirmationsByOrderId, setConfirmationsByOrderId] = useState<
    Record<string, CodOrderConfirmation>
  >({})
  const confirmationsSnapshotRef = useRef(confirmationsByOrderId)
  useEffect(() => {
    confirmationsSnapshotRef.current = confirmationsByOrderId
  }, [confirmationsByOrderId])

  const syncFromQuery = useCallback(
    (confirmations: Record<string, CodOrderConfirmation>) => {
      setConfirmationsByOrderId(confirmations)
    },
    [],
  )

  const patchCodOrdersQueryCache = useCallback(
    (orderId: number, row: CodOrderConfirmation) => {
      skipNextCodConfirmationsSyncFromQueryRef.current = true
      queryClient.setQueryData<CodOrdersQueryData>(codOrdersQueryKey, (old) => {
        if (!old) return old
        const key = String(orderId)
        const confirmations = { ...old.confirmations, [key]: row }
        const dropsOffFilteredView =
          codStatusFilter !== 'all' && row.status !== codStatusFilter
        if (!dropsOffFilteredView) {
          return { ...old, confirmations }
        }
        const nextData = old.data.filter((o) => o.id !== orderId)
        const newTotal = Math.max(0, old.pagination.total - 1)
        const perPage = old.pagination.per_page
        const lastPage = Math.max(1, Math.ceil(newTotal / perPage))
        return {
          ...old,
          data: nextData,
          confirmations,
          pagination: {
            ...old.pagination,
            total: newTotal,
            last_page: lastPage,
          },
        }
      })
    },
    [queryClient, codOrdersQueryKey, codStatusFilter, skipNextCodConfirmationsSyncFromQueryRef],
  )

  const patchOrderWarehouseInCodCache = useCallback(
    (orderId: number, warehouseId: string, warehouseName: string | null) => {
      queryClient.setQueryData<CodOrdersQueryData>(codOrdersQueryKey, (old) => {
        if (!old) return old
        return {
          ...old,
          data: old.data.map((o) =>
            o.id === orderId ? { ...o, warehouseId, warehouseName: warehouseName ?? o.warehouseName } : o,
          ),
        }
      })
    },
    [queryClient, codOrdersQueryKey],
  )

  /** Annule une mise à jour optimiste sans refetch complet (sauf si aucune conf précédente). */
  const revertCodOptimisticOnError = useCallback(
    (order: ShopifyOrder, prevSnapshot: CodOrderConfirmation | undefined) => {
      const key = String(order.id)
      if (!prevSnapshot) {
        void queryClient.invalidateQueries({ queryKey: codOrdersQueryKey })
        return
      }
      setConfirmationsByOrderId((p) => ({ ...p, [key]: prevSnapshot }))
      skipNextCodConfirmationsSyncFromQueryRef.current = true
      queryClient.setQueryData<CodOrdersQueryData>(codOrdersQueryKey, (old) => {
        if (!old) return old
        const confirmations = { ...old.confirmations, [key]: prevSnapshot }
        const matchesFilter =
          codStatusFilter === 'all' || prevSnapshot.status === codStatusFilter
        const idx = old.data.findIndex((o) => o.id === order.id)
        if (matchesFilter && idx < 0) {
          const newTotal = old.pagination.total + 1
          const perPage = old.pagination.per_page
          const lastPage = Math.max(1, Math.ceil(newTotal / perPage))
          return {
            ...old,
            data: [...old.data, order],
            confirmations,
            pagination: {
              ...old.pagination,
              total: newTotal,
              last_page: lastPage,
            },
          }
        }
        return { ...old, confirmations }
      })
    },
    [
      queryClient,
      codOrdersQueryKey,
      codStatusFilter,
      skipNextCodConfirmationsSyncFromQueryRef,
    ],
  )

  const persistCodConfirmation = useCallback(
    async (
      order: ShopifyOrder,
      updates: Partial<{
        status: CodConfirmationStatus
        deliveryType: CodDeliveryType | null
        deliveryUiOption: DeliveryUiOption | null
        disqualifiedReasonSlug: string
        force?: boolean
      }>,
      /** État utilisé pour le corps de requête (ex. avant mise à jour optimiste). */
      baseConf?: CodOrderConfirmation,
    ): Promise<CodOrderConfirmation | undefined> => {
      if (!token || !selectedShopDomain) return undefined
      const key = String(order.id)
      const conf = baseConf ?? confirmationsSnapshotRef.current[key]
      const status = updates.status ?? conf?.status ?? 'pending'
      const includeDelivery = Object.prototype.hasOwnProperty.call(updates, 'deliveryType')
      const includeDeliveryUiOption = Object.prototype.hasOwnProperty.call(
        updates,
        'deliveryUiOption',
      )
      const includeDisqualReason = Object.prototype.hasOwnProperty.call(
        updates,
        'disqualifiedReasonSlug',
      )
      const includeForce = Object.prototype.hasOwnProperty.call(updates, 'force')
      const statusExplicit = Object.prototype.hasOwnProperty.call(updates, 'status')
      const bumpCallAttempt = statusExplicit && status === 'called'
      const shopPhone = phoneFromOrder(order)
      const mergedPhone = conf?.customerPhone?.trim() || (shopPhone === '—' ? '' : shopPhone)
      return await upsertCodConfirmation(token, {
        shopDomain: selectedShopDomain,
        orderId: order.id,
        status,
        customerName: conf?.customerName?.trim() || customerLabel(order),
        customerPhone: mergedPhone || undefined,
        notes: conf?.notes?.trim() || undefined,
        ...(bumpCallAttempt ? { bumpCallAttempt: true } : {}),
        ...(includeDelivery ? { deliveryType: updates.deliveryType ?? null } : {}),
        ...(includeDeliveryUiOption && updates.deliveryUiOption != null
          ? { deliveryUiOption: updates.deliveryUiOption }
          : {}),
        ...(includeDisqualReason ? { disqualifiedReasonSlug: updates.disqualifiedReasonSlug } : {}),
        ...(includeForce && updates.force === true ? { force: true } : {}),
      })
    },
    [token, selectedShopDomain],
  )

  const persistCodSnapshotRef = useRef(persistCodConfirmation)
  useEffect(() => {
    persistCodSnapshotRef.current = persistCodConfirmation
  }, [persistCodConfirmation])

  return {
    confirmationsByOrderId,
    setConfirmationsByOrderId,
    confirmationsSnapshotRef,
    syncFromQuery,
    patchOptimistic: patchCodOrdersQueryCache,
    patchCodOrdersQueryCache,
    patchOrderWarehouseInCodCache,
    revert: revertCodOptimisticOnError,
    revertCodOptimisticOnError,
    persist: persistCodConfirmation,
    persistCodConfirmation,
    persistCodSnapshotRef,
  }
}
