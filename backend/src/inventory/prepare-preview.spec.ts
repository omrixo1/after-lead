import { StockService } from './stock.service'

/**
 * Pré-contrôle « Envoyer en préparation » : entrepôts mixtes, cible forcée
 * sans stock (la commande reste Confirmée avec le motif), routage Shipper.
 */
describe('StockService.previewOrdersWarehouse', () => {
  const orders = [
    {
      id: 'o1',
      externalNumber: '#1',
      warehouseId: 'wh-tunis',
      lines: [{ variantId: 'v1', quantity: 2, title: 'Produit', lineType: 'ITEM', mappingStatus: 'MAPPED' }],
      warehouse: { name: 'Tunis', code: 'TUN' },
      fulfillmentAccount: null,
    },
    {
      id: 'o2',
      externalNumber: '#2',
      warehouseId: 'wh-sfax',
      lines: [{ variantId: 'v1', quantity: 2, title: 'Produit', lineType: 'ITEM', mappingStatus: 'MAPPED' }],
      warehouse: { name: 'Sfax', code: 'SFX' },
      fulfillmentAccount: null,
    },
    {
      id: 'o3',
      externalNumber: '#3',
      warehouseId: 'wh-shipper',
      lines: [],
      warehouse: { name: 'Shipper', code: 'SHIPPER' },
      fulfillmentAccount: { provider: 'shipper' },
    },
  ]

  function makeService(pickOk: (forceWarehouseId?: string) => boolean) {
    const prisma = {
      order: {
        findMany: jest.fn(async () => orders),
      },
      variant: {
        findFirst: jest.fn(async () => ({
          id: 'v1',
          title: 'Produit',
          sku: 'P1',
          requiresShipping: true,
          isBundle: false,
          bundleComponents: [],
          product: { sellWithoutStock: false },
        })),
        findMany: jest.fn(async () => [
          {
            id: 'v1',
            title: 'Produit',
            sku: 'P1',
            requiresShipping: true,
            isBundle: false,
            bundleComponents: [],
            product: { sellWithoutStock: false },
          },
        ]),
      },
    }
    const warehouseSelection = {
      pickForDemand: jest.fn(
        async ({ forceWarehouseId }: { forceWarehouseId?: string }) => ({
          ok: pickOk(forceWarehouseId),
          warehouseId: forceWarehouseId ?? 'wh-tunis',
          shortages: pickOk(forceWarehouseId)
            ? []
            : [{ variantId: 'v1', title: 'Produit', sku: 'P1', need: 2, available: 0 }],
        }),
      ),
      formatAwaitingMessage: jest.fn(() => 'Stock insuffisant : Produit (besoin 2, dispo 0)'),
      loadLevels: jest.fn(async () => new Map()),
    }
    const inventorySettings = {
      shouldSkipLocalReserveShip: jest.fn(async () => false),
      getSettings: jest.fn(async () => ({ stockSourceMode: 'AFTER_LEAD' })),
    }
    const warehouses = {
      listActiveOrdered: jest.fn(async () => [{ id: 'wh-tunis' }, { id: 'wh-sfax' }]),
    }
    const svc = new StockService(
      prisma as never,
      warehouses as never,
      warehouseSelection as never,
      {} as never,
      { createInbound: jest.fn(), consumeAtLocation: jest.fn(async () => []), splitMove: jest.fn() } as never,
      {} as never,
      inventorySettings as never,
    )
    return { svc, warehouseSelection, prisma }
  }

  it('lot : un seul chargement catalogue et un seul chargement de niveaux', async () => {
    const { svc, warehouseSelection, prisma } = makeService(() => true)
    await svc.previewOrdersWarehouse('t1', ['o1', 'o2', 'o3'])
    expect(prisma.variant.findMany).toHaveBeenCalledTimes(1)
    expect(warehouseSelection.loadLevels).toHaveBeenCalledTimes(1)
    expect(warehouseSelection.loadLevels).toHaveBeenCalledWith(
      expect.arrayContaining(['wh-tunis', 'wh-sfax']),
      ['v1'],
    )
  })

  it('entrepôts mixtes : assignés conservés, Shipper marqué exclu', async () => {
    const { svc } = makeService(() => true)
    const res = await svc.previewOrdersWarehouse('t1', ['o1', 'o2', 'o3'])
    expect(res.orders).toHaveLength(3)
    expect(res.orders[0]).toMatchObject({
      orderId: 'o1',
      assignedWarehouseId: 'wh-tunis',
      assignedWarehouseName: 'Tunis',
      effectiveWarehouseId: 'wh-tunis',
      stockOk: true,
      shipperRouted: false,
    })
    expect(res.orders[1]).toMatchObject({
      orderId: 'o2',
      assignedWarehouseId: 'wh-sfax',
      effectiveWarehouseId: 'wh-sfax',
      stockOk: true,
    })
    expect(res.orders[2]).toMatchObject({ orderId: 'o3', shipperRouted: true, stockOk: true })
  })

  it('déplacement vers un entrepôt sans stock → stockOk=false + motif (reste Confirmée)', async () => {
    // Stock OK à Tunis, insuffisant à Sfax.
    const { svc } = makeService((force) => force !== 'wh-sfax')
    const res = await svc.previewOrdersWarehouse('t1', ['o1'], 'wh-sfax')
    expect(res.orders[0]).toMatchObject({
      orderId: 'o1',
      assignedWarehouseId: 'wh-tunis',
      effectiveWarehouseId: 'wh-sfax',
      stockOk: false,
      reason: 'Stock insuffisant : Produit (besoin 2, dispo 0)',
    })
  })

  it('cible avec stock → stockOk=true', async () => {
    const { svc } = makeService(() => true)
    const res = await svc.previewOrdersWarehouse('t1', ['o2'], 'wh-tunis')
    expect(res.orders[0]).toMatchObject({
      orderId: 'o2',
      effectiveWarehouseId: 'wh-tunis',
      stockOk: true,
      reason: null,
    })
  })

  it('commande introuvable → stockOk=false avec motif', async () => {
    const { svc } = makeService(() => true)
    const res = await svc.previewOrdersWarehouse('t1', ['missing'])
    expect(res.orders[0]).toMatchObject({ orderId: 'missing', stockOk: false })
    expect(res.orders[0]!.reason).toBeTruthy()
  })
})
