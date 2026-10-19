import {
  rulesForVersion,
  resolveStockEffectForRules,
  validateStockRules,
  type StockRulePreset,
} from './stock-rules'

const shipped: StockRulePreset = {
  reserveAt: 'CONFIRMED',
  deductAt: 'SHIPPED',
  failedDeliveryRestock: 'on_return',
}

const delivered: StockRulePreset = {
  reserveAt: 'CONFIRMED',
  deductAt: 'DELIVERED',
  failedDeliveryRestock: 'on_return',
}

describe('stock rules', () => {
  it('deducts at shipped by default and restocks on return', () => {
    expect(resolveStockEffectForRules('CONFIRMED', 'SHIPPED', shipped)).toBe('SHIP')
    expect(resolveStockEffectForRules('SHIPPED', 'DELIVERED', shipped)).toBe('NONE')
    expect(resolveStockEffectForRules('DELIVERY_FAILED', 'RETURNED', shipped)).toBe('RETURN')
    expect(validateStockRules(shipped)).toBeNull()
  })

  it('keeps the reservation until delivered', () => {
    expect(resolveStockEffectForRules('CONFIRMED', 'SHIPPED', delivered)).toBe('NONE')
    expect(resolveStockEffectForRules('SHIPPED', 'DELIVERED', delivered)).toBe('SHIP')
    expect(resolveStockEffectForRules('SHIPPED', 'CANCELLED', delivered)).toBe('RELEASE')
    expect(validateStockRules(delivered)).toBeNull()
  })

  it('restocks immediately when a delivery fails and the parcel already left', () => {
    const rules: StockRulePreset = { ...shipped, failedDeliveryRestock: 'immediate' }
    expect(resolveStockEffectForRules('SHIPPED', 'DELIVERY_FAILED', rules)).toBe('RETURN')
    expect(validateStockRules(rules)).toBeNull()
  })

  it('keeps the rule version the order started with', () => {
    const resolved = rulesForVersion([shipped], delivered, 2, 1)
    expect(resolveStockEffectForRules('READY_TO_SHIP', 'SHIPPED', resolved)).toBe('SHIP')
    expect(rulesForVersion([shipped], delivered, 2, null)).toEqual(delivered)
  })

  it('rejects a set that returns stock that never left', () => {
    const rules: StockRulePreset = { ...delivered, failedDeliveryRestock: 'immediate' }
    expect(validateStockRules(rules)).toMatch(/restitution|retour|sortie|réserve/i)
  })
})