import { apiFetch } from '@/lib/api'

export type PrepPeriod =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | '90d'
  | 'month'
  | 'lastMonth'
  | 'custom'

export type PrepFilters = {
  period: PrepPeriod
  from?: string
  to?: string
  warehouseId?: string
  userId?: string
  variantId?: string
}

export type PrepKpi = { value: number | null; delta: number | null; pctOfTaken?: number | null }

export type PrepAnalytics = {
  range: {
    from: string
    to: string
    shift: string
    timezone: string
    previous: { from: string; to: string }
  }
  kpis: {
    parcels: PrepKpi
    taken: PrepKpi
    yieldPct: PrepKpi
    gap: PrepKpi
    damaged: PrepKpi
    avgConfirmToReadyHours: PrepKpi
  }
  slim: {
    toPack: { bags: number; orders: number; oldestConfirmedAt: string | null }
    overdueOpen: number
    overdueClosed: number
  }
  series: {
    bagsByWorker: Array<Record<string, string | number>>
    workerKeys: { key: string; name: string }[]
    yieldDamage: Array<{
      day: string
      gap: number
      damaged: number
      yieldPct: number | null
      taken?: number
      parcels?: number
      gapCompare?: number
      damagedCompare?: number
      yieldPctCompare?: number | null
      takenCompare?: number
      parcelsCompare?: number
    }>
    backlog: { day: string; backlog: number }[]
  }
  packers: {
    userId: string
    name: string
    handouts: number
    taken: number
    parcels: number
    prepacked: number
    returned: number
    damaged: number
    gap: number
    chargedLost: number
    yieldPct: number | null
    bagsPerHour: number | null
    overdueClosed: number
    handoutsDetail: {
      handoutId: string
      date: string
      shift: string
      status: string
      taken: number
      parcels: number
      prepacked: number
      gap: number
      closeNote: string | null
    }[]
  }[]
  products: {
    variantId: string
    title: string
    format: string | null
    sku: string | null
    toPack: number
    packed: number
    damagedPct: number
    gap: number
  }[]
  filters: {
    workers: { userId: string; name: string }[]
    products: { variantId: string; title: string }[]
  }
}

export function prepQueryString(f: PrepFilters): string {
  const p = new URLSearchParams({ period: f.period, shift: 'all' })
  if (f.period === 'custom') {
    if (f.from) p.set('from', f.from)
    if (f.to) p.set('to', f.to)
  }
  if (f.warehouseId) p.set('warehouseId', f.warehouseId)
  if (f.userId) p.set('userId', f.userId)
  if (f.variantId) p.set('variantId', f.variantId)
  return p.toString()
}

export function fetchPrepAnalytics(token: string, f: PrepFilters) {
  return apiFetch<PrepAnalytics>(`/inventory/wms/team/prep?${prepQueryString(f)}`, { token })
}
