import { ProcurementService } from './procurement.service'
import type { PrismaService } from '../prisma/prisma.service'
import type { StockService } from '../inventory/stock.service'

function level(variantId: string, productTitle: string, variantTitle = '') {
  return {
    variantId,
    onHand: 0,
    reserved: 0,
    qualityControl: 0,
    damaged: 0,
    safetyStock: 0,
    reorderPoint: 5,
    variant: {
      title: variantTitle,
      sku: variantId,
      costPrice: null,
      product: { title: productTitle, status: 'ACTIVE' },
    },
  }
}

describe('ProcurementService.reorderSuggestions', () => {
  it('ne propose que des produits physiques suivis en stock (pas de cartes cadeaux)', async () => {
    const findMany = jest.fn().mockResolvedValue([
      level('v-shirt', 'T-shirt'),
      level('v-gift', 'Carte cadeau', '50 TND'),
      level('v-gift-en', 'Gift Card'),
    ])
    const prisma = {
      tenantInventorySettings: { findUnique: jest.fn().mockResolvedValue(null) },
      inventoryLevel: { findMany },
      inventoryMovement: { groupBy: jest.fn().mockResolvedValue([]) },
      financeSupplierVariant: { findMany: jest.fn().mockResolvedValue([]) },
    } as unknown as PrismaService
    const svc = new ProcurementService(prisma, {} as StockService)

    const rows = await svc.reorderSuggestions('t1')

    expect(rows.map((r) => r.variantId)).toEqual(['v-shirt'])
    expect(findMany.mock.calls[0][0].where.variant).toMatchObject({
      tenantId: 't1',
      inventoryTracked: true,
      requiresShipping: true,
      isBundle: false,
    })
  })
})
