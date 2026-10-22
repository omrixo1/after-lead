import { CatalogSyncOverviewService } from './catalog-sync-overview.service'

function mapping(partial: Record<string, unknown>) {
  return {
    id: 'm1',
    connectionId: 'c1',
    externalProductId: 'p-ext-1',
    externalVariantId: 'v-ext-1',
    externalSku: 'SKU-1',
    active: true,
    variantId: null,
    connection: { id: 'c1', name: 'Boutique', provider: 'shopify' },
    variant: null,
    ...partial,
  }
}

function linkedVariant() {
  return {
    id: 'var-1',
    productId: 'prod-1',
    sku: 'SKU-1',
    product: { id: 'prod-1', title: 'Crème visage', imageUrl: null },
    levels: [{ onHand: 10, reserved: 2 }],
  }
}

function makeService(mappings: Array<Record<string, unknown>>) {
  const prisma = {
    productMapping: { findMany: async () => mappings },
    channelProduct: { findMany: async () => [] },
  }
  const products = {
    listUnmapped: async () => ({ orderLineGroups: [] }),
  }
  return new CatalogSyncOverviewService(prisma as never, products as never)
}

describe('CatalogSyncOverviewService', () => {
  it('classe synchronisé / non lié / échec et calcule les KPI', async () => {
    const service = makeService([
      mapping({ id: 'm1', variantId: 'var-1', variant: linkedVariant() }),
      mapping({ id: 'm2', externalProductId: 'p-ext-2', externalVariantId: 'v-ext-2' }),
      mapping({
        id: 'm3',
        externalProductId: 'p-ext-3',
        externalVariantId: 'v-ext-3',
        active: false,
      }),
    ])
    const { kpi, rows } = await service.overview('t1')
    expect(kpi).toEqual({ total: 3, linked: 1, unlinked: 1, failed: 1 })
    const byStatus = new Map(rows.map((r) => [r.status, r]))
    expect(byStatus.get('linked')?.inventoryAvailable).toBe(8)
    expect(byStatus.get('failed')?.reason).toBe('Produit retiré de la boutique')
    // Les lignes actionnables (échec, non lié) passent avant les synchronisées.
    expect(rows.map((r) => r.status)).toEqual(['failed', 'unlinked', 'linked'])
  })

  it('filtre par statut et par recherche', async () => {
    const service = makeService([
      mapping({ id: 'm1', variantId: 'var-1', variant: linkedVariant() }),
      mapping({ id: 'm2', externalProductId: 'p-ext-2', externalVariantId: 'v-ext-2' }),
    ])
    const onlyUnlinked = await service.overview('t1', { status: 'unlinked' })
    expect(onlyUnlinked.rows).toHaveLength(1)
    expect(onlyUnlinked.kpi.total).toBe(2)
    const byQuery = await service.overview('t1', { q: 'crème' })
    expect(byQuery.rows).toHaveLength(1)
    expect(byQuery.rows[0]?.status).toBe('linked')
  })
})
