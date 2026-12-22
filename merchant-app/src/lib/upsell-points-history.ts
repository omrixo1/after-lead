import { formatMoney } from '@afterlead/shared'

import type { MessageKey } from '@/lib/i18n'
import type { UpsellLedgerAjout } from '@/lib/upsell-points-api'

type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string

export function formatUpsellPoints(n: number): string {
  if (!Number.isFinite(n)) return '0'
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}

export function formatAjoutLabel(ajout: UpsellLedgerAjout, t: Translate): string {
  if (ajout.kind === 'MANUAL_ADJUST') return t('upsell.me.ajout.adjust')
  if (ajout.kind === 'PRODUCT_BONUS') {
    return ajout.productTitle
      ? t('upsell.me.ajout.bonus', { title: ajout.productTitle })
      : t('upsell.me.ajout.bonusPlain')
  }
  if (ajout.fixed) return t('upsell.me.ajout.fixed')
  if (ajout.method === 'AMOUNT' || (ajout.beforeQty == null && ajout.afterQty == null && ajout.addedValueTnd > 0)) {
    return t('upsell.me.ajout.amount', { amount: formatMoney(ajout.addedValueTnd) })
  }
  const from = ajout.beforeQty ?? 0
  const to = ajout.afterQty ?? 0
  if (from <= 0 && to > 0) {
    return ajout.productTitle
      ? t('upsell.me.ajout.added', { title: ajout.productTitle })
      : t('upsell.me.ajout.addedPlain')
  }
  if (from !== to) {
    return ajout.productTitle
      ? t('upsell.me.ajout.qtyNamed', { title: ajout.productTitle, from, to })
      : t('upsell.me.ajout.qty', { from, to })
  }
  if (ajout.productTitle) return ajout.productTitle
  return t('upsell.me.ajout.addedPlain')
}

export function amountStepTnd(pointsPerTndAdded: number): number {
  if (!Number.isFinite(pointsPerTndAdded) || pointsPerTndAdded <= 0) return 0
  return Math.round((1 / pointsPerTndAdded) * 1000) / 1000
}
