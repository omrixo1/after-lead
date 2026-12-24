import type { MessageKey } from '@/lib/i18n'
import type { HandoutHistoryItem } from '@/lib/wms-handout-api'

type T = (key: MessageKey, vars?: Record<string, string | number>) => string

export function formatHandoutDuration(ms: number, t: T): string {
  const totalMin = Math.max(0, Math.round(ms / 60_000))
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  if (h <= 0) return t('wmsHandout.history.durationMin', { m })
  return t('wmsHandout.history.duration', { h, m })
}

export function parcelsMadeText(item: Pick<HandoutHistoryItem, 'parcels'>, t: T): string {
  if (!item.parcels.length) return '—'
  return item.parcels.map((p) => t('wmsHandout.history.parcel', { n: p.parcels, name: p.name })).join(', ')
}
