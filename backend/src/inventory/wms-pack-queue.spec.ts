import { PackVerificationStatus, PickTaskStatus } from '@prisma/client'

import { buildPackQueue, orderUnits, pickStateOf, type PackQueueOrder } from './wms-pack-queue'

function order(id: string, minutes: number): PackQueueOrder {
  return {
    id,
    externalNumber: `#${id}`,
    customerName: 'Client',
    updatedAt: new Date(Date.UTC(2026, 10, 13, 10, minutes)),
    lines: [{ quantity: 2 }, { quantity: '1' }, { title: 'no qty' }],
    warehouse: null,
    carrierAccount: null,
  }
}

describe('wms pack queue', () => {
  it('counts units from the order lines JSON', () => {
    expect(orderUnits([{ quantity: 2 }, { quantity: '1' }, {}])).toBe(3)
    expect(orderUnits(null)).toBe(0)
  })

  it('derives pick state, ignoring cancelled tasks', () => {
    expect(pickStateOf([])).toBe('NO_TASK')
    expect(pickStateOf([PickTaskStatus.CANCELLED])).toBe('NO_TASK')
    expect(pickStateOf([PickTaskStatus.OPEN])).toBe('TO_PICK')
    expect(pickStateOf([PickTaskStatus.OPEN, PickTaskStatus.IN_PROGRESS])).toBe('PICKING')
    expect(pickStateOf([PickTaskStatus.DONE, PickTaskStatus.CANCELLED])).toBe('PICKED')
    expect(pickStateOf([PickTaskStatus.SHORT])).toBe('PICKED')
  })

  it('orders: packing in progress, picked, picking, to pick, no task; oldest first', () => {
    const rows = buildPackQueue(
      [order('none', 1), order('todo', 2), order('picked-late', 9), order('picked', 3), order('open', 8)],
      [
        { orderId: 'todo', status: PickTaskStatus.OPEN, assignedUserId: 'u1' },
        { orderId: 'picked', status: PickTaskStatus.DONE, assignedUserId: null },
        { orderId: 'picked-late', status: PickTaskStatus.DONE, assignedUserId: null },
        { orderId: 'open', status: PickTaskStatus.DONE, assignedUserId: null },
      ],
      [
        { orderId: 'open', status: PackVerificationStatus.OPEN },
        { orderId: 'picked', status: PackVerificationStatus.CANCELLED },
      ],
      new Map([['u1', 'Sami']]),
    )
    expect(rows.map((r) => r.id)).toEqual(['open', 'picked', 'picked-late', 'todo', 'none'])
    expect(rows.find((r) => r.id === 'todo')?.picker).toEqual({ id: 'u1', name: 'Sami' })
    expect(rows.find((r) => r.id === 'picked')?.packStatus).toBeNull()
    expect(rows[0]?.units).toBe(3)
  })
})
