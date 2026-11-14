import { WmsLocationService } from './wms-location.service'

describe('WmsLocationService seeding', () => {
  it('ensures default zones in one statement, skipping existing ones', async () => {
    const db = { warehouseZone: { createMany: jest.fn(async () => ({ count: 0 })) } }
    await new WmsLocationService(db as never).ensureZonesForWarehouse('t1', 'wh1')
    expect(db.warehouseZone.createMany).toHaveBeenCalledTimes(1)
    const arg = (db.warehouseZone.createMany.mock.calls[0] as unknown as [{ data: Array<{ type: string }>; skipDuplicates: boolean }])[0]
    expect(arg.skipDuplicates).toBe(true)
    expect(arg.data.map((z) => z.type)).toEqual(
      expect.arrayContaining(['RECEIVING', 'STORAGE', 'PICKING', 'PACKING', 'SHIPPING', 'QUARANTINE']),
    )
  })

  it('request path: an existing default location costs one lookup and no write', async () => {
    const loc = { id: 'loc1', code: 'STOCK-GENERAL' }
    const db = {
      warehouseLocation: { findUnique: jest.fn(async () => loc), createMany: jest.fn() },
      warehouseZone: { createMany: jest.fn(), findMany: jest.fn() },
    }
    const svc = new WmsLocationService(db as never)
    await expect(svc.defaultLocationId('t1', 'wh1')).resolves.toBe('loc1')
    expect(db.warehouseLocation.findUnique).toHaveBeenCalledTimes(1)
    expect(db.warehouseZone.createMany).not.toHaveBeenCalled()
    expect(db.warehouseLocation.createMany).not.toHaveBeenCalled()
  })

  it('seeds an unseeded warehouse once (zones + STOCK-GENERAL + RECV-IN)', async () => {
    const created = { id: 'loc-new', code: 'STOCK-GENERAL' }
    const db = {
      warehouseLocation: {
        findUnique: jest.fn(async () => null),
        findUniqueOrThrow: jest.fn(async () => created),
        createMany: jest.fn(async () => ({ count: 2 })),
      },
      warehouseZone: {
        createMany: jest.fn(async () => ({ count: 10 })),
        findMany: jest.fn(async () => [
          { id: 'z-st', type: 'STORAGE' },
          { id: 'z-rc', type: 'RECEIVING' },
        ]),
      },
    }
    const svc = new WmsLocationService(db as never)
    await expect(svc.ensureDefaultLocation('t1', 'wh1')).resolves.toBe(created)
    const locs = (db.warehouseLocation.createMany.mock.calls[0] as unknown as [{ data: Array<{ code: string; zoneId: string }> }])[0].data
    expect(locs).toEqual([
      expect.objectContaining({ code: 'STOCK-GENERAL', zoneId: 'z-st' }),
      expect.objectContaining({ code: 'RECV-IN', zoneId: 'z-rc' }),
    ])
  })

  it('seeds outside the caller transaction; the transaction only reads', async () => {
    const recv = { id: 'loc-recv', code: 'RECV-IN' }
    const prisma = {
      warehouseLocation: { createMany: jest.fn(async () => ({ count: 2 })) },
      warehouseZone: {
        createMany: jest.fn(async () => ({ count: 10 })),
        findMany: jest.fn(async () => [
          { id: 'z-st', type: 'STORAGE' },
          { id: 'z-rc', type: 'RECEIVING' },
        ]),
      },
    }
    const tx = {
      warehouseLocation: {
        findUnique: jest.fn(async () => null),
        findUniqueOrThrow: jest.fn(async () => recv),
        createMany: jest.fn(),
      },
      warehouseZone: { createMany: jest.fn(), findMany: jest.fn() },
    }
    const svc = new WmsLocationService(prisma as never)
    await expect(svc.receivingLocationId('t1', 'wh1', tx as never)).resolves.toBe('loc-recv')
    expect(prisma.warehouseZone.createMany).toHaveBeenCalledTimes(1)
    expect(prisma.warehouseLocation.createMany).toHaveBeenCalledTimes(1)
    expect(tx.warehouseZone.createMany).not.toHaveBeenCalled()
    expect(tx.warehouseLocation.createMany).not.toHaveBeenCalled()
    expect(tx.warehouseLocation.findUniqueOrThrow).toHaveBeenCalledTimes(1)
  })
})
