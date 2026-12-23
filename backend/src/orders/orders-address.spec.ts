import { BadRequestException } from '@nestjs/common'
import { OrderStatus } from '@prisma/client'

import { OrdersService } from './orders.service'

function makeSvc(order: Record<string, unknown> | null) {
  const update = jest.fn(async () => ({}))
  const history = jest.fn(async () => ({}))
  const prisma = {
    order: { findFirst: jest.fn(async () => order) },
    $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ order: { update }, orderStatusHistory: { create: history } }),
    ),
  }
  const svc = new OrdersService(prisma as never, {} as never, {} as never, {} as never)
  jest.spyOn(svc, 'getById').mockResolvedValue({ id: 'o1' } as never)
  return { svc, update, history }
}

const base = {
  id: 'o1',
  status: OrderStatus.CONFIRMED,
  shippingAddress: '12 rue de Marseille',
  shippingGov: 'Tunis',
  shippingCity: 'Bab Bhar',
  shippingLocality: null,
  shippingLandmark: null,
  shippingZip: null,
  trackingNumber: null,
  labelPrintedAt: null,
}

describe('OrdersService.patchAddress', () => {
  it('saves the new délégation, drops the stored carrier délégation and logs the change', async () => {
    const { svc, update, history } = makeSvc(base)
    await svc.patchAddress('t1', 'o1', { shippingCity: ' La Marsa ' }, 'u1')
    expect(update).toHaveBeenCalledWith({
      where: { id: 'o1' },
      data: expect.objectContaining({ shippingCity: 'La Marsa', fulfillmentDivision2: null }),
    })
    expect(history).toHaveBeenCalledTimes(1)
  })

  it('a printed label gets a new version (must be reprinted)', async () => {
    const { svc, update } = makeSvc({ ...base, labelPrintedAt: new Date() })
    await svc.patchAddress('t1', 'o1', { shippingAddress: '5 avenue Habib Bourguiba' })
    const data = (update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data
    expect(data.labelVersion).toEqual({ increment: 1 })
    expect(data).not.toHaveProperty('fulfillmentDivision2')
  })

  it('refuses a délégation that is not one of the gouvernorat (La Marsa under Ariana)', async () => {
    const { svc, update } = makeSvc(base)
    await expect(svc.patchAddress('t1', 'o1', { shippingGov: 'Ariana' })).rejects.toBeInstanceOf(BadRequestException)
    await expect(svc.patchAddress('t1', 'o1', { shippingGov: 'Ariana', shippingCity: 'La Marsa' })).rejects.toBeInstanceOf(
      BadRequestException,
    )
    expect(update).not.toHaveBeenCalled()
    await svc.patchAddress('t1', 'o1', { shippingGov: 'Ariana', shippingCity: 'Soukra' })
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('saves repère, localité and code postal; an unchanged detail writes nothing', async () => {
    const { svc, update } = makeSvc(base)
    await svc.patchAddress('t1', 'o1', { shippingLandmark: ' face à la poste ', shippingZip: '1000' })
    expect(update).toHaveBeenCalledWith({
      where: { id: 'o1' },
      data: expect.objectContaining({ shippingLandmark: 'face à la poste', shippingZip: '1000' }),
    })
    const again = makeSvc({ ...base, shippingZip: '1000' })
    await again.svc.patchAddress('t1', 'o1', { shippingZip: '1000', shippingLocality: '' })
    expect(again.update).not.toHaveBeenCalled()
    await expect(again.svc.patchAddress('t1', 'o1', { shippingZip: '10' })).rejects.toBeInstanceOf(BadRequestException)
  })

  it('an empty street is accepted on a confirmed order', async () => {
    const { svc, update } = makeSvc(base)
    await svc.patchAddress('t1', 'o1', { shippingAddress: '  ' })
    expect(update).toHaveBeenCalledWith({
      where: { id: 'o1' },
      data: expect.objectContaining({ shippingAddress: '' }),
    })
  })

  it('unchanged address writes nothing', async () => {
    const { svc, update } = makeSvc(base)
    await svc.patchAddress('t1', 'o1', { shippingCity: 'Bab Bhar', shippingAddress: '12 rue de Marseille ' })
    expect(update).not.toHaveBeenCalled()
  })

  it('locked once the parcel is with the carrier', async () => {
    await expect(makeSvc({ ...base, status: OrderStatus.SHIPPED }).svc.patchAddress('t1', 'o1', { shippingCity: 'x' })).rejects.toBeInstanceOf(
      BadRequestException,
    )
    await expect(makeSvc({ ...base, trackingNumber: 'TRK1' }).svc.patchAddress('t1', 'o1', { shippingCity: 'x' })).rejects.toBeInstanceOf(
      BadRequestException,
    )
  })
})
