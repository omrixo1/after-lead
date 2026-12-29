import { readdirSync, readFileSync, statSync } from 'fs'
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
    const inventoryRoot = path.join(root, 'src/inventory')
    const hits: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name)
        if (statSync(full).isDirectory()) {
          walk(full)
          continue
        }
        if (!name.endsWith('.ts') || name.endsWith('.spec.ts') || name.startsWith('shopify-catalog-sync')) {
          continue
        }
        const src = readFileSync(full, 'utf8')
        if (/from ['"].*shopify-graphql|shopifyGraphqlRequest/.test(src)) {
          hits.push(path.relative(inventoryRoot, full).split(path.sep).join('/'))
        }
      }
    }
    walk(inventoryRoot)
    // channel-inventory ne doit plus appeler GraphQL Shopify directement
    expect(hits.join('\n')).not.toMatch(/channel-inventory/)
  })

  it('FakeProvider prouve un adapter non-Shopify', async () => {
    const { FakeProviderAdapter } = await import('../providers/fake/fake.adapter')
    const fake = new FakeProviderAdapter()
    expect(fake.key).toBe('fake')
    expect(fake.capabilities.inventory.read).toBe(true)
  })
})
