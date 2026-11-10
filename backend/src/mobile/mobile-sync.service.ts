import { Injectable } from '@nestjs/common'
import type {
  OfflineMutationInput,
  OfflineMutationResult,
  StaffTasksDeltaDto,
} from '@afterlead/shared'

import { WAREHOUSE_FORBIDDEN_MESSAGE, type WarehouseScope } from '../inventory/warehouse-access.service'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class MobileSyncService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Enregistre / rejoue une mutation offline.
   * Si clientId déjà applied → retourne le reçu ; sinon valide l’état et applique (stub apply = receipt).
   */
  async applyMutation(args: {
    tenantId: string
    userId: string
    mutation: OfflineMutationInput
    scope?: WarehouseScope
  }): Promise<OfflineMutationResult> {
    if (args.scope && !args.scope.all) {
      const warehouseId = await this.mutationWarehouse(args.tenantId, args.mutation)
      if (warehouseId && !args.scope.warehouseIds.includes(warehouseId)) {
        return { status: 'rejected', reason: 'forbidden_warehouse', message: WAREHOUSE_FORBIDDEN_MESSAGE }
      }
    }
    const existing = await this.prisma.offlineMutationReceipt.findUnique({
      where: {
        tenantId_userId_clientId: {
          tenantId: args.tenantId,
          userId: args.userId,
          clientId: args.mutation.clientId,
        },
      },
    })
    if (existing) {
      if (existing.status === 'applied') {
        return {
          status: 'applied',
          serverTimestamp: existing.createdAt.toISOString(),
          serverId: existing.id,
        }
      }
      if (existing.status === 'conflict') {
        return {
          status: 'conflict',
          reason: (existing.conflictReason as 'STALE_STATE') || 'STALE_STATE',
          message: 'Mutation déjà en conflit',
          current: (existing.responseJson as Record<string, unknown>) ?? undefined,
        }
      }
    }

    // Validation légère d’état pour endpoints connus (order/task).
    const conflict = await this.detectConflict(args.tenantId, args.mutation)
    if (conflict) {
      await this.prisma.offlineMutationReceipt.create({
        data: {
          tenantId: args.tenantId,
          userId: args.userId,
          clientId: args.mutation.clientId,
          clientTimestamp: new Date(args.mutation.clientTimestamp),
          endpoint: args.mutation.endpoint,
          status: 'conflict',
          conflictReason: conflict.reason,
          responseJson: (conflict.current as object | undefined) ?? undefined,
        },
      })
      return conflict
    }

    const row = await this.prisma.offlineMutationReceipt.create({
      data: {
        tenantId: args.tenantId,
        userId: args.userId,
        clientId: args.mutation.clientId,
        clientTimestamp: new Date(args.mutation.clientTimestamp),
        endpoint: args.mutation.endpoint,
        status: 'applied',
        responseJson: { accepted: true },
      },
    })

    return {
      status: 'applied',
      serverId: row.id,
      serverTimestamp: row.createdAt.toISOString(),
    }
  }

  /** Warehouse targeted by an offline mutation (task, location or order), when it can be told. */
  private async mutationWarehouse(tenantId: string, mutation: OfflineMutationInput): Promise<string | null> {
    const body = (mutation.body ?? {}) as Record<string, unknown>
    const str = (key: string) => (typeof body[key] === 'string' ? (body[key] as string) : null)
    const taskId = str('taskId')
    if (taskId) {
      const isPutaway = mutation.endpoint.includes('putaway')
      const task = isPutaway
        ? await this.prisma.putawayTask.findFirst({ where: { id: taskId, tenantId }, select: { warehouseId: true } })
        : await this.prisma.pickTask.findFirst({ where: { id: taskId, tenantId }, select: { warehouseId: true } })
      if (task) return task.warehouseId
    }
    const locationId = str('locationId') ?? str('fromLocationId') ?? str('toLocationId')
    if (locationId) {
      const loc = await this.prisma.warehouseLocation.findFirst({
        where: { id: locationId, tenantId },
        select: { warehouseId: true },
      })
      if (loc) return loc.warehouseId
    }
    const orderId = str('orderId')
    if (orderId) {
      const pick = await this.prisma.pickTask.findFirst({
        where: { tenantId, orderId },
        orderBy: { createdAt: 'desc' },
        select: { warehouseId: true },
      })
      if (pick) return pick.warehouseId
    }
    return str('warehouseId')
  }

  private async detectConflict(
    tenantId: string,
    mutation: OfflineMutationInput,
  ): Promise<Extract<OfflineMutationResult, { status: 'conflict' }> | null> {
    const body = (mutation.body ?? {}) as Record<string, unknown>
    const orderId = typeof body.orderId === 'string' ? body.orderId : null
    if (orderId) {
      const order = await this.prisma.order.findFirst({
        where: { id: orderId, tenantId },
        select: { status: true, cancelled: true },
      })
      if (!order) {
        return {
          status: 'conflict',
          reason: 'STALE_STATE',
          message: 'Commande introuvable',
        }
      }
      if (order.cancelled) {
        return {
          status: 'conflict',
          reason: 'ORDER_CANCELLED',
          message: 'Commande annulée',
          current: { status: order.status, cancelled: true },
        }
      }
      if (order.status === 'SHIPPED' || order.status === 'DELIVERED') {
        return {
          status: 'conflict',
          reason: 'ORDER_ALREADY_SHIPPED',
          message: 'Commande déjà expédiée / livrée',
          current: { status: order.status },
        }
      }
    }

    const locationId = typeof body.locationId === 'string' ? body.locationId : null
    const variantId = typeof body.variantId === 'string' ? body.variantId : null
    if (locationId && variantId && mutation.endpoint.includes('putaway')) {
      const lvl = await this.prisma.inventoryLevel.findFirst({
        where: { locationId, variantId },
        select: { onHand: true },
      })
      if (lvl && lvl.onHand <= 0) {
        return {
          status: 'conflict',
          reason: 'LOCATION_EMPTY',
          message: 'Emplacement vide',
          current: { onHand: lvl.onHand },
        }
      }
    }
    return null
  }

  /** Delta « mes tâches » depuis un curseur opaque (ISO timestamp). */
  async tasksDelta(args: {
    tenantId: string
    userId: string
    cursor?: string
    limit?: number
    scope?: WarehouseScope
  }): Promise<StaffTasksDeltaDto> {
    const limit = Math.min(200, Math.max(1, args.limit ?? 50))
    const since = args.cursor ? new Date(args.cursor) : new Date(0)
    const validSince = Number.isNaN(since.getTime()) ? new Date(0) : since
    const inScope = args.scope && !args.scope.all ? { warehouseId: { in: args.scope.warehouseIds } } : {}

    const pickTasks = await this.prisma.pickTask.findMany({
      where: {
        tenantId: args.tenantId,
        OR: [{ assignedUserId: args.userId }, { assignedUserId: null }],
        updatedAt: { gt: validSince },
        ...inScope,
      },
      orderBy: { updatedAt: 'asc' },
      take: limit,
      select: {
        id: true,
        status: true,
        updatedAt: true,
        orderId: true,
      },
    })

    const putaway = await this.prisma.putawayTask.findMany({
      where: {
        tenantId: args.tenantId,
        updatedAt: { gt: validSince },
        ...inScope,
      },
      orderBy: { updatedAt: 'asc' },
      take: limit,
      select: { id: true, status: true, updatedAt: true },
    })

    const tasks = [
      ...pickTasks.map((t) => ({
        id: t.id,
        kind: 'pick' as const,
        title: `Pick ${(t.orderId ?? t.id).slice(0, 8)}`,
        status: t.status,
        updatedAt: t.updatedAt.toISOString(),
        payload: { orderId: t.orderId },
      })),
      ...putaway.map((t) => ({
        id: t.id,
        kind: 'putaway' as const,
        title: `Putaway ${t.id.slice(0, 8)}`,
        status: t.status,
        updatedAt: t.updatedAt.toISOString(),
      })),
    ]
      .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
      .slice(0, limit)

    const cursor =
      tasks.length > 0 ? tasks[tasks.length - 1]!.updatedAt : args.cursor ?? new Date().toISOString()

    return { cursor, tasks, deletedIds: [] }
  }
}
