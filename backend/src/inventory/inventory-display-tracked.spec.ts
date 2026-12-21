import { isInventoryDisplayTracked } from './inventory.types'

describe('isInventoryDisplayTracked', () => {
  it('shows qty when local InventoryLevel exists even if Shopify untracked', () => {
    expect(
      isInventoryDisplayTracked({
        inventoryTracked: false,
        hasLocalLevel: true,
        mappedToMaster: false,
      }),
    ).toBe(true)
  })

  it('is Non suivi only when untracked and no local level', () => {
    expect(
      isInventoryDisplayTracked({
        inventoryTracked: false,
        hasLocalLevel: false,
        mappedToMaster: true,
      }),
    ).toBe(false)
  })

  it('tracks when Shopify tracked and mapped', () => {
    expect(
      isInventoryDisplayTracked({
        inventoryTracked: true,
        hasLocalLevel: false,
        mappedToMaster: true,
      }),
    ).toBe(true)
  })

  it('hides when tracked but not mapped and no local level', () => {
    expect(
      isInventoryDisplayTracked({
        inventoryTracked: true,
        hasLocalLevel: false,
        mappedToMaster: false,
      }),
    ).toBe(false)
  })

  it('After Lead tracks every physical variant even when Shopify says untracked', () => {
    expect(
      isInventoryDisplayTracked({
        inventoryTracked: false,
        hasLocalLevel: false,
        mappedToMaster: false,
        afterLeadSource: true,
      }),
    ).toBe(true)
  })
})
