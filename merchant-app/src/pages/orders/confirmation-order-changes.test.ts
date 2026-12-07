import { describe, expect, it } from 'vitest'

import type { ConfirmationOrderCard } from '@/lib/confirmation-api'
import { translate } from '@/lib/i18n'

import { describeConfirmationOrderChanges } from './confirmation-order-changes'

const base = (): ConfirmationOrderCard =>
  ({
    id: 'o1',
    lines: [{ title: 'Wax', variantTitle: null, quantity: 1, unitPrice: 10, imageUrl: null, lineTotal: 10 }],
    total: 17,
    shippingFee: 7,
    currency: 'TND',
    phone: '20 000 000',
    customerName: 'Ali',
    shippingGov: 'Tunis',
    shippingCity: 'La Marsa',
    shippingAddress: 'Rue 1',
  }) as ConfirmationOrderCard

const t = (key: string, vars?: Record<string, string | number>) =>
  translate('fr', key as Parameters<typeof translate>[1], vars)

describe('describeConfirmationOrderChanges', () => {
  it('lists product unit count when quantity changed', () => {
    const before = base()
    const after = {
      ...before,
      lines: [{ ...before.lines[0]!, quantity: 2, lineTotal: 20 }],
      total: 27,
    }
    const changes = describeConfirmationOrderChanges(before, after, t)
    expect(changes.some((c) => c.includes('1') && c.includes('2') && /Produits|unités/i.test(c))).toBe(true)
  })

  it('returns nothing when cards match', () => {
    const card = base()
    expect(describeConfirmationOrderChanges(card, { ...card }, t)).toEqual([])
  })
})