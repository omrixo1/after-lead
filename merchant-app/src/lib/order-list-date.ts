import { dateFormatter } from '@afterlead/shared'

import { currentAppDateLocale, TUNIS_TIME_ZONE } from '@/lib/date-format'
import type { MessageKey } from '@/lib/i18n'

type ListDateT = (key: MessageKey, params?: Record<string, string | number>) => string

function tunisDayKey(d: Date): string {
  return dateFormatter('en-CA', { timeZone: TUNIS_TIME_ZONE }).format(d)
}

function formatListTime(iso: string): string {
  return dateFormatter(currentAppDateLocale(), {
    timeZone: TUNIS_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso))
}

/** « Aujourd'hui 9:11 », « Hier … », « 7 déc. 22:58 » — no « à » (fuseau Tunis). */
export function formatOrderListDate(iso: string, t: ListDateT): string {
  try {
    const at = new Date(iso)
    if (Number.isNaN(at.getTime())) return iso
    const time = formatListTime(iso)
    const now = new Date()
    const atDay = tunisDayKey(at)
    if (atDay === tunisDayKey(now)) return t('ordersUi.list.dateTodayAt', { time })
    const yesterday = new Date(now)
    yesterday.setDate(yesterday.getDate() - 1)
    if (atDay === tunisDayKey(yesterday)) return t('ordersUi.list.dateYesterdayAt', { time })
    const date = dateFormatter(currentAppDateLocale(), {
      timeZone: TUNIS_TIME_ZONE,
      day: 'numeric',
      month: 'short',
    }).format(at)
    return t('ordersUi.list.dateAt', { date, time })
  } catch {
    return iso
  }
}