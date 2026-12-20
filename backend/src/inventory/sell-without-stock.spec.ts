import {
  mergeStockRulesPreset,
  readProductSellWithoutStockOverride,
  readSellWithoutStockMode,
  resolveSellWithoutStock,
  writeProductSellWithoutStockOverride,
  writeSellWithoutStockMode,
  writeShopifyContinueForVariant,
} from './sell-without-stock'

describe('sell without stock', () => {
  it('defaults the tenant mode to NEVER', () => {
    expect(readSellWithoutStockMode({})).toBe('NEVER')
    expect(readSellWithoutStockMode(null)).toBe('NEVER')
  })

  it('writes the tenant mode without dropping other keys', () => {
    expect(writeSellWithoutStockMode({ deductAt: 'SHIPPED' }, 'ALWAYS')).toEqual({
      deductAt: 'SHIPPED',
      sellWithoutStockMode: 'ALWAYS',
    })
  })

  it('product override wins over the tenant setting', () => {
    expect(
      resolveSellWithoutStock({
        mode: 'NEVER',
        override: 'YES',
        inventoryTracked: true,
      }),
    ).toBe(true)
    expect(
      resolveSellWithoutStock({
        mode: 'ALWAYS',
        override: 'NO',
        inventoryTracked: false,
        inventoryPolicyContinue: true,
      }),
    ).toBe(false)
  })

  it('inherit follows the tenant mode', () => {
    expect(resolveSellWithoutStock({ mode: 'NEVER', override: 'INHERIT' })).toBe(false)
    expect(resolveSellWithoutStock({ mode: 'ALWAYS', override: 'INHERIT' })).toBe(true)
  })

  it('Suivre Shopify defaults to oui for untracked or CONTINUE variants', () => {
    expect(
      resolveSellWithoutStock({
        mode: 'FOLLOW_SHOPIFY',
        override: 'INHERIT',
        inventoryTracked: false,
      }),
    ).toBe(true)
    expect(
      resolveSellWithoutStock({
        mode: 'FOLLOW_SHOPIFY',
        override: 'INHERIT',
        inventoryTracked: true,
        inventoryPolicyContinue: true,
      }),
    ).toBe(true)
    expect(
      resolveSellWithoutStock({
        mode: 'FOLLOW_SHOPIFY',
        override: 'INHERIT',
        inventoryTracked: true,
        inventoryPolicyContinue: false,
      }),
    ).toBe(false)
  })

  it('legacy product.sellWithoutStock true is treated as YES until an override is stored', () => {
    expect(readProductSellWithoutStockOverride({}, 'p1', true)).toBe('YES')
    const stored = writeProductSellWithoutStockOverride({}, 'p1', 'NO')
    expect(readProductSellWithoutStockOverride(stored, 'p1', true)).toBe('NO')
  })

  it('rewriting the stock-rule preset keeps extras', () => {
    const current = writeShopifyContinueForVariant(
      writeSellWithoutStockMode({ deductAt: 'SHIPPED', failedDeliveryRestock: 'on_return' }, 'ALWAYS'),
      'v1',
      true,
    )
    expect(
      mergeStockRulesPreset(current, {
        reserveAt: 'CONFIRMED',
        deductAt: 'DELIVERED',
        failedDeliveryRestock: 'immediate',
      }),
    ).toMatchObject({
      deductAt: 'DELIVERED',
      sellWithoutStockMode: 'ALWAYS',
      shopifyContinueByVariant: { v1: true },
    })
  })
})
