import { WmsPickService } from './wms-pick.service'

const variants = [
  { id: 'v1', title: 'Default Title', sku: 'SKU-1', barcode: null, product: { title: 'Sérum Vitamine C' } },
  { id: 'v2', title: 'Rouge / M', sku: 'SKU-2', barcode: null, product: { title: 'Robe été' } },
]
const line = (id: string, variantId: string) => ({
  id,
  variantId,
  locationId: 'loc1',
  qtyExpected: 1,
  qtyPicked: 0,
  sortOrder: 0,
  oldestReceivedAt: null,
})
const task = {
  id: 't1',
  tenantId: 'ten',
  warehouseId: 'wh1',
  orderId: 'ord1',
  status: 'OPEN',
  lines: [line('l1', 'v1'), line('l2', 'v2')],
}

function makeService() {
  const prisma = {
    pickTask: {
      findFirst: jest.fn().mockResolvedValue(task),
      findMany: jest.fn().mockResolvedValue([task]),
    },
    variant: { findMany: jest.fn().mockResolvedValue(variants) },
    warehouseLocation: { findMany: jest.fn().mockResolvedValue([{ id: 'loc1', code: 'A-01', barcode: null }]) },
    order: {
      findFirst: jest.fn().mockResolvedValue({ id: 'ord1', externalNumber: '#1026', customerName: 'Amira Ben Ali' }),
    },
  }
  const inventorySettings = { getSettings: jest.fn().mockResolvedValue({ wmsEnabled: true }) }
  const svc = new WmsPickService(
    prisma as never,
    {} as never,
    {} as never,
    {} as never,
    inventorySettings as never,
    {} as never,
  )
  return { svc, prisma }
}

describe('WmsPickService product names', () => {
  it('pick task exposes the order number and product names (never « Default Title »)', async () => {
    const { svc, prisma } = makeService()
    const res = await svc.getTaskForPick('ten', 't1')

    expect(res.order).toEqual({ id: 'ord1', externalNumber: '#1026', customerName: 'Amira Ben Ali' })
    expect(prisma.order.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'ord1', tenantId: 'ten' } }),
    )
    const titles = res.lines.map((l) => l.variant?.displayTitle)
    expect(titles[0]).toBe('Sérum Vitamine C')
    expect(titles[1]).toContain('Robe été')
    expect(titles[1]).toContain('Rouge / M')
    expect(titles.join(' ')).not.toMatch(/Default Title/)
  })

  it('picking list allocation uses product names', async () => {
    const { svc } = makeService()
    const alloc = await svc.allocationForOrders('ten', ['ord1'])
    const rows = alloc?.get('ord1') ?? []

    expect(rows.map((r) => r.title)[0]).toBe('Sérum Vitamine C')
    expect(rows.map((r) => r.title).join(' ')).not.toMatch(/Default Title/)
    expect(rows[0]?.locationCode).toBe('A-01')
  })
})
