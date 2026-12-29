import type { AppLocale } from '@/lib/locale-preferences'
import { appDateLocale, TUNIS_TIME_ZONE } from '@/lib/date-format'
import type { MessageKey } from '@/lib/i18n'

export type OrderOrigin = {
  kind: 'lead' | 'manual' | 'shopify' | 'channel'
  actorName: string | null
  campaignId: string | null
  campaignLabel: string | null
  at: string
  shopName: string | null
}

export function formatOriginWhen(iso: string, locale: AppLocale): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString(appDateLocale(locale), {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: TUNIS_TIME_ZONE,
  })
}

export function originMemberName(
  actorName: string | null | undefined,
  t: (key: MessageKey, params?: Record<string, string | number>) => string,
): string {
  return actorName?.trim() || t('orders.deletedMember')
}

export function formatOrderOriginLine(
  origin: OrderOrigin | null | undefined,
  t: (key: MessageKey, params?: Record<string, string | number>) => string,
  locale: AppLocale,
): string | null {
  if (!origin) return null
  const when = formatOriginWhen(origin.at, locale)
  if (origin.kind === 'lead') {
    return t('orders.origin.lead', {
      name: originMemberName(origin.actorName, t),
      campaign: origin.campaignLabel?.trim() || '—',
      when,
    })
  }
  if (origin.kind === 'manual') {
    return t('orders.origin.manual', {
      name: originMemberName(origin.actorName, t),
      when,
    })
  }
  return null
}
