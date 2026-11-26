import { describe, expect, it } from 'vitest'

import { translate, type MessageKey } from '@/lib/i18n'

import { buildColisChip } from './order-stock-colis-chip'

const t = (key: MessageKey, vars?: Record<string, string | number>) => translate('fr', key, vars)
const base = { parcelOnly: true, status: 'confirmed', t }

describe('buildColisChip — reserved bag', () => {
  it('shortens to « Pack ×2 · PK-000006 » and keeps the full wording in the tooltip', () => {
    const chip = buildColisChip({
      ...base,
      prepack: { status: 'RESERVED', code: 'PK-000006', name: 'Ski Wax ×2', packQty: 2 },
    })
    expect(chip?.label).toBe('Pack ×2 · PK-000006')
    expect(chip?.detail).toContain('Colis prêt réservé')
    expect(chip?.detail).toContain('Ski Wax ×2')
  })

  it('single unit reads « Unité · code »', () => {
    const chip = buildColisChip({
      ...base,
      prepack: { status: 'RESERVED', code: 'PK-000007', name: 'Ski Wax', packQty: 1 },
    })
    expect(chip?.label).toBe('Unité · PK-000007')
  })

  it('mixed bag (no packQty) keeps the previous label', () => {
    const chip = buildColisChip({
      ...base,
      prepack: { status: 'USED', code: 'PK-000008', name: 'Mixte', packQty: null },
    })
    expect(chip?.label).toContain('PK-000008')
    expect(chip?.detail).toBe('Mixte')
  })
})
