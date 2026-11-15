import { InventoryMovementType } from '@prisma/client'

import { StockService } from './stock.service'

describe('writeOrderStockMovement reserveCycle', () => {
  it('keeps orderId and increments cycle after RELEASE', async () => {
    const created: Array<Record<string, unknown>> = []
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tx: any = {
      $executeRaw: jest.fn(async () => undefined),
      $queryRaw: jest.fn(async (qs: TemplateStringsArray | string, ...params: unknown[]) => {
        const sql = Array.isArray(qs) ? qs.join('?') : String(qs)
        if (sql.includes('INSERT INTO "InventoryMovement"')) {
          const row = {
            id: params[0],
            orderId: params[6] as string,
            type: params[4] as string,
            variantId: params[2] as string,
            qty: params[5] as number,
            reserveCycle: Number(params[7] ?? 0),
          }
          created.push(row)
          return [{ id: row.id }]
        }
        return []
      }),
      inventoryMovement: {
        count: jest.fn(async ({ where }: { where: { type: string } }) =>
          created.filter((m) => m.type === where.type && m.orderId === 'o1').length,
        ),
        findFirst: jest.fn(
          async ({
            where,
          }: {
            where: { orderId: string; type: string; variantId: string; reserveCycle: number }
          }) => {
            const hit = created.find(
              (m) =>
                m.orderId === where.orderId &&
                m.type === where.type &&
                m.variantId === where.variantId &&
                m.reserveCycle === where.reserveCycle,
            )
            return hit ? { id: 'existing' } : null
          },
        ),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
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
