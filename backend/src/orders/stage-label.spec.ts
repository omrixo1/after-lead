import {
  isDefaultStageName,
  resolveStageName,
  sanitizeStageNameI18n,
  STAGE_STATUS_LABELS,
} from '@afterlead/shared'
import { OrderStatus } from '@prisma/client'

import { DEFAULT_ORDER_STAGES } from './order-stages'

describe('stage display names', () => {
  it('treats every seeded default name as not renamed', () => {
    for (const row of DEFAULT_ORDER_STAGES) {
      expect(isDefaultStageName(row.name, row.globalStatus)).toBe(true)
    }
  })

  it('treats legacy plural names and canonical labels in any language as not renamed', () => {
    expect(isDefaultStageName('Confirmées', 'CONFIRMED')).toBe(true)
    expect(isDefaultStageName('  expediees ', 'SHIPPED')).toBe(true)
    expect(isDefaultStageName('Pending', 'PENDING')).toBe(true)
    expect(isDefaultStageName('قيد الانتظار', 'PENDING')).toBe(true)
    expect(isDefaultStageName('', 'PENDING')).toBe(true)
  })

  it('keeps a default name of another status as a custom name', () => {
    expect(isDefaultStageName('Confirmée', 'PENDING')).toBe(false)
  })

  it('shows the status label in the user language when the stage was not renamed', () => {
    const stage = { name: 'En attente', globalStatus: 'PENDING' }
    expect(resolveStageName(stage, 'en')).toBe('Pending')
    expect(resolveStageName(stage, 'ar')).toBe('قيد الانتظار')
    expect(resolveStageName(stage, 'fr')).toBe('En attente')
  })

  it('shows the custom name of a renamed stage in every language', () => {
    const stage = { name: 'Rappel J+1', globalStatus: 'POSTPONED' }
    expect(resolveStageName(stage, 'en')).toBe('Rappel J+1')
    expect(resolveStageName(stage, 'ar')).toBe('Rappel J+1')
  })

  it('prefers the per-language override, falling back when empty', () => {
    const stage = { name: 'Rappel J+1', globalStatus: 'POSTPONED', nameI18n: { en: 'Call back D+1', ar: '  ' } }
    expect(resolveStageName(stage, 'en')).toBe('Call back D+1')
    expect(resolveStageName(stage, 'ar')).toBe('Rappel J+1')
    expect(resolveStageName({ name: 'En attente', globalStatus: 'PENDING', nameI18n: { fr: 'À traiter' } }, 'fr')).toBe('À traiter')
  })

  it('uses the app-provided status label when given', () => {
    expect(resolveStageName({ name: 'Livrée', globalStatus: 'DELIVERED' }, 'en', () => 'Done')).toBe('Done')
  })

  it('sanitizes overrides to trimmed fr/en/ar strings only', () => {
    expect(sanitizeStageNameI18n({ fr: '  A  b ', en: '', de: 'x', ar: 3 })).toEqual({ fr: 'A b' })
    expect(sanitizeStageNameI18n(['x'])).toEqual({})
    expect(sanitizeStageNameI18n({ en: 'x'.repeat(80) }).en).toHaveLength(60)
  })

  it('has a label for every live order status', () => {
    const legacy = new Set<string>(['AWAITING_PAYMENT', 'REFUNDED'])
    for (const status of Object.values(OrderStatus)) {
      if (legacy.has(status)) continue
      expect(STAGE_STATUS_LABELS[status]).toBeDefined()
    }
  })
})
