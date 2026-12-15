import { useMemo, useState } from 'react'
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from '@afterlead/ui'

import { ActivityTimeline } from '@/components/activity/ActivityTimeline'
import { useAuth } from '@/auth/auth-context'
import type { ActivityTimelineFilter } from '@/lib/activity-timeline-types'
import {
  fetchOrderTimeline,
  postOrderTimelineNote,
  type OrderTimelineFilter,
} from '@/lib/orders-api'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'

const ORDER_FILTERS: ActivityTimelineFilter[] = [
  'all',
  'status',
  'call',
  'shipping',
  'stock',
  'note',
]

export function OrderHistoryTimeline({
  orderId,
  canAddNote,
}: {
  orderId: string
  canAddNote: boolean
}) {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const [filter, setFilter] = useState<ActivityTimelineFilter>('all')
  const [note, setNote] = useState('')

  const apiFilter = (filter === 'hr' ? 'all' : filter) as OrderTimelineFilter

  const q = useInfiniteQuery({
    queryKey: scope ? queryKeys.orders.timeline(scope, orderId, apiFilter) : ['orders', 'timeline', 'idle'],
    queryFn: ({ pageParam }) =>
      fetchOrderTimeline(token!, orderId, {
        filter: apiFilter,
        take: 30,
        cursor: (pageParam as string | null) ?? null,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: Boolean(token && scope && orderId),
  })

  const items = useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data])
  const counts = q.data?.pages[0]?.counts

  const noteMutation = useMutation({
    mutationFn: () => postOrderTimelineNote(token!, orderId, note.trim()),
    onSuccess: () => {
      setNote('')
      toast.success(t('activityTimeline.addedNote'))
      if (scope) {
        void qc.invalidateQueries({ queryKey: queryKeys.orders.timeline(scope, orderId, apiFilter) })
        void qc.invalidateQueries({ queryKey: [...queryKeys.orders.all(scope), 'timeline', orderId] })
        void qc.invalidateQueries({ queryKey: queryKeys.orders.timelineCounts(scope, orderId) })
      }
    },
    onError: (err: Error) => toast.error(err.message || t('common.error')),
  })

  return (
    <ActivityTimeline
      items={items}
      counts={counts}
      filter={filter}
      onFilterChange={setFilter}
      filters={ORDER_FILTERS}
      loading={q.isPending}
      loadingMore={q.isFetchingNextPage}
      hasMore={Boolean(q.hasNextPage)}
      onLoadMore={() => void q.fetchNextPage()}
      composer={
        canAddNote
          ? {
              value: note,
              onChange: setNote,
              onSubmit: () => noteMutation.mutate(),
              pending: noteMutation.isPending,
              avatarName: user?.fullName || user?.phone || undefined,
            }
          : null
      }
    />
  )
}
