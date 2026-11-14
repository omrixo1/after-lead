import { Prisma } from '@prisma/client'

import { orderCod, sumCod } from './cod-amount'
import { ManifestShippingService } from './manifest-shipping.service'
import { ShipmentService } from './shipment.service'

/** #1026 on the walk: Shopify order stored with total 749.95 and no delivery fee. */
const order1026 = {
  id: 'o1026',
  externalNumber: '#1026',
  total: new Prisma.Decimal('749.95'),
  shippingFee: new Prisma.Decimal('0'),
  currency: 'TND',
  isCod: true,
  lines: [{ title: 'The Collection Snowboard: Liquid', quantity: 1, unitPrice: 749.95 }],
}

describe('orderCod', () => {
  it('adds the default delivery fee when none is stored (756.95, as on the order)', () => {
    expect(orderCod(order1026)).toEqual({ fee: 7, total: 756.95 })
  })

  it('keeps a stored fee and the discount already in the total', () => {
    expect(orderCod({ total: 105, shippingFee: 8 })).toEqual({ fee: 8, total: 105 })
    // lines 100 + fee 7 − discount 10 = 97
    expect(orderCod({ total: 97, shippingFee: 7 })).toEqual({ fee: 7, total: 97 })
  })

  it('sums several orders to the millime', () => {
    expect(sumCod([order1026, { total: 50.1, shippingFee: 7 }])).toBe(807.05)
  })
})

describe('labels and manifest print the COD total', () => {
  it('label payload: shipping fee 7, total TTC 756.95, no phantom discount', async () => {
    const svc = new ShipmentService(
      { tenant: { findUnique: jest.fn().mockResolvedValue({ name: 'Vea' }) } } as never,
      {} as never,
      { getSettings: jest.fn().mockResolvedValue({ labelFormat: 'A6_THERMAL', labelDecimals: 3, showHtVat: false }) } as never,
      {} as never,
      { toSvg: jest.fn().mockResolvedValue('<svg/>') } as never,
      {
        ensureForPrintMany: jest.fn().mockResolvedValue(new Map([['o1026', { url: 'https://s/x' }]])),
      } as never,
      {} as never,
      {
        resolveSender: jest.fn().mockResolvedValue({ name: 'Vea', phone: '1', address: 'a', mf: null, vatRate: 19 }),
        documentLocale: jest.fn().mockResolvedValue('fr'),
        assertSenderReady: jest.fn(),
      } as never,
      {} as never,
      {} as never,
    )
    const payload = await (svc as unknown as {
      buildLabelsPayload: (t: string, o: unknown[]) => Promise<{ labels: Array<Record<string, unknown>> }>
    }).buildLabelsPayload('t1', [
      { ...order1026, trackingNumber: 'TRK1026', warehouseId: null, warehouse: { name: 'Entrepôt' }, carrier: 'none', carrierAccount: null },
    ])
    expect(payload.labels[0]).toMatchObject({ shippingFee: 7, totalTtc: 756.95, discount: 0 })
  })

  it('manifest rows and total use the COD total', async () => {
    const prisma = {
      shippingManifest: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'm1',
          code: 'M-1',
          warehouse: { id: 'w1', name: 'Entrepôt' },
          carrierAccount: null,
          courierLabel: null,
          pickupDate: null,
          items: [{ orderId: 'o1026', order: { ...order1026, customerName: 'C', customerPhone: '1', lotId: null, lot: null } }],
        }),
        update: jest.fn(),
      },
      tenantCompany: { findUnique: jest.fn().mockResolvedValue(null) },
    }
    const tokens = {
      ensureForPrint: jest.fn().mockResolvedValue({ url: 'https://s/x' }),
      hashToken: jest.fn().mockReturnValue('h'),
      shortUrl: jest.fn().mockReturnValue('https://s/m'),
    }
    const svc = new ManifestShippingService(prisma as never, tokens as never, {} as never, {} as never, {} as never, {} as never)
    const data = await svc.printData('t1', 'm1')
    expect(data.rows[0].cod).toBe('756.950 TND')
    expect(data.totalCod).toBe('756.950 TND')
    expect(data).toMatchObject({ hasCarrier: false, carrierName: 'Sans transporteur', warehouseName: 'Entrepôt' })
  })

  it('manifest without its own warehouse prints the orders’ warehouse', async () => {
    const prisma = {
      shippingManifest: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'm2',
          code: 'M-2',
          warehouse: null,
          carrierAccount: { id: 'c1', name: 'Intigo', carrierKey: 'intigo' },
          courierLabel: null,
          pickupDate: null,
          items: [
            {
              orderId: 'o1026',
              order: { ...order1026, customerName: 'C', customerPhone: '1', lotId: null, lot: null, warehouse: { name: 'Entrepôt principal' } },
            },
          ],
        }),
        update: jest.fn(),
      },
      tenantCompany: { findUnique: jest.fn().mockResolvedValue(null) },
    }
    const tokens = {
      ensureForPrint: jest.fn().mockResolvedValue({ url: 'https://s/x' }),
      hashToken: jest.fn().mockReturnValue('h'),
      shortUrl: jest.fn().mockReturnValue('https://s/m'),
    }
    const svc = new ManifestShippingService(prisma as never, tokens as never, {} as never, {} as never, {} as never, {} as never)
    const data = await svc.printData('t1', 'm2')
    expect(data).toMatchObject({ hasCarrier: true, carrierName: 'Intigo', warehouseName: 'Entrepôt principal' })
  })
})
