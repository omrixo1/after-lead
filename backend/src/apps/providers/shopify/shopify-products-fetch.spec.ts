import { PRODUCTS_BULK_QUERY, mapGraphqlProductsPage } from './shopify-products-fetch'

describe('PRODUCTS_BULK_QUERY', () => {
  it('ne sélectionne pas extensions (sinon erreur QueryRoot Shopify)', () => {
    expect(PRODUCTS_BULK_QUERY).not.toMatch(/\bextensions\b/)
    expect(PRODUCTS_BULK_QUERY).toContain('products(')
    expect(PRODUCTS_BULK_QUERY).toContain('inventoryLevels')
    expect(PRODUCTS_BULK_QUERY).toContain('tracked')
    expect(PRODUCTS_BULK_QUERY).toContain('quantities')
    expect(PRODUCTS_BULK_QUERY).toContain('unitCost')
  })

  it('mappe une page valide (somme available locations)', () => {
    const page = mapGraphqlProductsPage({
      data: {
        products: {
          pageInfo: { hasNextPage: false, endCursor: null },
          edges: [
            {
              node: {
                legacyResourceId: '1',
                title: 'P',
                variants: {
                  edges: [
                    {
                      node: {
                        legacyResourceId: '11',
                        title: 'Default',
                        sku: 'SKU1',
                        price: '10.00',
                        inventoryQuantity: 99,
                        inventoryItem: {
                          legacyResourceId: 'inv1',
                          tracked: true,
                          unitCost: { amount: '3.50' },
                          inventoryLevels: {
                            pageInfo: { hasNextPage: false },
                            edges: [
                              {
                                node: {
                                  location: { legacyResourceId: 'L1' },
                                  quantities: [{ name: 'available', quantity: 40 }],
                                },
                              },
                              {
                                node: {
                                  location: { legacyResourceId: 'L2' },
                                  quantities: [{ name: 'available', quantity: 6 }],
                                },
                              },
                            ],
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          ],
        },
      },
      extensions: {
        cost: {
          throttleStatus: {
            maximumAvailable: 2000,
            currentlyAvailable: 1990,
            restoreRate: 100,
          },
        },
      },
    })
    expect(page.variants).toHaveLength(1)
    expect(page.variants[0]?.sku).toBe('SKU1')
    expect(page.variants[0]?.channelOnHand).toBe(46)
    expect(page.variants[0]?.inventoryTracked).toBe(true)
    expect(page.variants[0]?.inventoryPolicy).toBe('DENY')
    expect(page.variants[0]?.costPrice).toBe(3.5)
    expect(page.throttleStatus?.currentlyAvailable).toBe(1990)
  })

  it('marque non suivi si tracked=false', () => {
    const page = mapGraphqlProductsPage({
      data: {
        products: {
          pageInfo: { hasNextPage: false, endCursor: null },
          edges: [
            {
              node: {
                legacyResourceId: '1',
                title: 'P',
                variants: {
                  edges: [
                    {
                      node: {
                        legacyResourceId: '11',
                        title: 'Default',
                        price: '1',
                        inventoryItem: { tracked: false, inventoryLevels: { edges: [] } },
                      },
                    },
                  ],
                },
              },
            },
          ],
        },
      },
    })
    expect(page.variants[0]?.inventoryTracked).toBe(false)
    expect(page.variants[0]?.channelOnHand).toBeNull()
  })
})
