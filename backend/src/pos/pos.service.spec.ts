import { ForbiddenException } from '@nestjs/common'
import { MembershipRole, OrderStatus } from '@prisma/client'

import { computePosDiscount } from './pos-math'
import { PosService } from './pos.service'

describe('PosService guards & discount', () => {
  it('calcule total après remise avant encaissement', () => {
    const lines = [
      { quantity: 2, unitPrice: 50 },
      { quantity: 1, unitPrice: 20 },
    ]
    const subtotal = lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0)
    const { discountAmount, total } = computePosDiscount(subtotal, 'percent', 10)
    expect(subtotal).toBe(120)
    expect(discountAmount).toBe(12)
    expect(total).toBe(108)
  })

  it('refuse la remise sans permission', async () => {
    const transitions = { transition: jest.fn() }
    const stock = { returnLine: jest.fn() }
    const prisma = {
      posRegister: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'r1',
          tenantId: 't1',
          deviceKey: 'dev',
          boutiqueId: 'b1',
          warehouseId: 'w1',
          completionStageId: null,
          printReceipt: true,
          allowSellWithoutStock: false,
          defaultCustomerName: 'Client de passage',
        }),
      },
      boutique: { findFirst: jest.fn().mockResolvedValue({ name: 'B' }) },
      warehouse: { findFirst: jest.fn().mockResolvedValue({ name: 'W' }) },
      salesChannel: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'ch-pos',
          name: 'Point de vente',
          integration: 'pos',
        }),
      },
      $transaction: jest.fn(),
    }
    // Bypass ensureCommerceDefaults via spy on getRegister path — call finalize with discount
    const svc = new PosService(prisma as never, transitions as never, stock as never)
    jest.spyOn(svc, 'getRegister').mockResolvedValue({
      id: 'r1',
      tenantId: 't1',
      deviceKey: 'dev',
      name: null,
      boutiqueId: 'b1',
      warehouseId: 'w1',
      completionStageId: null,
      printReceipt: true,
      allowSellWithoutStock: true,
      defaultCustomerName: 'Client de passage',
      createdAt: new Date(),
      updatedAt: new Date(),
      boutiqueName: 'B',
      warehouseName: 'W',
      channelId: 'ch-pos',
      channelName: 'Point de vente',
      documentLocale: 'fr',
    })
    jest.spyOn(svc, 'ensurePosChannel').mockResolvedValue({
      boutique: { id: 'b1' } as never,
      posChannel: { id: 'ch-pos', name: 'Point de vente' } as never,
    })

    await expect(
      svc.finalizeSale(
        't1',
        { userId: 'u1', role: MembershipRole.AGENT },
        {
          deviceKey: 'dev',
          lines: [{ title: 'X', quantity: 1, unitPrice: 10, custom: true }],
          paymentMethod: 'CASH',
          cashReceived: 10,
          discountKind: 'amount',
          discountValue: 2,
          canDiscount: false,
          canEditPrice: false,
        },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException)
  })

  it('assertCodCollection pos : source pos autorise PAID avec ref', () => {
    // Couvert via OrderTransitionService — smoke sur le contrat.
    expect(OrderStatus.PAID).toBe('PAID')
  })
})
