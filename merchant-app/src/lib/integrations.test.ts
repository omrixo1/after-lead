import { describe, expect, it } from 'vitest'

import type { IntegrationCatalogEntry } from '@/lib/integrations-api'
import {
  connectedEntries,
  filterCatalog,
  groupByCategory,
  visibleCatalogEntries,
} from '@/lib/integrations'

function entry(
  key: string,
  uiCategory: IntegrationCatalogEntry['uiCategory'],
  connectedCount = 0,
  displayName = key,
): IntegrationCatalogEntry {
  return {
    key,
    displayName,
    logo: '',
    category: 'store',
    authType: 'oauth',
    description: `Description ${key}`,
    uiCategory,
    connectedCount,
  }
}

const ENTRIES: IntegrationCatalogEntry[] = [
  entry('shopify', 'boutiques', 2, 'Shopify'),
  entry('woocommerce', 'boutiques', 0, 'WooCommerce'),
  entry('custom_api', 'boutiques', 0, 'API personnalisée'),
  entry('first_delivery', 'livraison', 1, 'First Delivery'),
  entry('shipper', 'fulfillment', 0, 'Shipper'),
  entry('internal', 'fulfillment', 0, 'Livraison interne'),
  entry('whatsapp', 'messagerie', 0, 'WhatsApp'),
  entry('google_sheets', 'outils', 0, 'Google Sheets'),
]

describe('visibleCatalogEntries', () => {
  it('garde les connectées + API personnalisée, livraison interne, Shipper, Intigo', () => {
    expect(visibleCatalogEntries(ENTRIES).map((e) => e.key).sort()).toEqual([
      'custom_api',
      'first_delivery',
      'internal',
      'shipper',
      'shopify',
    ])
    expect(visibleCatalogEntries([entry('intigo', 'livraison', 0, 'Intigo')]).map((e) => e.key)).toEqual([
      'intigo',
    ])
  })
})

describe('connectedEntries', () => {
  it('ne garde que les intégrations avec au moins un compte', () => {
    expect(connectedEntries(ENTRIES).map((e) => e.key)).toEqual(['shopify', 'first_delivery'])
  })
})

describe('filterCatalog', () => {
  it('filtre par catégorie chip', () => {
    const rows = filterCatalog(ENTRIES, { category: 'boutiques', query: '' })
    expect(rows.map((e) => e.key)).toEqual(['shopify', 'woocommerce', 'custom_api'])
  })

  it('recherche sur nom, description et clé (insensible à la casse)', () => {
    expect(filterCatalog(ENTRIES, { category: 'all', query: 'FIRST' }).map((e) => e.key)).toEqual([
      'first_delivery',
    ])
    expect(filterCatalog(ENTRIES, { category: 'all', query: 'description shipper' })).toHaveLength(1)
  })

  it('combine chip et recherche', () => {
    expect(filterCatalog(ENTRIES, { category: 'livraison', query: 'shopify' })).toEqual([])
  })
})

describe('groupByCategory', () => {
  it('groupe dans l’ordre des catégories et omet les vides', () => {
    const groups = groupByCategory(ENTRIES)
    expect(groups.map((g) => g.category)).toEqual([
      'boutiques',
      'livraison',
      'fulfillment',
      'messagerie',
      'outils',
    ])
    expect(groups[0]?.entries).toHaveLength(3)
  })
})
