import { WmsLocationService } from './wms-location.service'

describe('WmsLocationService.ensureZonesForWarehouse', () => {
  it('reads existing zones once and only upserts the missing ones', async () => {
    const db = {
      warehouseZone: {
        findMany: jest.fn(async () => [{ type: 'RECEIVING' }, { type: 'STORAGE' }, { type: 'PICKING' }]),
        upsert: jest.fn(async () => ({})),
      },
    }
    const svc = new WmsLocationService(db as never)
    await svc.ensureZonesForWarehouse('t1', 'wh1')
    const types = db.warehouseZone.upsert.mock.calls.map(
      (c) => (c as unknown as [{ create: { type: string } }])[0].create.type,
    )
    expect(db.warehouseZone.findMany).toHaveBeenCalledTimes(1)
    expect(types).not.toContain('RECEIVING')
    expect(types).not.toContain('STORAGE')
    expect(types).toContain('SHIPPING')
  })

  it('does no write when every default zone exists', async () => {
    const all = [
      'RECEIVING', 'QUALITY_CHECK', 'STORAGE', 'PICKING', 'STAGING', 'PACKING', 'SHIPPING',
      'RETURNS_QC', 'QUARANTINE', 'SCRAP',
    ]
    const db = {
      warehouseZone: {
        findMany: jest.fn(async () => all.map((type) => ({ type }))),
        upsert: jest.fn(async () => ({})),
      },
    }
    await new WmsLocationService(db as never).ensureZonesForWarehouse('t1', 'wh1')
    expect(db.warehouseZone.upsert).not.toHaveBeenCalled()
  })
})
