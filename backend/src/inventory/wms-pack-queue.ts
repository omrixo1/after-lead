import { PackVerificationStatus, PickTaskStatus } from '@prisma/client'

/** Pick progress of an order waiting to be packed (non-cancelled pick tasks only). */
export type PackQueuePickState = 'NO_TASK' | 'TO_PICK' | 'PICKING' | 'PICKED'

export type PackQueueOrder = {
  id: string
  externalNumber: string | null
  customerName: string
  updatedAt: Date
  lines: unknown
  warehouse: { id: string; name: string } | null
  carrierAccount: { id: string; name: string } | null
}

export type PackQueueRow = {
  id: string
  externalNumber: string | null
  customerName: string
  updatedAt: string
  units: number
  warehouse: { id: string; name: string } | null
  carrierAccount: { id: string; name: string } | null
  pickState: PackQueuePickState
  picker: { id: string; name: string } | null
  packStatus: PackVerificationStatus | null
  /** Ready parcel reserved for the order, or a matching template with free parcels. */
  prepack: PackQueuePrepack | null
}

export type PackQueuePrepack = { status: 'RESERVED' | 'USED' | 'AVAILABLE'; code: string; name: string }

export function orderUnits(lines: unknown): number {
  if (!Array.isArray(lines)) return 0
  let n = 0
  for (const l of lines) {
    const q = Number((l as { quantity?: unknown })?.quantity)
    if (Number.isFinite(q) && q > 0) n += q
  }
  return n
}

export function pickStateOf(statuses: PickTaskStatus[]): PackQueuePickState {
  const live = statuses.filter((s) => s !== PickTaskStatus.CANCELLED)
  if (live.length === 0) return 'NO_TASK'
  if (live.some((s) => s === PickTaskStatus.IN_PROGRESS)) return 'PICKING'
  if (live.some((s) => s === PickTaskStatus.OPEN)) return 'TO_PICK'
  return 'PICKED'
}

/** Packing in progress first, then picked (ready to pack), then the rest; oldest first. */
const RANK: Record<PackQueuePickState, number> = { PICKED: 1, PICKING: 2, TO_PICK: 3, NO_TASK: 4 }

export function buildPackQueue(
  orders: PackQueueOrder[],
  tasks: Array<{ orderId: string | null; status: PickTaskStatus; assignedUserId: string | null }>,
  sessions: Array<{ orderId: string; status: PackVerificationStatus }>,
  users: Map<string, string>,
  parcels: Map<string, PackQueuePrepack> = new Map(),
): PackQueueRow[] {
  const tasksByOrder = new Map<string, typeof tasks>()
  for (const t of tasks) {
    if (!t.orderId) continue
    const list = tasksByOrder.get(t.orderId) ?? []
    list.push(t)
    tasksByOrder.set(t.orderId, list)
  }
  const sessionByOrder = new Map(sessions.map((s) => [s.orderId, s.status]))
  const rows = orders.map((o): PackQueueRow => {
    const orderTasks = tasksByOrder.get(o.id) ?? []
    const assignee = orderTasks.find(
      (t) => t.assignedUserId && t.status !== PickTaskStatus.CANCELLED,
    )?.assignedUserId
    const packStatus = sessionByOrder.get(o.id) ?? null
    return {
      id: o.id,
      externalNumber: o.externalNumber,
      customerName: o.customerName,
      updatedAt: o.updatedAt.toISOString(),
      units: orderUnits(o.lines),
      warehouse: o.warehouse,
      carrierAccount: o.carrierAccount,
      pickState: pickStateOf(orderTasks.map((t) => t.status)),
      picker: assignee ? { id: assignee, name: users.get(assignee) ?? '' } : null,
      packStatus: packStatus === PackVerificationStatus.CANCELLED ? null : packStatus,
      prepack: parcels.get(o.id) ?? null,
    }
  })
  const rank = (r: PackQueueRow) =>
    r.packStatus === PackVerificationStatus.OPEN ? 0 : r.prepack ? RANK.PICKED : RANK[r.pickState]
  return rows.sort((a, b) => rank(a) - rank(b) || a.updatedAt.localeCompare(b.updatedAt))
}
