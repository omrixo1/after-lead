import { DAMAGED_LOCATION_CODE, WmsLocationService } from './wms-location.service'

describe('ensureDamagedLocation', () => {
  it('returns the existing ENDOMMAGE bin without creating another', async () => {
    const existing = { id: 'loc-dmg', code: DAMAGED_LOCATION_CODE }
    const db = {
      warehouseLocation: { findUnique: jest.fn(async () => existing), create: jest.fn() },
    }
    const loc = await new WmsLocationService(db as never).ensureDamagedLocation('t1', 'wh1', db as never)
    expect(loc).toEqual(existing)
    expect(db.warehouseLocation.create).not.toHaveBeenCalled()
  })

  it('creates ENDOMMAGE in the SCRAP zone when missing', async () => {
    const created = { id: 'loc-new', code: DAMAGED_LOCATION_CODE }
    const db = {
      warehouseLocation: {
        findUnique: jest.fn(async () => null),
        create: jest.fn(async () => created),
        createMany: jest.fn(),
        findUniqueOrThrow: jest.fn(),
      },
      warehouseZone: {
        createMany: jest.fn(async () => ({ count: 10 })),
        findFirst: jest.fn(async () => ({ id: 'z-scrap' })),
        findMany: jest.fn(async () => []),
      },
    }
    const loc = await new WmsLocationService(db as never).ensureDamagedLocation('t1', 'wh1', db as never)
    expect(loc).toEqual(created)
    expect(db.warehouseLocation.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ code: 'ENDOMMAGE', pickable: false, zoneId: 'z-scrap' }),
      }),
    )
  })
})
