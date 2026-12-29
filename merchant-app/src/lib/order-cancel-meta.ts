import { confirmationOutcomeLabel, confirmationOutcomeMessageKey } from '@/lib/confirmation-api'
import type { AppLocale } from '@/lib/locale-preferences'
import type { MessageKey } from '@/lib/i18n'
import { formatOriginWhen } from '@/lib/order-origin'
import { cancelReasonLabelKey } from '@/pages/orders/cancel-order-model'

export type OrderCancelMeta = {
  at: string
  actorName: string | null
  whoKind: 'member' | 'shopify' | 'carrier' | 'rule' | 'system' | string
  rule: string | null
  reason: string | null
}

type TFn = (key: MessageKey, params?: Record<string, string | number>) => string

const RULE_KEYS: Record<string, MessageKey> = {
  duplicate: 'activityTimeline.rule.duplicate',
  test_order: 'activityTimeline.rule.testOrder',
  auto_cancel: 'activityTimeline.rule.autoCancel',
  shopify_cancelled: 'activityTimeline.rule.shopifyCancelled',
  ingress_stock_gate: 'activityTimeline.rule.stockGate',
  ingress_stock_recovered: 'activityTimeline.rule.stockRecovered',
  import_cancelled: 'activityTimeline.rule.importCancelled',
  import_restored: 'activityTimeline.rule.importRestored',
  auto: 'activityTimeline.rule.auto',
}

export function historyWhoPhrase(
  meta: { whoKind?: string | null; actorName?: string | null; rule?: string | null; toStatus?: string | null },
  t: TFn,
): string {
  const kind = meta.whoKind ?? (meta.actorName ? 'member' : 'system')
  if (kind === 'member') {
    return t('activityTimeline.who.by', { name: meta.actorName?.trim() || t('orders.deletedMember') })
  }
  if (kind === 'shopify') {
    return meta.toStatus === 'CANCELLED' || meta.rule === 'shopify_cancelled'
      ? t('activityTimeline.who.shopifyCancel')
      : t('activityTimeline.who.shopify')
  }
  if (kind === 'carrier') {
    return t('activityTimeline.who.carrier', { carrier: meta.actorName?.trim() || 'Intigo' })
  }
  if (kind === 'rule') {
    const key = meta.rule ? RULE_KEYS[meta.rule] : undefined
    const rule = key ? t(key) : meta.rule?.trim() || t('activityTimeline.rule.auto')
    return t('activityTimeline.who.rule', { rule })
  }
  return t('activityTimeline.who.system')
}

export function historyReasonLabel(reason: string | null | undefined, t: TFn): string | null {
  const raw = reason?.trim()
  if (!raw) return null
  const cancelKey = cancelReasonLabelKey(raw.split(':')[0]?.trim().toUpperCase())
  if (cancelKey) return t(cancelKey)
  if (confirmationOutcomeMessageKey(raw)) return confirmationOutcomeLabel(raw, t)
  if (raw === 'prix') return t('ordersUi.cancelReason.pricing')
  if (raw === 'fake_number' || raw === 'wrong_number') return t('ordersUi.cancelReason.fake')
  if (raw === 'duplicate') return t('ordersUi.cancelReason.duplicate')
  if (raw === 'shopify_cancelled') return t('activityTimeline.rule.shopifyCancelled')
  return raw
}

export function cancelledHeaderLine(
  meta: OrderCancelMeta | null | undefined,
  cancelReason: string | null | undefined,
  t: TFn,
  locale: AppLocale,
): string | null {
  if (!meta && !cancelReason) return null
  const who = historyWhoPhrase(
    {
      whoKind: meta?.whoKind,
      actorName: meta?.actorName,
      rule: meta?.rule,
      toStatus: 'CANCELLED',
    },
    t,
  )
  const when = meta?.at ? formatOriginWhen(meta.at, locale) : ''
  const reason = historyReasonLabel(cancelReason, t) ?? historyReasonLabel(meta?.reason, t)
  return [t('ordersUi.cancelledBy', { who }), when, reason].filter(Boolean).join(' · ')
}

export function cancelledListTooltip(
  meta: OrderCancelMeta | null | undefined,
  cancelReason: string | null | undefined,
  t: TFn,
): string | undefined {
  if (!meta && !cancelReason) return undefined
  const who = historyWhoPhrase(
    {
      whoKind: meta?.whoKind,
      actorName: meta?.actorName,
      rule: meta?.rule,
      toStatus: 'CANCELLED',
    },
    t,
  )
  const reason = historyReasonLabel(cancelReason, t) ?? historyReasonLabel(meta?.reason, t)
  return reason ? `${who} · ${reason}` : who
}
