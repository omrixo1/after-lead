import { useEffect, useMemo, useRef } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'

import type { CodPageSize } from '@/lib/cod-page-prefs'
import { createdAtRangeForApi } from '@/lib/shopify-created-at-range'
import {
  listCodConfirmations,
  listCodOrdersTablePage,
  type CodOrderConfirmation,
  type CodOrdersPageResponse,
} from '@/lib/shopify-api'
import type {
  CodPaymentFilter,
  CodStatusFilter,
  FinancialFilter,
} from '@/pages/cod-confirmations/lib/cod-labels'

export type CodOrdersQueryData = CodOrdersPageResponse & {
  confirmations: Record<string, CodOrderConfirmation>
}

export type CodOrdersQueryKey = readonly [
  'cod-orders',
  string | null,
  number,
  string | null,
  number,
  string,
  CodStatusFilter,
  FinancialFilter,
  CodPaymentFilter,
  string,
  string,
]

export type UseCodOrdersQueryParams = {
  token: string | null
  userTenantId?: string
  selectedShopDomain: string | null
  page: number
  setPage: React.Dispatch<React.SetStateAction<number>>
  pageCursor: string | null
  setPageCursor: React.Dispatch<React.SetStateAction<string | null>>
  pageSize: CodPageSize
  setCursorStack: React.Dispatch<React.SetStateAction<(string | null)[]>>
  cursorStack: (string | null)[]
  debouncedSearch: string
  codStatusFilter: CodStatusFilter
  financialFilter: FinancialFilter
  codPaymentFilter: CodPaymentFilter
  periodFrom: string
  periodTo: string
  setConfirmationsByOrderId: React.Dispatch<
    React.SetStateAction<Record<string, CodOrderConfirmation>>
  >
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>
  setPeriodFrom: React.Dispatch<React.SetStateAction<string>>
  setPeriodTo: React.Dispatch<React.SetStateAction<string>>
  setCodStatusFilter: React.Dispatch<React.SetStateAction<CodStatusFilter>>
  setFinancialFilter: React.Dispatch<React.SetStateAction<FinancialFilter>>
  setCodPaymentFilter: React.Dispatch<React.SetStateAction<CodPaymentFilter>>
}

export function useCodOrdersQuery({
  token,
  userTenantId,
  selectedShopDomain,
  page,
  setPage,
  pageCursor,
  setPageCursor,
  pageSize,
  setCursorStack,
  cursorStack,
  debouncedSearch,
  codStatusFilter,
  financialFilter,
  codPaymentFilter,
  periodFrom,
  periodTo,
  setConfirmationsByOrderId,
  setSearchQuery,
  setPeriodFrom,
  setPeriodTo,
  setCodStatusFilter,
  setFinancialFilter,
  setCodPaymentFilter,
}: UseCodOrdersQueryParams) {
  /**
   * Après `patchCodOrdersQueryCache` / revert sur le cache « cod-orders », évite un second
   * `setConfirmationsByOrderId` depuis l’effet de sync (double rendu + recalcul lourd de la table).
   */
  const skipNextCodConfirmationsSyncFromQueryRef = useRef(false)

  const codOrdersQueryKey = useMemo(
    () =>
      [
        'cod-orders',
        selectedShopDomain,
        page,
        pageCursor,
        pageSize,
        debouncedSearch,
        codStatusFilter,
        financialFilter,
        codPaymentFilter,
        periodFrom,
        periodTo,
      ] as const,
    [
      selectedShopDomain,
      page,
      pageCursor,
      pageSize,
      debouncedSearch,
      codStatusFilter,
      financialFilter,
      codPaymentFilter,
      periodFrom,
      periodTo,
    ],
  )

  const ordersQuery = useQuery({
    queryKey: codOrdersQueryKey,
    enabled: !!token && !!selectedShopDomain,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const range = createdAtRangeForApi(periodFrom, periodTo)
      const tenantId = userTenantId ?? undefined
      const pageRes = await listCodOrdersTablePage(token!, {
        shopDomain: selectedShopDomain!,
        page: page + 1,
        per_page: pageSize,
        cursor: pageCursor,
        search: debouncedSearch || undefined,
        ...(codStatusFilter !== 'all' ? { cod_status: codStatusFilter } : {}),
        financial: financialFilter,
        payment_type: codPaymentFilter,
        ...range,
        tenantId,
      })
      const ids = pageRes.data.map((o) => o.id)
      const confs =
        ids.length > 0
          ? await listCodConfirmations(token!, selectedShopDomain!, ids, tenantId)
          : []
      const confirmations = Object.fromEntries(confs.map((c) => [c.orderId, c]))
      return { ...pageRes, confirmations }
    },
    staleTime: 30_000,
    gcTime: 5 * 60_000,
  })

  useEffect(() => {
    if (!ordersQuery.data?.confirmations) return
    if (skipNextCodConfirmationsSyncFromQueryRef.current) {
      skipNextCodConfirmationsSyncFromQueryRef.current = false
      return
    }
    setConfirmationsByOrderId(ordersQuery.data.confirmations)
  }, [ordersQuery.data?.confirmations])

  const pagination = ordersQuery.data?.pagination
  const hasNextCodPage = Boolean(ordersQuery.data?.hasMore && ordersQuery.data?.nextCursor)
  const totalOrders = pagination?.total ?? 0
  const perPageResolved = Math.max(1, pagination?.per_page ?? pageSize)
  const cursorNavPageCount = Math.max(1, cursorStack.length + 1 + (hasNextCodPage ? 1 : 0))
  const inferredLastFromTotal =
    pagination && totalOrders > 0
      ? Math.max(1, Math.ceil(totalOrders / perPageResolved))
      : null
  /** Pages affichées (ellipses) : API + estimation à partir du total, sans être inférieur à la navigation par curseurs. */
  const displayPageCount = Math.max(
    1,
    inferredLastFromTotal ?? 0,
    pagination?.last_page ?? 1,
    cursorNavPageCount,
  )
  const safePage = Math.min(page, cursorNavPageCount - 1)
  const displayCurrentOneBased = Math.min(
    displayPageCount,
    Math.max(1, pagination?.current_page ?? safePage + 1),
  )
  const pagedOrders = ordersQuery.data?.data ?? []

  useEffect(() => {
    const lp = ordersQuery.data?.pagination.last_page ?? 1
    setPage((p) => Math.min(p, Math.max(0, lp - 1)))
  }, [ordersQuery.data?.pagination.last_page])

  useEffect(() => {
    setPage(0)
    setPageCursor(null)
    setCursorStack([])
  }, [
    debouncedSearch,
    codStatusFilter,
    financialFilter,
    codPaymentFilter,
    periodFrom,
    periodTo,
    selectedShopDomain,
  ])

  useEffect(() => {
    setSearchQuery('')
    setPeriodFrom('')
    setPeriodTo('')
    setCodStatusFilter('all')
    setFinancialFilter('all')
    setCodPaymentFilter('all')
  }, [selectedShopDomain])

  return {
    codOrdersQueryKey,
    ordersQuery,
    skipNextCodConfirmationsSyncFromQueryRef,
    pagination,
    hasNextCodPage,
    totalOrders,
    perPageResolved,
    cursorNavPageCount,
    displayPageCount,
    safePage,
    displayCurrentOneBased,
    pagedOrders,
  }
}
