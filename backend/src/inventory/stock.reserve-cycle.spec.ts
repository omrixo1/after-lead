import { InventoryMovementType } from '@prisma/client'

import { StockService } from './stock.service'

describe('writeOrderStockMovement reserveCycle', () => {
  it('keeps orderId and increments cycle after RELEASE', async () => {
    const created: Array<Record<string, unknown>> = []
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tx: any = {
      inventoryMovement: {
        count: jest.fn(async ({ where }: { where: { type: string } }) =>
          created.filter((m) => m.type === where.type && m.orderId === 'o1').length,
        ),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          if (
            created.some(
              (m) =>
                m.orderId === data.orderId &&
                m.type === data.type &&
                m.variantId === data.variantId &&
                m.reserveCycle === data.reserveCycle,
            )
          ) {
            const err = Object.assign(new Error('unique'), { code: 'P2002' })
            err.name = 'PrismaClientKnownRequestError'
            // mimic Prisma known error check
            const { Prisma } = require('@prisma/client')
            const e = new Prisma.PrismaClientKnownRequestError('unique', {
              code: 'P2002',
              clientVersion: 'test',
            })
            throw e
          }
          created.push(data)
          return data
        }),
      },
    }

    const stock = new StockService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    )

    const base = {
      tenantId: 't1',
      variantId: 'v1',
      warehouseId: 'w1',
      orderId: 'o1',
      qty: -2,
    }

    expect(
      await stock.writeOrderStockMovement(tx, {
        ...base,
        type: InventoryMovementType.RESERVE,
        qty: -2,
      }),
    ).toBe(true)
    expect(created[0]?.reserveCycle).toBe(0)
    expect(created[0]?.orderId).toBe('o1')

    // idempotent retry same cycle
    expect(
      await stock.writeOrderStockMovement(tx, {
        ...base,
        type: InventoryMovementType.RESERVE,
        qty: -2,
      }),
    ).toBe(false)

    expect(
      await stock.writeOrderStockMovement(tx, {
        ...base,
        type: InventoryMovementType.RELEASE,
        qty: 2,
      }),
    ).toBe(true)
    expect(created[1]?.type).toBe(InventoryMovementType.RELEASE)
    expect(created[1]?.reserveCycle).toBe(0)
    expect(created[1]?.orderId).toBe('o1')

    expect(
      await stock.writeOrderStockMovement(tx, {
        ...base,
        type: InventoryMovementType.RESERVE,
        qty: -2,
      }),
    ).toBe(true)
    expect(created[2]?.reserveCycle).toBe(1)
    expect(created[2]?.orderId).toBe('o1')
    expect(created.some((m) => m.type === InventoryMovementType.ADJUST)).toBe(false)
  })
})
