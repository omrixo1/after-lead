import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import {
  InventoryMovementType,
  OrderStatus,
  PickTaskStatus,
  PickWaveStatus,
} from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import { InventorySettingsService } from './inventory-settings.service'
import { StockLayerService } from './stock-layer.service'
import { StockService } from './stock.service'
import { WmsLocationService } from './wms-location.service'

/**
 * Préparation (picking) FIFO : alloue les emplacements aux couches les plus
 * anciennes, chemin de picking, vague optionnelle.
 */
@Injectable()
export class WmsPickService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stockLayers: StockLayerService,
    private readonly stock: StockService,
    private readonly locations: WmsLocationService,
    private readonly inventorySettings: InventorySettingsService,
  ) {}

  private async assertWms(tenantId: string) {
    const s = await this.inventorySettings.getSettings(tenantId)
    if (!s.wmsEnabled) {
      throw new BadRequestException('Activez le WMS (Réglages → Inventaire) pour la préparation')
    }
    if (s.wmsIssueRule === 'FEFO' && !s.wmsFefo) {
      throw new BadRequestException('FEFO non disponible (Phase 5)')
    }
    return s
  }

  async ensureStagingLocation(tenantId: string, warehouseId: string) {
    await this.locations.ensureZonesForWarehouse(tenantId, warehouseId)
    const existing = await this.prisma.warehouseLocation.findUnique({
      where: { warehouseId_code: { warehouseId, code: 'STAGING-OUT' } },
    })
    if (existing) return existing
    const zone = await this.prisma.warehouseZone.findUnique({
      where: { warehouseId_type: { warehouseId, type: 'STAGING' } },
    })
    if (!zone) throw new BadRequestException('Zone Préparation manquante')
    return this.prisma.warehouseLocation.create({
      data: {
        tenantId,
        warehouseId,
        zoneId: zone.id,
        code: 'STAGING-OUT',
        barcode: `LOC-STG-${warehouseId.slice(-6).toUpperCase()}`,
        pickable: false,
        active: true,
        sortOrder: 0,
        isDefault: false,
      },
    })
  }

  /**
   * Crée des tâches de préparation pour des commandes READY (ou confirmées).
   * Alloue FIFO → lignes triées par chemin de picking.
   */
  async createTasksForOrders(
    tenantId: string,
    args: {
      warehouseId: string
      orderIds: string[]
      waveId?: string | null
      assignedUserId?: string
    },
  ) {
    const settings = await this.assertWms(tenantId)
    const wh = await this.prisma.warehouse.findFirst({
      where: { id: args.warehouseId, tenantId, kind: 'INTERNAL', archivedAt: null },
    })
    if (!wh) throw new NotFoundException('Entrepôt introuvable')
    await this.locations.ensureDefaultLocation(tenantId, wh.id)

    const orders = await this.prisma.order.findMany({
      where: {
        tenantId,
        id: { in: args.orderIds },
        status: { in: [OrderStatus.CONFIRMED, OrderStatus.PACKING, OrderStatus.READY_TO_SHIP] },
      },
    })
    if (!orders.length) throw new BadRequestException('Aucune commande éligible')

    const created = []
    for (const order of orders) {
      const existing = await this.prisma.pickTask.findFirst({
        where: {
          tenantId,
          orderId: order.id,
          status: { in: [PickTaskStatus.OPEN, PickTaskStatus.IN_PROGRESS] },
        },
      })
      if (existing) {
        created.push(existing)
        continue
      }

      const lines = (Array.isArray(order.lines) ? order.lines : []) as Array<{
        variantId?: string | null
        quantity?: number
        title?: string
      }>
      const demand = new Map<string, number>()
      for (const l of lines) {
        if (!l.variantId || !l.quantity) continue
        demand.set(l.variantId, (demand.get(l.variantId) ?? 0) + l.quantity)
      }
      if (!demand.size) continue

      const pickLines: Array<{
        variantId: string
        locationId: string
        qtyExpected: number
        sortOrder: number
        oldestReceivedAt: Date
      }> = []
      let sortBase = 0
      for (const [variantId, qty] of demand) {
        const allocs = await this.stockLayers.allocateFifoLocations(this.prisma, {
          tenantId,
          warehouseId: wh.id,
          variantId,
          qty,
          issueRule: settings.wmsIssueRule,
        })
        for (const a of allocs) {
          pickLines.push({
            variantId,
            locationId: a.locationId,
            qtyExpected: a.qty,
            sortOrder: sortBase + a.sortOrder,
            oldestReceivedAt: a.oldestReceivedAt,
          })
        }
        sortBase += 1000
      }

      const task = await this.prisma.pickTask.create({
        data: {
          tenantId,
          warehouseId: wh.id,
          waveId: args.waveId ?? null,
          orderId: order.id,
          status: PickTaskStatus.OPEN,
          assignedUserId: args.assignedUserId ?? null,
          lines: {
            create: pickLines.map((l) => ({
              variantId: l.variantId,
              locationId: l.locationId,
              qtyExpected: l.qtyExpected,
              sortOrder: l.sortOrder,
              oldestReceivedAt: l.oldestReceivedAt,
            })),
          },
        },
        include: { lines: true },
      })
      created.push(task)
    }
    return created
  }

  async createWave(
    tenantId: string,
    args: {
      warehouseId: string
      orderIds: string[]
      carrierAccountId?: string | null
      assignedUserId?: string
    },
  ) {
    const settings = await this.assertWms(tenantId)
    if (!settings.wmsWavePicking) {
      throw new BadRequestException('Activez les vagues de préparation dans les réglages')
    }
    const wave = await this.prisma.pickWave.create({
      data: {
        tenantId,
        warehouseId: args.warehouseId,
        status: PickWaveStatus.OPEN,
        carrierAccountId: args.carrierAccountId ?? null,
      },
    })
    const tasks = await this.createTasksForOrders(tenantId, {
      warehouseId: args.warehouseId,
      orderIds: args.orderIds,
      waveId: wave.id,
      assignedUserId: args.assignedUserId,
    })
    return { wave, tasks }
  }

  async listOpenTasks(tenantId: string, opts?: { warehouseId?: string; assignedUserId?: string }) {
    return this.prisma.pickTask.findMany({
      where: {
        tenantId,
        status: { in: [PickTaskStatus.OPEN, PickTaskStatus.IN_PROGRESS] },
        ...(opts?.warehouseId ? { warehouseId: opts.warehouseId } : {}),
        ...(opts?.assignedUserId ? { assignedUserId: opts.assignedUserId } : {}),
      },
      include: { lines: { orderBy: { sortOrder: 'asc' } } },
      orderBy: { createdAt: 'asc' },
      take: 100,
    })
  }

  async getTaskForPick(tenantId: string, taskId: string) {
    const task = await this.prisma.pickTask.findFirst({
      where: { id: taskId, tenantId },
      include: {
        lines: { orderBy: { sortOrder: 'asc' } },
      },
    })
    if (!task) throw new NotFoundException('Tâche de préparation introuvable')

    const [variants, locations] = await Promise.all([
      this.prisma.variant.findMany({
        where: { id: { in: [...new Set(task.lines.map((l) => l.variantId))] } },
        select: { id: true, title: true, sku: true, barcode: true },
      }),
      this.prisma.warehouseLocation.findMany({
        where: { id: { in: [...new Set(task.lines.map((l) => l.locationId))] } },
        select: { id: true, code: true, barcode: true },
      }),
    ])
    const vMap = new Map(variants.map((v) => [v.id, v]))
    const lMap = new Map(locations.map((l) => [l.id, l]))

    return {
      ...task,
      lines: task.lines.map((l) => {
        const ages = task.lines.filter(
          (x) => x.locationId === l.locationId && x.variantId === l.variantId,
        )
        const multiAge =
          ages.length > 1 ||
          (l.oldestReceivedAt != null &&
            // hint si d’autres couches plus récentes existent au même emplacement
            true)
        return {
          ...l,
          variant: vMap.get(l.variantId) ?? null,
          location: lMap.get(l.locationId) ?? null,
          fifoHint: l.oldestReceivedAt
            ? `Prendre en priorité le stock reçu le ${formatFrDate(l.oldestReceivedAt)}`
            : null,
          showFifoHint: multiAge && Boolean(l.oldestReceivedAt),
        }
      }),
    }
  }

  /**
   * Confirme une ligne de pick : MOVE emplacement → STAGING-OUT + couches FIFO
   * + mouvement PICK. La réservation commande reste jusqu’à l’expédition.
   */
  async confirmLine(
    tenantId: string,
    args: {
      taskId: string
      lineId: string
      qty: number
      actorUserId?: string
    },
  ) {
    const qty = Math.floor(args.qty)
    if (qty <= 0) throw new BadRequestException('Quantité invalide')
    await this.assertWms(tenantId)

    return this.prisma.$transaction(async (tx) => {
      const task = await tx.pickTask.findFirst({
        where: { id: args.taskId, tenantId },
        include: { lines: true },
      })
      if (!task) throw new NotFoundException('Tâche introuvable')
      if (task.status === 'DONE' || task.status === 'CANCELLED') {
        throw new BadRequestException('Tâche déjà clôturée')
      }
      const line = task.lines.find((l) => l.id === args.lineId)
      if (!line) throw new NotFoundException('Ligne introuvable')
      const remaining = line.qtyExpected - line.qtyPicked
      if (qty > remaining) throw new BadRequestException(`Reste ${remaining} à préparer`)

      const staging = await this.ensureStagingLocation(tenantId, task.warehouseId)
      // MOVE physique + couches
      await this.stock.applyLocationMove(tx, {
        variantId: line.variantId,
        warehouseId: task.warehouseId,
        fromLocationId: line.locationId,
        toLocationId: staging.id,
        qty,
      })
      await this.stockLayers.splitMove(tx, {
        tenantId,
        variantId: line.variantId,
        fromLocationId: line.locationId,
        toLocationId: staging.id,
        toWarehouseId: task.warehouseId,
        qty,
      })
      await tx.inventoryMovement.create({
        data: {
          tenantId,
          variantId: line.variantId,
          warehouseId: task.warehouseId,
          locationFromId: line.locationId,
          locationToId: staging.id,
          type: InventoryMovementType.PICK,
          qty,
          orderId: task.orderId,
          reason: 'Préparation FIFO',
          actorUserId: args.actorUserId ?? null,
        },
      })

      const updated = await tx.pickTaskLine.update({
        where: { id: line.id },
        data: { qtyPicked: line.qtyPicked + qty },
      })

      await tx.pickTask.update({
        where: { id: task.id },
        data: { status: PickTaskStatus.IN_PROGRESS },
      })

      const fresh = await tx.pickTask.findUnique({
        where: { id: task.id },
        include: { lines: true },
      })
      if (fresh && fresh.lines.every((l) => l.qtyPicked >= l.qtyExpected)) {
        await tx.pickTask.update({
          where: { id: task.id },
          data: { status: PickTaskStatus.DONE, completedAt: new Date() },
        })
        if (task.waveId) {
          const openInWave = await tx.pickTask.count({
            where: {
              waveId: task.waveId,
              status: { in: [PickTaskStatus.OPEN, PickTaskStatus.IN_PROGRESS] },
              id: { not: task.id },
            },
          })
          if (openInWave === 0) {
            await tx.pickWave.update({
              where: { id: task.waveId },
              data: { status: PickWaveStatus.DONE, completedAt: new Date() },
            })
          }
        }
      }

      return updated
    })
  }

  /** Short-pick : marque le reste comme manquant. */
  async shortLine(
    tenantId: string,
    args: { taskId: string; lineId: string; reason?: string },
  ) {
    const task = await this.prisma.pickTask.findFirst({
      where: { id: args.taskId, tenantId },
      include: { lines: true },
    })
    if (!task) throw new NotFoundException('Tâche introuvable')
    const line = task.lines.find((l) => l.id === args.lineId)
    if (!line) throw new NotFoundException('Ligne introuvable')
    await this.prisma.pickTaskLine.update({
      where: { id: line.id },
      data: { shortReason: args.reason ?? 'Rupture emplacement' },
    })
    await this.prisma.pickTask.update({
      where: { id: task.id },
      data: { status: PickTaskStatus.SHORT },
    })
    return { ok: true as const }
  }
}

function formatFrDate(d: Date): string {
  const day = String(d.getDate()).padStart(2, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const year = String(d.getFullYear()).slice(-2)
  return `${day}/${month}/${year}`
}
