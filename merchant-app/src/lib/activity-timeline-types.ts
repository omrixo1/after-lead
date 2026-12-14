/** Shared activity timeline contract (orders Historique + HR Historique). */

export type ActivityTimelineFilter =
  | 'all'
  | 'status'
  | 'call'
  | 'shipping'
  | 'stock'
  | 'note'
  | 'hr'

export type ActivityTimelineIcon =
  | 'status'
  | 'phone'
  | 'printer'
  | 'truck'
  | 'box'
  | 'note'
  | 'carrier'
  | 'user'

export type ActivityTimelineChip = {
  kind: 'manifest' | 'tracking' | 'order' | 'generic'
  label: string
  copyValue: string
}

export type ActivityTimelineStockLine = {
  qty: number
  label: string
  warehouse: string | null
}

export type ActivityTimelineSourceUi = 'list' | 'drawer' | 'bulk' | 'queue' | 'system' | null

export type ActivityTimelineItem = {
  id: string
  at: string
  filter: Exclude<ActivityTimelineFilter, 'all'>
  kind: string
  icon: ActivityTimelineIcon
  actorName: string | null
  actorUserId: string | null
  summaryKey: string
  summaryParams: Record<string, string | number | boolean | null>
  fallback: string
  fromStatus?: string | null
  toStatus?: string | null
  sourceUi?: ActivityTimelineSourceUi
  chips?: ActivityTimelineChip[]
  stockLines?: ActivityTimelineStockLine[]
  count?: number
  noteBody?: string | null
  carrier?: 'shipper' | 'intigo' | null
}

export type ActivityTimelineCounts = Partial<Record<ActivityTimelineFilter, number>>

export type OrderTimelineResponse = {
  items: ActivityTimelineItem[]
  nextCursor: string | null
  counts: Record<'all' | 'status' | 'call' | 'shipping' | 'stock' | 'note', number>
  filter: string
  take: number
}
