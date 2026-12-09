import { OrderStatus } from '@prisma/client'

import { OrderCarrierService } from './order-carrier.service'

/**
 * Changing the livreur always clears tracking / carrierRef / label so the new carrier creates its own parcel.
 */
describe('OrderCarrierService.change — clears previous tracking', () => {
  it('clears AL… tracking when switching to Intigo', async () => {
    const updates: Array<Record<string, unknown>> = []
    const order = {
      id: 'ord-1',
      status: OrderStatus.CONFIRMED,
      cancelled: false,
      trackingNumber: 'AL20261209M7F15815',
      carrierRef: 'AL20261209M7F15815',
      carrier: 'none',
      carrierAccountId: null,
      assignedCarrierAccountId: 'acc-internal',
      shipmentSyncedAt: null,
      labelPrintedAt: new Date(),
      labelPrecreatedAt: null,
      shippingGov: 'Tunis',
      shippingCity: 'Tunis',
      warehouseId: null,
      boutiqueId: null,
      externalNumber: '#M7',
      carrierAccount: null,
    }
    const intigoChoice = {
      id: 'acc-intigo',
      name: 'Intigo',
      carrierKey: 'intigo',
      labelFirst: true,
      requireDelegation: false,
      isDefault: false,
      labelRequired: true,
      testMode: false,
      coveredGovernorates: null as string[] | null,
    }
    const prisma = {
      order: {
        findMany: jest.fn(async () => [order]),
        updateMany: jest.fn(async (args: Record<string, unknown>) => {
          updates.push(args)
          return { count: 1 }
        }),
      },
      shipmentScanBatchItem: {
        findMany: jest.fn(async () => []),
      },
    }
    const svc = new OrderCarrierService(
      prisma as never,
      { decryptCredentials: () => ({}) } as never,
      {
        get: () => ({ capabilities: { labels: { provided: true, printedByCarrier: true } } }),
        require: () => ({ cancelShipment: jest.fn() }),
      } as never,
    )
    jest.spyOn(svc, 'choices').mockResolvedValue([intigoChoice])
    jest.spyOn(svc, 'resolveMany').mockResolvedValue(
      new Map([
        [
          'ord-1',
          {
            id: 'acc-internal',
            name: 'Mes livreurs',
            carrierKey: 'internal',
            labelFirst: false,
            requireDelegation: false,
          },
        ],
      ]),
    )

    const result = await svc.change('t1', 'u1', ['ord-1'], 'acc-intigo')
    expect(result.changed).toEqual(['ord-1'])
    expect(updates[0]).toMatchObject({
      data: expect.objectContaining({
        trackingNumber: null,
        carrierRef: null,
        carrier: null,
        carrierAccountId: null,
        assignedCarrierAccountId: 'acc-intigo',
        labelUrl: null,
        labelPdf: null,
      }),
    })
  })
})
