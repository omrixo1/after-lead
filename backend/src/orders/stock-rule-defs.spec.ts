import { OrderStatus } from '@prisma/client'

import {
  DEFAULT_STOCK_RULE_DEFS,
  ruleMovement,
  ruleSentence,
  validateStockRuleSet,
  type StockRuleRow,
} from './stock-rule-defs'

function row(partial: Partial<StockRuleRow> & { action: StockRuleRow['action'] }): StockRuleRow {
  return {
    id: Math.random().toString(36).slice(2),
    triggerStageId: null,
    triggerStatus: null,
    fromBucket: null,
    toBucket: null,
    undoPrevious: false,
    enabled: true,
    isDefault: true,
    position: 0,
    ...partial,
  }
}

const defaults: StockRuleRow[] = DEFAULT_STOCK_RULE_DEFS.map((d) =>
  row({ triggerStatus: d.triggerStatus, action: d.action, position: d.position }),
)
const noStage = () => null

describe('validateStockRuleSet', () => {
  it('défauts valides', () => {
    expect(validateStockRuleSet(defaults, noStage)).toBeNull()
  })

  it('reserve transformée en custom PACKING puis restaurée', () => {
    const custom = defaults.map((r) =>
      r.action === 'RESERVE'
        ? row({
            triggerStatus: OrderStatus.PACKING,
            action: 'CUSTOM',
            fromBucket: 'DISPONIBLE',
            toBucket: 'ENGAGE',
            position: r.position,
          })
        : r,
    )
    expect(validateStockRuleSet(custom, noStage)).toBeNull()
    const restored = custom.map((r) =>
      r.action === 'CUSTOM'
        ? row({
            triggerStatus: OrderStatus.CONFIRMED,
            action: 'RESERVE',
            fromBucket: 'DISPONIBLE',
            toBucket: 'ENGAGE',
            position: r.position,
          })
        : r,
    )
    expect(validateStockRuleSet(restored, noStage)).toBeNull()
  })

  it('annulation custom undo ENGAGE vers DISPONIBLE', () => {
    const candidate = defaults.map((r) =>
      r.triggerStatus === 'CANCELLED'
        ? row({
            triggerStatus: OrderStatus.CANCELLED,
            action: 'CUSTOM',
            fromBucket: 'ENGAGE',
            toBucket: 'DISPONIBLE',
            undoPrevious: true,
            position: r.position,
          })
        : r,
    )
    expect(validateStockRuleSet(candidate, noStage)).toBeNull()
  })
})

describe('validateStockRuleSet — erreurs', () => {
  it('double sortie refusée', () => {
    const candidate = [
      ...defaults,
      row({ triggerStatus: OrderStatus.DELIVERED, action: 'DEDUCT', isDefault: false }),
    ]
    expect(validateStockRuleSet(candidate, noStage)).toContain('seconde fois')
  })

  it('sortie sans réserve refusée', () => {
    const candidate = defaults.map((r) =>
      r.action === 'RESERVE' ? { ...r, enabled: false } : r,
    )
    expect(validateStockRuleSet(candidate, noStage)).toContain('sans réserve préalable')
  })

  it('annulation qui laisse engagé refusée', () => {
    const candidate = defaults.filter((r) => r.triggerStatus !== 'CANCELLED')
    expect(validateStockRuleSet(candidate, noStage)).toContain('annulation laisse le stock engagé')
  })

  it('double réserve refusée', () => {
    const candidate = [
      ...defaults,
      row({ triggerStatus: OrderStatus.PACKING, action: 'RESERVE', isDefault: false }),
    ]
    expect(validateStockRuleSet(candidate, noStage)).toContain('double déduction')
  })

  it('remise immédiate à l’échec puis retour : valide (no-op idempotent)', () => {
    const candidate = defaults.map((r) =>
      r.triggerStatus === 'DELIVERY_FAILED' ? { ...r, action: 'RESTOCK' as const } : r,
    )
    expect(validateStockRuleSet(candidate, noStage)).toBeNull()
  })
})

describe('ruleMovement / ruleSentence', () => {
  it('chips et phrases des presets', () => {
    expect(ruleMovement(row({ action: 'RESERVE' }))).toEqual({
      kind: 'move',
      from: 'DISPONIBLE',
      to: 'ENGAGE',
    })
    expect(ruleMovement(row({ action: 'RESTOCK' }))).toEqual({ kind: 'undo' })
    expect(ruleSentence(row({ action: 'RESERVE' }), 'Confirmée')).toContain(
      '« Confirmée », ses articles sont réservés',
    )
    expect(
      ruleSentence(
        row({ action: 'CUSTOM', fromBucket: 'ENGAGE', toBucket: 'QC', undoPrevious: true }),
        'Annulée',
      ),
    ).toContain('annulés, puis')
  })
})
