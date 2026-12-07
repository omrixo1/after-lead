import type { ConfirmationOrderCard } from '@/lib/confirmation-api'
import { formatMoney } from '@/lib/money'
import type { MessageKey } from '@/lib/i18n'

type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string

function norm(s: string | null | undefined): string {
  return (s ?? '').trim()
}

function pushIfChanged(
  changes: string[],
  before: string,
  after: string,
  labelKey: MessageKey,
  t: Translate,
) {
  if (before === after) return
  changes.push(t(labelKey, { before, after }))
}

/** Human-readable deltas between the stale card and the server card after heal. */
export function describeConfirmationOrderChanges(
  before: ConfirmationOrderCard,
  after: ConfirmationOrderCard,
  t: Translate,
): string[] {
  if (before.id !== after.id) return []

  const changes: string[] = []
  const unitsBefore = before.lines.reduce((s, l) => s + l.quantity, 0)
  const unitsAfter = after.lines.reduce((s, l) => s + l.quantity, 0)
  if (unitsBefore !== unitsAfter) {
    changes.push(
      t('confirmationQueue.orderChanged.products', { before: unitsBefore, after: unitsAfter }),
    )
  }
  if (before.lines.length !== after.lines.length) {
    changes.push(
      t('confirmationQueue.orderChanged.lineCount', {
        before: before.lines.length,
        after: after.lines.length,
      }),
    )
  }

  if (before.total !== after.total) {
    changes.push(
      t('confirmationQueue.orderChanged.total', {
        before: formatMoney(before.total, before.currency),
        after: formatMoney(after.total, after.currency),
      }),
    )
  }
  if (before.shippingFee !== after.shippingFee) {
    changes.push(
      t('confirmationQueue.orderChanged.shippingFee', {
        before: formatMoney(before.shippingFee, before.currency),
        after: formatMoney(after.shippingFee, after.currency),
      }),
    )
  }

  pushIfChanged(
    changes,
    norm(before.phone),
    norm(after.phone),
    'confirmationQueue.orderChanged.phone',
    t,
  )
  pushIfChanged(
    changes,
    norm(before.customerName),
    norm(after.customerName),
    'confirmationQueue.orderChanged.customer',
    t,
  )
  pushIfChanged(
    changes,
    norm(before.shippingGov),
    norm(after.shippingGov),
    'confirmationQueue.orderChanged.gov',
    t,
  )
  pushIfChanged(
    changes,
    norm(before.shippingCity),
    norm(after.shippingCity),
    'confirmationQueue.orderChanged.delegation',
    t,
  )

  const addrBefore = norm(before.shippingAddress)
  const addrAfter = norm(after.shippingAddress)
  if (addrBefore !== addrAfter) {
    changes.push(t('confirmationQueue.orderChanged.address'))
  }

  if (norm(before.deliveryNotBefore ?? '') !== norm(after.deliveryNotBefore ?? '')) {
    pushIfChanged(
      changes,
      norm(before.deliveryNotBefore),
      norm(after.deliveryNotBefore),
      'confirmationQueue.orderChanged.deliveryDay',
      t,
    )
  }

  return changes
}