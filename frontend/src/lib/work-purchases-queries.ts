import {
  useInfiniteQuery,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query'

import {
  WORK_PURCHASES_PAGE_SIZE,
  fetchWorkPurchasesPage,
  type WorkPurchaseRow,
  type WorkPurchasesListPage,
} from '@/lib/work-purchases-api'

export const workPurchasesQueryKey = (token: string | null) =>
  ['work-purchases', 'list', token ?? ''] as const

const LIST_STALE_MS = 30_000

export function flattenWorkPurchasesPages(
  data: InfiniteData<WorkPurchasesListPage> | undefined,
): WorkPurchaseRow[] {
  if (!data?.pages?.length) return []
  return data.pages.flatMap((p) => p.data)
}

export function useWorkPurchases(token: string | null) {
  return useInfiniteQuery({
    queryKey: workPurchasesQueryKey(token),
    enabled: !!token,
    queryFn: ({ pageParam }) =>
      fetchWorkPurchasesPage(token!, {
        cursor: pageParam as string | undefined,
        limit: WORK_PURCHASES_PAGE_SIZE,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) =>
      last.hasMore && last.nextCursor ? last.nextCursor : undefined,
    staleTime: LIST_STALE_MS,
    gcTime: 10 * 60_000,
  })
}

export function prependWorkPurchaseInCache(
  queryClient: QueryClient,
  token: string,
  row: WorkPurchaseRow,
) {
  queryClient.setQueryData<InfiniteData<WorkPurchasesListPage>>(
    workPurchasesQueryKey(token),
    (old) => {
      if (!old?.pages[0]) return old
      return {
        ...old,
        pages: [
          {
            ...old.pages[0],
            data: [row, ...old.pages[0].data],
            total: old.pages[0].total + 1,
          },
          ...old.pages.slice(1),
        ],
      }
    },
  )
}

export function patchWorkPurchaseInCache(
  queryClient: QueryClient,
  token: string,
  row: WorkPurchaseRow,
) {
  queryClient.setQueryData<InfiniteData<WorkPurchasesListPage>>(
    workPurchasesQueryKey(token),
    (old) => {
      if (!old) return old
      return {
        ...old,
        pages: old.pages.map((page) => ({
          ...page,
          data: page.data.map((r) => (r.id === row.id ? row : r)),
        })),
      }
    },
  )
}

export function removeWorkPurchaseFromCache(
  queryClient: QueryClient,
  token: string,
  id: string,
) {
  queryClient.setQueryData<InfiniteData<WorkPurchasesListPage>>(
    workPurchasesQueryKey(token),
    (old) => {
      if (!old?.pages[0]) return old
      return {
        ...old,
        pages: old.pages.map((page, i) => ({
          ...page,
          data: page.data.filter((r) => r.id !== id),
          total: i === 0 ? Math.max(0, page.total - 1) : page.total,
        })),
      }
    },
  )
}
