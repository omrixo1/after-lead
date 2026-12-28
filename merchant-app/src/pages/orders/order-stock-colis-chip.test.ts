import { describe, expect, it } from 'vitest'

import { translate, type MessageKey } from '@/lib/i18n'

import { buildColisChip } from './order-stock-colis-chip'

const t = (key: MessageKey, vars?: Record<string, string | number>) => translate('fr', key, vars)
const base = { parcelOnly: true, status: 'confirmed', t }

describe('buildColisChip — reserved bag', () => {
  it('reads « Pack ×2 réservé » with no bag code anywhere', () => {
    const chip = buildColisChip({
      ...base,
      prepack: { status: 'RESERVED', name: 'Ski Wax ×2', packQty: 2 },
    })
    expect(chip).toMatchObject({ tone: 'green', label: 'Pack ×2 réservé', detail: 'Ski Wax ×2' })
  })

  it('single unit reads « Unité réservée »', () => {
    const chip = buildColisChip({ ...base, prepack: { status: 'RESERVED', name: 'Ski Wax', packQty: 1 } })
    expect(chip?.label).toBe('Unité réservée')
  })

  it('mixed bag (no packQty) is a generic reserved parcel', () => {
    const chip = buildColisChip({ ...base, prepack: { status: 'USED', name: 'Mixte', packQty: null } })
    expect(chip?.label).toBe('Colis prêt réservé ✓')
    expect(chip?.detail).toBe('Mixte')
  })
})

describe('buildColisChip — waiting for a parcel', () => {
  it('is the orange « Colis à préparer »; the missing bags are in the tooltip', () => {
    const chip = buildColisChip({
      ...base,
      status: 'parcel',
      parcelWait: [{ name: 'Ski Wax × 3', qty: 1 }],
    })
    expect(chip?.tone).toBe('amber')
    expect(chip?.label).toBe('Colis à préparer')
    expect(chip?.detail).toBe('Il manque 1 × Ski Wax × 3')
  })

  it('reads « Format de colis introuvable » when no bag format matches', () => {
    const chip = buildColisChip({
      ...base,
      status: 'parcel',
      parcelWait: [{ name: 'Pack Duo', qty: 1, reason: 'NO_TEMPLATE' }],
    })
    expect(chip?.label).toBe('Format de colis introuvable')
  })
})
