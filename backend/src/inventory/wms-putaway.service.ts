import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common'
import { AuditSource, PutawayTaskStatus } from '@prisma/client'

import { ActivityLogService } from '../activity/activity-log.service'
import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import { WmsLocationService } from './wms-location.service'
import { WmsStructureService } from './wms-structure.service'
import { WmsService } from './wms.service'

/**
 * Rangement (putaway) : tâches pour déplacer le stock de Réception → Stockage.
 */
@Injectable()
export class WmsPutawayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly locations: WmsLocationService,
    private readonly wms: WmsService,
    @Optional() private readonly activity?: ActivityLogService,
    @Optional() private readonly structure?: WmsStructureService,
  ) {}

  async ensureReceivingLocation(tenantId: string, warehouseId: string) {
    return this.locations.ensureReceivingLocation(tenantId, warehouseId)
  }

  /** Repli : premier emplacement STORAGE pickable (hors STOCK-GENERAL si d’autres existent). */
  async suggestStorageLocation(tenantId: string, warehouseId: string) {
    await this.locations.ensureDefaultLocation(tenantId, warehouseId)
    const preferred = await this.prisma.warehouseLocation.findFirst({
      where: {
        tenantId,
        warehouseId,
        active: true,
        pickable: true,
        isDefault: false,
        zone: { type: 'STORAGE' },
      },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    })
    if (preferred) return preferred
    return this.prisma.warehouseLocation.findFirst({
      where: { warehouseId, code: 'STOCK-GENERAL' },
    })
  }

  /**
   * Crée une tâche de rangement depuis le stock présent en RECV-IN
   * (ou depuis des lignes explicites).
   */
  async createTask(
    tenantId: string,
    args: {
      warehouseId: string
      sourceType?: string
      sourceRef?: string
      lines?: Array<{ variantId: string; qty: number; fromLocationId?: string }>
      assignedUserId?: string
    },
  ) {
    const wh = await this.prisma.warehouse.findFirst({
      where: { id: args.warehouseId, tenantId, kind: 'INTERNAL', archivedAt: null },
    })
    if (!wh) throw new NotFoundException(apiMessage('inventory.warehouseNotFound'))
    const recv = await this.ensureReceivingLocation(tenantId, wh.id)
    const suggested = await this.suggestStorageLocation(tenantId, wh.id)
    if (!suggested) throw new BadRequestException(apiMessage('wms.noStorageLocation'))

    let lines = args.lines
    if (!lines?.length) {
      const levels = await this.prisma.inventoryLevel.findMany({
        where: { locationId: recv.id, onHand: { gt: 0 } },
      })
      lines = levels.map((l) => ({
        variantId: l.variantId,
        qty: l.onHand,
        fromLocationId: recv.id,
      }))
    }
    if (!lines.length) throw new BadRequestException(apiMessage('wms.nothingToPutAway'))

    const perLine = this.structure
      ? await this.structure.suggestPutawayForLines(
          tenantId,
          wh.id,
          lines.map((l) => ({ variantId: l.variantId, qty: l.qty })),
        )
      : []

    return this.prisma.putawayTask.create({
      data: {
        tenantId,
        warehouseId: wh.id,
        status: PutawayTaskStatus.OPEN,
        sourceType: args.sourceType ?? 'RECEPTION',
        sourceRef: args.sourceRef ?? null,
        assignedUserId: args.assignedUserId ?? null,
        lines: {
          create: lines.map((l, i) => ({
            variantId: l.variantId,
            qtyExpected: l.qty,
            fromLocationId: l.fromLocationId ?? recv.id,
            suggestedLocationId: perLine[i]?.locationId ?? suggested.id,
          })),
        },
      },
      include: { lines: true },
    })
  }

  async listOpen(tenantId: string, warehouseId?: string | { in: string[] }) {
    return this.prisma.putawayTask.findMany({
      where: {
        tenantId,
        status: { in: [PutawayTaskStatus.OPEN, PutawayTaskStatus.IN_PROGRESS] },
        ...(warehouseId ? { warehouseId } : {}),
      },
      include: { lines: true },
      orderBy: { createdAt: 'asc' },
      take: 100,
    })
  }

  async getTask(tenantId: string, taskId: string) {
    const task = await this.prisma.putawayTask.findFirst({
      where: { id: taskId, tenantId },
      include: { lines: true },
    })
    if (!task) throw new NotFoundException(apiMessage('wms.putawayTaskNotFound'))
    const variantIds = [...new Set(task.lines.map((l) => l.variantId))]
    const locIds = [
      ...new Set(
        task.lines.flatMap((l) =>
          [l.fromLocationId, l.suggestedLocationId, l.toLocationId].filter(Boolean) as string[],
        ),
      ),
    ]
    const [variants, locations] = await Promise.all([
      this.prisma.variant.findMany({
        where: { id: { in: variantIds } },
        select: { id: true, title: true, sku: true, barcode: true },
      }),
      this.prisma.warehouseLocation.findMany({
        where: { id: { in: locIds } },
        select: { id: true, code: true, barcode: true },
      }),
    ])
    const byId = new Map(variants.map((v) => [v.id, v]))
    const locMap = new Map(locations.map((l) => [l.id, l]))
    return {
      ...task,
      lines: task.lines.map((l) => ({
        ...l,
        variant: byId.get(l.variantId) ?? null,
        fromLocation: l.fromLocationId ? locMap.get(l.fromLocationId) ?? null : null,
        suggestedLocation: l.suggestedLocationId
          ? locMap.get(l.suggestedLocationId) ?? null
          : null,
      })),
    }
  }

  /** Confirme une ligne : MOVE from → to + qtyPutaway. */
  async confirmLine(
    tenantId: string,
    args: {
      taskId: string
      lineId: string
      qty: number
      toLocationId?: string
      actorUserId?: string
    },
  ) {
    const qty = Math.floor(args.qty)
    if (qty <= 0) throw new BadRequestException(apiMessage('wms.invalidQuantity'))
    const task = await this.prisma.putawayTask.findFirst({
      where: { id: args.taskId, tenantId },
      include: { lines: true },
    })
    if (!task) throw new NotFoundException(apiMessage('wms.taskNotFound'))
    if (task.status === 'DONE' || task.status === 'CANCELLED') {
      throw new BadRequestException(apiMessage('wms.taskAlreadyClosed'))
    }
    const line = task.lines.find((l) => l.id === args.lineId)
    if (!line) throw new NotFoundException(apiMessage('wms.lineNotFound'))
    const remaining = line.qtyExpected - line.qtyPutaway
    if (qty > remaining) throw new BadRequestException(apiMessage('wms.remainingToPutAway', { remaining }))
    const fromId = line.fromLocationId
    const toId = args.toLocationId ?? line.suggestedLocationId
    if (!fromId || !toId) throw new BadRequestException(apiMessage('wms.locationsMissing'))

    await this.wms.moveStock({
      tenantId,
      fromLocationId: fromId,
      toLocationId: toId,
      variantId: line.variantId,
      qty,
      actorUserId: args.actorUserId,
    })

    if (this.activity) {
      await this.activity.append(this.prisma, {
        tenantId,
        actorUserId: args.actorUserId,
        action: 'wms.putaway.confirm',
        entityType: 'PutawayTask',
        entityId: task.id,
        description: `Putaway ×${qty}`,
        source: AuditSource.WEB,
        metadata: { module: 'wms', lineId: line.id },
      })
    }

    const updated = await this.prisma.putawayTaskLine.update({
      where: { id: line.id },
      data: {
        qtyPutaway: line.qtyPutaway + qty,
        toLocationId: toId,
      },
    })

    await this.prisma.putawayTask.update({
      where: { id: task.id },
      data: { status: PutawayTaskStatus.IN_PROGRESS },
    })

    const fresh = await this.prisma.putawayTask.findUnique({
      where: { id: task.id },
      include: { lines: true },
    })
    if (fresh && fresh.lines.every((l) => l.qtyPutaway >= l.qtyExpected)) {
      await this.prisma.putawayTask.update({
        where: { id: task.id },
        data: { status: PutawayTaskStatus.DONE, completedAt: new Date() },
      })
    }

    return updated
  }
}
