import { execSync } from 'child_process'
import * as path from 'path'

/**
 * Garde-fou : le core inventaire / apps ne doit plus hardcoder « shopify »
 * hors providers/shopify, clés i18n apps.*, docs et scripts dédiés.
 */
describe('provider-agnostic lint (grep)', () => {
  const root = path.resolve(__dirname, '../../..')

  it('pas de shopifyLocationId / pushStockToShopify dans le schéma actif', () => {
    const schema = require('fs').readFileSync(
      path.join(root, 'prisma/schema.prisma'),
      'utf8',
    ) as string
    expect(schema).not.toMatch(/shopifyLocationId/)
    expect(schema).not.toMatch(/pushStockToShopify/)
    expect(schema).toMatch(/externalLocationId/)
    expect(schema).toMatch(/pushStockToChannel/)
  })

  it('inventory/core n’importe plus shopify-graphql hors re-exports legacy', () => {
    let out = ''
    try {
      out = execSync(
        `rg -n "from ['\\\"].*shopify-graphql|shopifyGraphqlRequest" src/inventory --glob '!**/shopify-catalog-sync*' --glob '!**/*.spec.ts' || true`,
        { cwd: root, encoding: 'utf8' },
      )
    } catch {
      out = ''
    }
    // channel-inventory ne doit plus appeler GraphQL Shopify directement
    expect(out).not.toMatch(/channel-inventory/)
  })

  it('FakeProvider prouve un adapter non-Shopify', async () => {
    const { FakeProviderAdapter } = await import('../providers/fake/fake.adapter')
    const fake = new FakeProviderAdapter()
    expect(fake.key).toBe('fake')
    expect(fake.capabilities.inventory.read).toBe(true)
  })
})
