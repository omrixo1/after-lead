import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import {
  OrderStatus,
  PickTaskStatus,
  PickWaveKind,
  PickWavePriorityMode,
  PickWaveStatus,
  type Prisma,
} from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { mapLimit, REQUEST_DB_CONCURRENCY } from '../common/map-limit'
import { PrismaService } from '../prisma/prisma.service'
import { InventorySettingsService } from './inventory-settings.service'
import { StockService } from './stock.service'
import { WmsPackService } from './wms-pack.service'
import { WmsPickService } from './wms-pick.service'
import { WmsPrepackService } from './wms-prepack.service'
import { WmsStructureService } from './wms-structure.service'
import {
  classifyBucket,
  isAddressBlocked,
  nextWaveCode,
  primaryVariantId,
  unitCountOf,
  type BucketOrder,
  type WaveBucket,
} from './wms-wave-bucket'
import { labelCodeConditions } from '../shipping/label-barcode'
import { qrOrderIdOf } from '../scan/qr-order-id'

type CreateWaveInput = {
  warehouseId: string
  kind: PickWaveKind
  boutiqueId?: string | null
  carrierAccountId?: string | null
  cutoffAt?: string | null
  priorityMode?: PickWavePriorityMode
  maxOrders?: number | null
  maxUnits?: number | null
  variantIds?: string[]
  orderIds?: string[]
  suggestionKey?: string | null
  assignedUserId?: string | null
  actorUserId?: string
}

/**
 * Planification vagues volume : KPIs, suggestions, création + réserve bulk.
 */
@Injectable()
export class WmsWavePlanningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventorySettings: InventorySettingsService,
    private readonly stock: StockService,
    private readonly pick: WmsPickService,
    private readonly pack: WmsPackService,
    private readonly prepack: WmsPrepackService,
    private readonly structure: WmsStructureService,
  ) {}

  private async assertWms(tenantId: string) {
    return this.inventorySettings.getSettings(tenantId)
  }

  private async caps(tenantId: string) {
    const row = await this.prisma.tenantInventorySettings.findUnique({ where: { tenantId } })
    return {
      mono: row?.wmsWaveMonoCap ?? 500,
      multi: row?.wmsWaveMultiCap ?? 50,
      labelOnly: row?.wmsWaveLabelOnlyCap ?? 1000,
    }
  }

  private async loadEligibleOrders(
    tenantId: string,
    warehouseId: string,
    filters?: {
      boutiqueId?: string | null
      carrierAccountId?: string | null
      cutoffAt?: Date | null
      /** Parcel-only: label waves pull CONFIRMED (À étiqueter), not PACKING. */
      parcelOnly?: boolean
    },
  ): Promise<BucketOrder[]> {
    const inWave = await this.prisma.pickTask.findMany({
      where: {
        tenantId,
        warehouseId,
        status: { in: [PickTaskStatus.OPEN, PickTaskStatus.IN_PROGRESS] },
        waveId: { not: null },
        orderId: { not: null },
      },
      select: { orderId: true },
    })
    const busy = new Set(inWave.map((t) => t.orderId!).filter(Boolean))

    const where: Prisma.OrderWhereInput = {
      tenantId,
      warehouseId,
      cancelled: false,
      ...(filters?.parcelOnly
        ? { status: OrderStatus.CONFIRMED }
        : {
            OR: [
              { status: OrderStatus.PACKING },
              { status: OrderStatus.CONFIRMED, releasedToWarehouseAt: { not: null } },
            ],
          }),
      ...(filters?.boutiqueId ? { boutiqueId: filters.boutiqueId } : {}),
      ...(filters?.carrierAccountId ? { carrierAccountId: filters.carrierAccountId } : {}),
    }
    const rows = await this.prisma.order.findMany({
      where,
      orderBy: [{ confirmedAt: 'asc' }, { createdAt: 'asc' }],
      take: 8000,
      select: {
        id: true,
        lines: true,
        shippingGov: true,
        shippingCity: true,
        boutiqueId: true,
        carrierAccountId: true,
        confirmedAt: true,
        createdAt: true,
      },
    })
    return rows
      .filter((o) => !busy.has(o.id))
      .filter((o) => {
        if (!filters?.cutoffAt) return true
        // cutoff: confirmed before cut-off (or created if no confirmedAt)
        const t = o.confirmedAt ?? o.createdAt
        return t.getTime() <= filters.cutoffAt!.getTime()
      })
  }

  private async templateFreeMap(tenantId: string, warehouseId: string) {
    const [templates, stocks] = await Promise.all([
      this.prisma.wmsPackTemplate.findMany({
        where: { tenantId, active: true },
        select: { id: true, signature: true, name: true, code: true },
      }),
      this.prisma.wmsPrepackStock.findMany({
        where: { tenantId, warehouseId },
        select: { templateId: true, qtyParcels: true, qtyReserved: true },
      }),
    ])
    const freeBy = new Map(stocks.map((s) => [s.templateId, s.qtyParcels - s.qtyReserved]))
    const bySig = new Map<string, { id: string; free: number; name: string; code: string }>()
    for (const t of templates) {
      bySig.set(t.signature, {
        id: t.id,
        free: freeBy.get(t.id) ?? 0,
        name: t.name,
        code: t.code,
      })
    }
    return bySig
  }

  async boardKpis(tenantId: string, warehouseId: string) {
    const settings = await this.assertWms(tenantId)
    const parcelOnly = settings.reservationMode === 'PARCEL_ONLY'
    const [orders, templateBySig, waves, progress] = await Promise.all([
      this.loadEligibleOrders(tenantId, warehouseId, { parcelOnly }),
      this.templateFreeMap(tenantId, warehouseId),
      this.prisma.pickWave.findMany({
        where: {
          tenantId,
          warehouseId,
          status: { in: [PickWaveStatus.OPEN, PickWaveStatus.PICKING, PickWaveStatus.SORTING] },
        },
        select: {
          id: true,
          assignedUserId: true,
          status: true,
          orderCount: true,
          packedOrders: true,
          kind: true,
          code: true,
        },
      }),
      this.prisma.order.groupBy({
        by: ['status'],
        where: {
          tenantId,
          warehouseId,
          status: {
            in: parcelOnly
              ? [OrderStatus.CONFIRMED, OrderStatus.READY_TO_SHIP, OrderStatus.SHIPPED]
              : [OrderStatus.PACKING, OrderStatus.READY_TO_SHIP, OrderStatus.SHIPPED],
          },
          updatedAt: { gte: startOfUtcDay(new Date()) },
        },
        _count: { _all: true },
      }),
    ])

    let labelOnly = 0
    let mono = 0
    let multi = 0
    let blocked = 0
    const reservedByOrder = parcelOnly
      ? await this.prepack.availabilityForOrders(
          tenantId,
          orders.map((o) => ({ id: o.id, lines: o.lines, warehouseId })),
        )
      : null
    for (const o of orders) {
      if (parcelOnly) {
        const avail = reservedByOrder?.get(o.id)
        if (isAddressBlocked(o)) blocked += 1
        else if (avail?.status === 'RESERVED' || avail?.status === 'USED') labelOnly += 1
        else blocked += 1
        continue
      }
      const c = classifyBucket(o, { templateBySig })
      if (c.bucket === 'LABEL_ONLY') labelOnly += 1
      else if (c.bucket === 'MONO') mono += 1
      else if (c.bucket === 'MULTI') multi += 1
      else blocked += 1
    }

    const byStatus = new Map(progress.map((p) => [p.status, p._count._all]))
    const pickerLoad = new Map<string, { waves: number; orders: number }>()
    for (const w of waves) {
      if (!w.assignedUserId) continue
      const cur = pickerLoad.get(w.assignedUserId) ?? { waves: 0, orders: 0 }
      cur.waves += 1
      cur.orders += w.orderCount
      pickerLoad.set(w.assignedUserId, cur)
    }
    const pickerIds = [...pickerLoad.keys()]
    const pickers = pickerIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: pickerIds } },
          select: { id: true, fullName: true, email: true },
        })
      : []
    const pickerName = new Map(pickers.map((u) => [u.id, u.fullName || u.email || u.id]))

    return {
      buckets: {
        labelOnly,
        mono: parcelOnly ? 0 : mono,
        multi: parcelOnly ? 0 : multi,
        blocked,
      },
      progress: {
        packing: parcelOnly
          ? (byStatus.get(OrderStatus.CONFIRMED) ?? 0)
          : (byStatus.get(OrderStatus.PACKING) ?? 0),
        readyToShip: byStatus.get(OrderStatus.READY_TO_SHIP) ?? 0,
        shipped: byStatus.get(OrderStatus.SHIPPED) ?? 0,
      },
      openWaves: waves.length,
      workload: [...pickerLoad.entries()].map(([userId, v]) => ({
        userId,
        name: pickerName.get(userId) ?? userId,
        ...v,
      })),
      reservationMode: parcelOnly ? 'PARCEL_ONLY' : 'SHELF',
    }
  }

  async suggestions(tenantId: string, warehouseId: string) {
    const settings = await this.assertWms(tenantId)
    const parcelOnly = settings.reservationMode === 'PARCEL_ONLY'
    const caps = await this.caps(tenantId)
    const [orders, templateBySig, variants] = await Promise.all([
      this.loadEligibleOrders(tenantId, warehouseId, { parcelOnly }),
      this.templateFreeMap(tenantId, warehouseId),
      this.prisma.variant.findMany({
        where: { product: { tenantId } },
        select: { id: true, sku: true, title: true, product: { select: { title: true } } },
        take: 5000,
      }),
    ])
    const variantName = new Map(
      variants.map((v) => [v.id, v.title || v.sku || v.product.title || v.id]),
    )

    const labelGroups = new Map<string, string[]>()
    const monoGroups = new Map<string, string[]>()
    const multiOrders: string[] = []
    const reservedByOrder = parcelOnly
      ? await this.prepack.availabilityForOrders(
          tenantId,
          orders.map((o) => ({ id: o.id, lines: o.lines, warehouseId })),
        )
      : null

    for (const o of orders) {
      if (parcelOnly) {
        const avail = reservedByOrder?.get(o.id)
        if (!avail || avail.status === 'AVAILABLE') continue
        // Group by template code → resolve id from templateBySig values
        const tpl = [...templateBySig.entries()].find(([, v]) => v.code === avail.code)?.[1]
        const templateId = tpl?.id
        if (!templateId) continue
        const list = labelGroups.get(templateId) ?? []
        list.push(o.id)
        labelGroups.set(templateId, list)
        continue
      }
      const c = classifyBucket(o, { templateBySig })
      if (c.bucket === 'LABEL_ONLY' && c.templateId) {
        const list = labelGroups.get(c.templateId) ?? []
        list.push(o.id)
        labelGroups.set(c.templateId, list)
      } else if (c.bucket === 'MONO') {
        const vid = primaryVariantId(o.lines)
        if (!vid) continue
        const list = monoGroups.get(vid) ?? []
        list.push(o.id)
        monoGroups.set(vid, list)
      } else if (c.bucket === 'MULTI') {
        multiOrders.push(o.id)
      }
    }

    type Suggestion = {
      key: string
      kind: PickWaveKind
      title: string
      orderCount: number
      orderIds: string[]
      variantId?: string
      templateId?: string
    }
    const out: Suggestion[] = []

    for (const [templateId, ids] of labelGroups) {
      const tpl = [...templateBySig.values()].find((t) => t.id === templateId)
      // Parcel mode: parcels already reserved — do not cap by free stock.
      const cap = parcelOnly
        ? Math.min(caps.labelOnly, ids.length)
        : Math.min(caps.labelOnly, tpl?.free ?? 0)
      const take = ids.slice(0, cap)
      if (take.length < 1) continue
      out.push({
        key: `label:${templateId}`,
        kind: PickWaveKind.LABEL_ONLY,
        title: tpl ? `${tpl.name} — ${take.length} colis prêts` : `Colis prêts — ${take.length}`,
        orderCount: take.length,
        orderIds: take,
        templateId,
      })
    }
    if (!parcelOnly) for (const [variantId, ids] of monoGroups) {
      const take = ids.slice(0, caps.mono)
      if (take.length < 2 && take.length < 1) continue
      if (take.length < 1) continue
      const name = variantName.get(variantId) ?? variantId
      out.push({
        key: `mono:${variantId}`,
        kind: PickWaveKind.MONO,
        title: `${name} — ${take.length} commandes mono`,
        orderCount: take.length,
        orderIds: take,
        variantId,
      })
    }
    // Multi: chunk by cap (zone clustering v1 = sequential oldest). Skip in parcel-only mode.
    for (let i = 0; !parcelOnly && i < multiOrders.length && out.length < 40; i += caps.multi) {
      const chunk = multiOrders.slice(i, i + caps.multi)
      if (!chunk.length) break
      out.push({
        key: `multi:chunk:${i}`,
        kind: PickWaveKind.MULTI,
        title: `Multi — ${chunk.length} commandes`,
        orderCount: chunk.length,
        orderIds: chunk,
      })
    }

    return {
      items: out.sort((a, b) => b.orderCount - a.orderCount).slice(0, 24),
      caps,
    }
  }

  async listWaves(
    tenantId: string,
    args: { warehouseId: string; status?: PickWaveStatus; cursor?: string; take?: number },
  ) {
    await this.assertWms(tenantId)
    const take = Math.min(Math.max(args.take ?? 50, 1), 100)
    const rows = await this.prisma.pickWave.findMany({
      where: {
        tenantId,
        warehouseId: args.warehouseId,
        ...(args.status ? { status: args.status } : {}),
      },
      orderBy: [{ createdAt: 'desc' }],
      take: take + 1,
      ...(args.cursor ? { cursor: { id: args.cursor }, skip: 1 } : {}),
    })
    const hasMore = rows.length > take
    const items = hasMore ? rows.slice(0, take) : rows
    const userIds = [...new Set(items.map((w) => w.assignedUserId).filter(Boolean))] as string[]
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, fullName: true, email: true },
        })
      : []
    const byUser = new Map(users.map((u) => [u.id, u.fullName || u.email]))
    return {
      items: items.map((w) => ({
        ...serializeWave(w),
        assignedName: w.assignedUserId ? byUser.get(w.assignedUserId) ?? null : null,
        progressPct:
          w.orderCount > 0 ? Math.round((w.packedOrders / w.orderCount) * 100) : 0,
      })),
      nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null,
    }
  }

  async getWave(tenantId: string, waveId: string) {
    await this.assertWms(tenantId)
    const wave = await this.prisma.pickWave.findFirst({
      where: { id: waveId, tenantId },
      include: {
        lines: { orderBy: { sortOrder: 'asc' }, take: 500 },
        _count: { select: { tasks: true } },
      },
    })
    if (!wave) throw new NotFoundException(apiMessage('wms.waveNotFound'))
    let assignedName: string | null = null
    if (wave.assignedUserId) {
      const u = await this.prisma.user.findUnique({
        where: { id: wave.assignedUserId },
        select: { fullName: true, email: true },
      })
      assignedName = u?.fullName || u?.email || null
    }
    return {
      ...serializeWave(wave),
      assignedName,
      lines: wave.lines,
      taskCount: wave._count.tasks,
      progressPct: wave.orderCount > 0 ? Math.round((wave.packedOrders / wave.orderCount) * 100) : 0,
    }
  }

  async listWaveOrders(
    tenantId: string,
    waveId: string,
    args: { cursor?: string; take?: number },
  ) {
    await this.assertWms(tenantId)
    const wave = await this.prisma.pickWave.findFirst({
      where: { id: waveId, tenantId },
      select: { id: true },
    })
    if (!wave) throw new NotFoundException(apiMessage('wms.waveNotFound'))
    const take = Math.min(Math.max(args.take ?? 50, 1), 100)
    const tasks = await this.prisma.pickTask.findMany({
      where: { waveId, tenantId },
      orderBy: [{ toteNumber: 'asc' }, { createdAt: 'asc' }],
      take: take + 1,
      ...(args.cursor ? { cursor: { id: args.cursor }, skip: 1 } : {}),
      select: {
        id: true,
        orderId: true,
        status: true,
        toteNumber: true,
        bucketSnapshot: true,
        blockReason: true,
      },
    })
    const hasMore = tasks.length > take
    const page = hasMore ? tasks.slice(0, take) : tasks
    const orderIds = page.map((t) => t.orderId!).filter(Boolean)
    const orders = orderIds.length
      ? await this.prisma.order.findMany({
          where: { id: { in: orderIds } },
          select: {
            id: true,
            externalNumber: true,
            customerName: true,
            status: true,
            labelPrintedAt: true,
          },
        })
      : []
    const byId = new Map(orders.map((o) => [o.id, o]))
    return {
      items: page.map((t) => ({
        taskId: t.id,
        orderId: t.orderId,
        status: t.status,
        toteNumber: t.toteNumber,
        bucketSnapshot: t.bucketSnapshot,
        blockReason: t.blockReason,
        order: t.orderId ? byId.get(t.orderId) ?? null : null,
      })),
      nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null,
    }
  }

  async claimWave(tenantId: string, waveId: string, userId: string) {
    await this.assertWms(tenantId)
    const wave = await this.prisma.pickWave.findFirst({ where: { id: waveId, tenantId } })
    if (!wave) throw new NotFoundException(apiMessage('wms.waveNotFound'))
    if (wave.status === PickWaveStatus.DONE || wave.status === PickWaveStatus.CANCELLED) {
      throw new BadRequestException(apiMessage('wms.waveClosed'))
    }
    if (wave.assignedUserId && wave.assignedUserId !== userId) {
      throw new BadRequestException(apiMessage('wms.waveAlreadyAssigned'))
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const w = await tx.pickWave.update({
        where: { id: waveId },
        data: {
          assignedUserId: userId,
          status: wave.status === PickWaveStatus.OPEN ? PickWaveStatus.PICKING : wave.status,
        },
      })
      await tx.pickTask.updateMany({
        where: {
          waveId,
          status: { in: [PickTaskStatus.OPEN, PickTaskStatus.IN_PROGRESS] },
        },
        data: { assignedUserId: userId },
      })
      return w
    })
    return serializeWave(updated)
  }

  async assignWave(tenantId: string, waveId: string, userId: string | null) {
    await this.assertWms(tenantId)
    const wave = await this.prisma.pickWave.findFirst({ where: { id: waveId, tenantId } })
    if (!wave) throw new NotFoundException(apiMessage('wms.waveNotFound'))
    const updated = await this.prisma.$transaction(async (tx) => {
      const w = await tx.pickWave.update({
        where: { id: waveId },
        data: { assignedUserId: userId },
      })
      await tx.pickTask.updateMany({
        where: { waveId, status: { in: [PickTaskStatus.OPEN, PickTaskStatus.IN_PROGRESS] } },
        data: { assignedUserId: userId },
      })
      return w
    })
    return serializeWave(updated)
  }

  async getWaveLines(tenantId: string, waveId: string) {
    const wave = await this.getWave(tenantId, waveId)
    const variantIds = [...new Set(wave.lines.map((l) => l.variantId))]
    const locationIds = [...new Set(wave.lines.map((l) => l.locationId))]
    const [variants, locations] = await Promise.all([
      this.prisma.variant.findMany({
        where: { id: { in: variantIds } },
        select: { id: true, sku: true, title: true, barcode: true, product: { select: { title: true } } },
      }),
      this.prisma.warehouseLocation.findMany({
        where: { id: { in: locationIds } },
        select: { id: true, code: true, barcode: true },
      }),
    ])
    const vMap = new Map(variants.map((v) => [v.id, v]))
    const lMap = new Map(locations.map((l) => [l.id, l]))
    return {
      wave: {
        id: wave.id,
        code: wave.code,
        kind: wave.kind,
        status: wave.status,
        orderCount: wave.orderCount,
        unitCount: wave.unitCount,
        pickedUnits: wave.pickedUnits,
      },
      lines: wave.lines.map((l) => {
        const v = vMap.get(l.variantId)
        const loc = lMap.get(l.locationId)
        return {
          ...l,
          variantTitle: v?.title || v?.product.title || v?.sku || l.variantId,
          variantSku: v?.sku ?? null,
          variantBarcode: v?.barcode ?? null,
          locationCode: loc?.code ?? l.locationId,
          locationBarcode: loc?.barcode ?? null,
        }
      }),
    }
  }

  async confirmWaveLine(
    tenantId: string,
    args: { waveId: string; lineId: string; qty: number; actorUserId: string },
  ) {
    await this.assertWms(tenantId)
    const qty = Math.trunc(Number(args.qty))
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new BadRequestException(apiMessage('common.invalid', { field: 'qty' }))
    }
    const line = await this.prisma.pickWaveLine.findFirst({
      where: { id: args.lineId, waveId: args.waveId },
      include: { wave: true },
    })
    if (!line || line.wave.tenantId !== tenantId) {
      throw new NotFoundException(apiMessage('wms.waveLineNotFound'))
    }
    if (line.wave.status === PickWaveStatus.DONE || line.wave.status === PickWaveStatus.CANCELLED) {
      throw new BadRequestException(apiMessage('wms.waveClosed'))
    }
    const remaining = line.qtyExpected - line.qtyPicked
    if (qty > remaining) {
      throw new BadRequestException(apiMessage('wms.pickQtyExceeds', { remaining }))
    }

    // Distribute confirm across matching task lines (FIFO consume via pick.confirmLine).
    const taskLines = await this.prisma.pickTaskLine.findMany({
      where: {
        task: {
          waveId: args.waveId,
          status: { in: [PickTaskStatus.OPEN, PickTaskStatus.IN_PROGRESS] },
        },
        variantId: line.variantId,
        locationId: line.locationId,
      },
      orderBy: { createdAt: 'asc' },
      include: { task: { select: { id: true } } },
    })
    let left = qty
    for (const tl of taskLines) {
      if (left <= 0) break
      const need = tl.qtyExpected - tl.qtyPicked
      if (need <= 0) continue
      const take = Math.min(need, left)
      await this.pick.confirmLine(tenantId, {
        taskId: tl.task.id,
        lineId: tl.id,
        qty: take,
        actorUserId: args.actorUserId,
      })
      left -= take
    }
    if (left > 0) {
      throw new BadRequestException(apiMessage('wms.pickQtyExceeds', { remaining: qty - left }))
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const l = await tx.pickWaveLine.update({
        where: { id: line.id },
        data: { qtyPicked: { increment: qty } },
      })
      await tx.pickWave.update({
        where: { id: args.waveId },
        data: {
          pickedUnits: { increment: qty },
          status:
            line.wave.status === PickWaveStatus.OPEN || line.wave.status === PickWaveStatus.PICKING
              ? PickWaveStatus.PICKING
              : line.wave.status,
        },
      })
      const openLeft = await tx.pickTask.count({
        where: {
          waveId: args.waveId,
          status: { in: [PickTaskStatus.OPEN, PickTaskStatus.IN_PROGRESS] },
        },
      })
      if (openLeft === 0 && line.wave.kind !== PickWaveKind.LABEL_ONLY) {
        await tx.pickWave.update({
          where: { id: args.waveId },
          data: { status: PickWaveStatus.SORTING },
        })
      }
      return l
    })
    return updated
  }

  /**
   * Crée une vague planifiée : sélection + réserve (stock ou prépack) + tâches + lignes agrégées.
   */
  async createPlannedWave(tenantId: string, input: CreateWaveInput) {
    const settings = await this.assertWms(tenantId)
    const parcelOnly = settings.reservationMode === 'PARCEL_ONLY'
    if (parcelOnly && input.kind !== PickWaveKind.LABEL_ONLY) {
      throw new BadRequestException(apiMessage('wms.parcelModeLabelWavesOnly'))
    }
    if (!settings.wmsWavePicking) {
      // Auto-enable wave picking when using the board create path
      await this.prisma.tenantInventorySettings.upsert({
        where: { tenantId },
        create: { tenantId, wmsWavePicking: true },
        update: { wmsWavePicking: true },
      })
    }
    const caps = await this.caps(tenantId)
    const kind = input.kind
    const cap =
      kind === PickWaveKind.MONO
        ? caps.mono
        : kind === PickWaveKind.LABEL_ONLY
          ? caps.labelOnly
          : caps.multi
    const maxOrders = Math.min(input.maxOrders ?? cap, cap)
    const priorityMode = input.priorityMode ?? PickWavePriorityMode.OLDEST
    const cutoffAt = input.cutoffAt ? new Date(input.cutoffAt) : null

    if (input.suggestionKey) {
      const existing = await this.prisma.pickWave.findFirst({
        where: {
          tenantId,
          warehouseId: input.warehouseId,
          suggestionKey: input.suggestionKey,
          status: { not: PickWaveStatus.CANCELLED },
        },
      })
      if (existing) return { wave: serializeWave(existing), tasks: [], reused: true as const }
    }

    const templateBySig = await this.templateFreeMap(tenantId, input.warehouseId)
    let candidates =
      input.orderIds && input.orderIds.length
        ? await this.prisma.order.findMany({
            where: {
              tenantId,
              warehouseId: input.warehouseId,
              id: { in: input.orderIds },
              cancelled: false,
              ...(parcelOnly
                ? { status: OrderStatus.CONFIRMED }
                : {
                    OR: [
                      { status: OrderStatus.PACKING },
                      { status: OrderStatus.CONFIRMED, releasedToWarehouseAt: { not: null } },
                    ],
                  }),
            },
            select: {
              id: true,
              lines: true,
              shippingGov: true,
              shippingCity: true,
              boutiqueId: true,
              carrierAccountId: true,
              confirmedAt: true,
              createdAt: true,
            },
          })
        : await this.loadEligibleOrders(tenantId, input.warehouseId, {
            boutiqueId: input.boutiqueId,
            carrierAccountId: input.carrierAccountId,
            cutoffAt,
            parcelOnly,
          })

    if (input.variantIds?.length) {
      const want = new Set(input.variantIds)
      candidates = candidates.filter((o) => {
        const vid = primaryVariantId(o.lines)
        return vid && want.has(vid)
      })
    }

    const reservedByOrder = parcelOnly
      ? await this.prepack.availabilityForOrders(
          tenantId,
          candidates.map((o) => ({ id: o.id, lines: o.lines, warehouseId: input.warehouseId })),
        )
      : null
    const classified = candidates
      .map((o) => {
        if (parcelOnly) {
          const avail = reservedByOrder?.get(o.id)
          if (isAddressBlocked(o)) return { order: o, bucket: 'BLOCKED' as const }
          if (avail?.status === 'RESERVED' || avail?.status === 'USED') {
            const tpl = [...templateBySig.values()].find((t) => t.code === avail.code)
            return { order: o, bucket: 'LABEL_ONLY' as const, templateId: tpl?.id }
          }
          return { order: o, bucket: 'BLOCKED' as const }
        }
        return { order: o, ...classifyBucket(o, { templateBySig }) }
      })
      .filter((c) => c.bucket === kindToBucket(kind))

    classified.sort((a, b) => {
      const ta = (a.order.confirmedAt ?? a.order.createdAt).getTime()
      const tb = (b.order.confirmedAt ?? b.order.createdAt).getTime()
      return ta - tb
    })

    const selected: typeof classified = []
    let units = 0
    for (const c of classified) {
      if (selected.length >= maxOrders) break
      const u = unitCountOf(c.order.lines)
      if (input.maxUnits != null && units + u > input.maxUnits) continue
      selected.push(c)
      units += u
    }
    if (!selected.length) {
      throw new BadRequestException(apiMessage('wms.noEligibleOrder'))
    }

    const dayStart = startOfUtcDay(new Date())
    const seq =
      (await this.prisma.pickWave.count({
        where: { tenantId, warehouseId: input.warehouseId, createdAt: { gte: dayStart } },
      })) + 1
    const code = nextWaveCode(new Date(), seq)

    // Prepack reserve for LABEL_ONLY
    if (kind === PickWaveKind.LABEL_ONLY) {
      const orders = await this.prisma.order.findMany({
        where: { id: { in: selected.map((s) => s.order.id) } },
      })
      await this.prepack.reserveForOrders(tenantId, input.warehouseId, orders)
    }

    // Stock reserve for MONO/MULTI (orders may already be reserved at confirm — tryReserve is idempotent-ish)
    if (kind !== PickWaveKind.LABEL_ONLY) {
      const failed: string[] = []
      await mapLimit(selected, REQUEST_DB_CONCURRENCY, async (c) => {
        const order = await this.prisma.order.findFirst({
          where: { id: c.order.id, tenantId },
        })
        if (!order) return
        if (await this.stock.hasActiveReservation(order.id)) return
        const lines = (Array.isArray(order.lines) ? order.lines : []) as Array<{
          variantId?: string | null
          quantity?: number
        }>
        const res = await this.stock.tryReserveOrder({
          tenantId,
          orderId: order.id,
          lines: lines as never,
          actorUserId: input.actorUserId,
          preferredWarehouseId: input.warehouseId,
        })
        if (!res.ok) failed.push(order.id)
      })
      if (failed.length) {
        // drop failed from selection
        const failSet = new Set(failed)
        const kept = selected.filter((s) => !failSet.has(s.order.id))
        if (!kept.length) {
          throw new BadRequestException(apiMessage('wms.waveNoStock'))
        }
        selected.length = 0
        selected.push(...kept)
        units = selected.reduce((n, s) => n + unitCountOf(s.order.lines), 0)
      }
    }

    const wave = await this.prisma.pickWave.create({
      data: {
        tenantId,
        warehouseId: input.warehouseId,
        status: PickWaveStatus.OPEN,
        kind,
        code,
        assignedUserId: input.assignedUserId ?? null,
        boutiqueId: input.boutiqueId ?? null,
        carrierAccountId: input.carrierAccountId ?? null,
        cutoffAt,
        priorityMode,
        maxOrders,
        maxUnits: input.maxUnits ?? null,
        orderCount: selected.length,
        unitCount: units,
        suggestionKey: input.suggestionKey ?? null,
      },
    })

    if (kind === PickWaveKind.LABEL_ONLY) {
      await this.prisma.pickTask.createMany({
        data: selected.map((s) => ({
          tenantId,
          warehouseId: input.warehouseId,
          waveId: wave.id,
          orderId: s.order.id,
          status: PickTaskStatus.OPEN,
          assignedUserId: input.assignedUserId ?? input.actorUserId ?? null,
          toteNumber: null,
          bucketSnapshot: 'LABEL_ONLY',
        })),
      })
    } else {
      await this.pick.createTasksForOrders(tenantId, {
        warehouseId: input.warehouseId,
        orderIds: selected.map((s) => s.order.id),
        waveId: wave.id,
        assignedUserId: input.assignedUserId ?? input.actorUserId,
      })
      if (kind === PickWaveKind.MULTI) {
        const tasks = await this.prisma.pickTask.findMany({
          where: { waveId: wave.id },
          orderBy: { createdAt: 'asc' },
          select: { id: true },
        })
        await Promise.all(
          tasks.map((t, i) =>
            this.prisma.pickTask.update({
              where: { id: t.id },
              data: { toteNumber: i + 1, bucketSnapshot: 'MULTI' },
            }),
          ),
        )
      } else {
        await this.prisma.pickTask.updateMany({
          where: { waveId: wave.id },
          data: { bucketSnapshot: 'MONO' },
        })
      }

      const taskLines = await this.prisma.pickTaskLine.findMany({
        where: { task: { waveId: wave.id } },
        select: {
          variantId: true,
          locationId: true,
          qtyExpected: true,
          oldestReceivedAt: true,
        },
      })
      const agg = new Map<
        string,
        { variantId: string; locationId: string; qtyExpected: number; oldestReceivedAt: Date | null }
      >()
      for (const tl of taskLines) {
        const key = `${tl.variantId}|${tl.locationId}`
        const cur = agg.get(key)
        if (!cur) {
          agg.set(key, {
            variantId: tl.variantId,
            locationId: tl.locationId,
            qtyExpected: tl.qtyExpected,
            oldestReceivedAt: tl.oldestReceivedAt,
          })
        } else {
          cur.qtyExpected += tl.qtyExpected
          if (
            tl.oldestReceivedAt &&
            (!cur.oldestReceivedAt || tl.oldestReceivedAt.getTime() < cur.oldestReceivedAt.getTime())
          ) {
            cur.oldestReceivedAt = tl.oldestReceivedAt
          }
        }
      }
      let sorted = [...agg.values()]
      if (sorted.length > 1) {
        try {
          const pathOrder = await this.structure.sortByPickPath(
            tenantId,
            sorted.map((l) => l.locationId),
          )
          const rank = new Map(pathOrder.map((id, i) => [id, i]))
          sorted.sort(
            (a, b) =>
              (rank.get(a.locationId) ?? 0) - (rank.get(b.locationId) ?? 0) ||
              (a.oldestReceivedAt?.getTime() ?? 0) - (b.oldestReceivedAt?.getTime() ?? 0),
          )
        } catch {
          /* keep insertion order */
        }
      }
      if (sorted.length) {
        await this.prisma.pickWaveLine.createMany({
          data: sorted.map((l, i) => ({
            waveId: wave.id,
            variantId: l.variantId,
            locationId: l.locationId,
            qtyExpected: l.qtyExpected,
            sortOrder: (i + 1) * 10,
            oldestReceivedAt: l.oldestReceivedAt,
          })),
        })
      }
    }

    // Fix orderCount if some tasks skipped (prepack path inside createTasks)
    const taskCount = await this.prisma.pickTask.count({ where: { waveId: wave.id } })
    const final = await this.prisma.pickWave.update({
      where: { id: wave.id },
      data: {
        orderCount: taskCount,
        unitCount: units,
      },
    })
    return { wave: serializeWave(final), reused: false as const }
  }

  /** Mono scan-to-label: next open order in wave for this product barcode. */
  async monoNextScan(
    tenantId: string,
    args: { waveId: string; barcode: string; actorUserId: string },
  ) {
    await this.assertWms(tenantId)
    const wave = await this.prisma.pickWave.findFirst({ where: { id: args.waveId, tenantId } })
    if (!wave) throw new NotFoundException(apiMessage('wms.waveNotFound'))
    if (wave.kind !== PickWaveKind.MONO) {
      throw new BadRequestException(apiMessage('wms.waveWrongKind'))
    }
    const code = args.barcode.trim()
    const variant = await this.prisma.variant.findFirst({
      where: {
        product: { tenantId },
        OR: [{ barcode: code }, { sku: code }],
      },
      select: { id: true, title: true, sku: true, barcode: true, product: { select: { title: true } } },
    })
    if (!variant) throw new NotFoundException(apiMessage('wms.productNotFoundForCode'))

    const tasks = await this.prisma.pickTask.findMany({
      where: {
        waveId: args.waveId,
        status: { notIn: [PickTaskStatus.CANCELLED] },
      },
      orderBy: { createdAt: 'asc' },
      include: { lines: true },
    })
    const packNext =
      tasks.find((t) =>
        t.lines.some((l) => l.variantId === variant.id && l.qtyPicked < l.qtyExpected),
      ) ??
      tasks.find((t) => t.status !== PickTaskStatus.DONE && t.orderId) ??
      tasks.find((t) => t.status === PickTaskStatus.DONE && t.orderId)

    if (!packNext?.orderId) {
      throw new BadRequestException(apiMessage('wms.wavePackEmpty'))
    }

    const openLine = packNext.lines.find(
      (l) => l.variantId === variant.id && l.qtyPicked < l.qtyExpected,
    )
    if (openLine) {
      await this.pick.confirmLine(tenantId, {
        taskId: packNext.id,
        lineId: openLine.id,
        qty: 1,
        actorUserId: args.actorUserId,
      })
    }

    if (wave.status === PickWaveStatus.OPEN) {
      await this.prisma.pickWave.update({
        where: { id: args.waveId },
        data: { status: PickWaveStatus.SORTING },
      })
    }

    return {
      orderId: packNext.orderId,
      taskId: packNext.id,
      variant: {
        id: variant.id,
        title: variant.title || variant.product.title,
        sku: variant.sku,
        barcode: variant.barcode,
      },
      printLabel: true,
    }
  }

  /** Order IDs in packing sequence for batch label PDF (mono queue / multi tote / label-only). */
  async waveLabelOrderIds(tenantId: string, waveId: string) {
    await this.assertWms(tenantId)
    const wave = await this.prisma.pickWave.findFirst({ where: { id: waveId, tenantId } })
    if (!wave) throw new NotFoundException(apiMessage('wms.waveNotFound'))
    const tasks = await this.prisma.pickTask.findMany({
      where: {
        waveId,
        tenantId,
        status: { not: PickTaskStatus.CANCELLED },
        orderId: { not: null },
      },
      orderBy:
        wave.kind === PickWaveKind.MULTI
          ? [{ toteNumber: 'asc' }, { createdAt: 'asc' }]
          : [{ createdAt: 'asc' }],
      select: { orderId: true },
    })
    return {
      waveId,
      kind: wave.kind,
      code: wave.code,
      orderIds: tasks.map((t) => t.orderId!).filter(Boolean),
    }
  }

  /**
   * LABEL_ONLY: resolve order from label scan (tracking / external #), then consume prepack via pack scan.
   */
  async labelOnlyPack(
    tenantId: string,
    args: { waveId: string; labelBarcode: string; parcelBarcode: string; actorUserId: string },
  ) {
    await this.assertWms(tenantId)
    const wave = await this.prisma.pickWave.findFirst({ where: { id: args.waveId, tenantId } })
    if (!wave) throw new NotFoundException(apiMessage('wms.waveNotFound'))
    if (wave.kind !== PickWaveKind.LABEL_ONLY) {
      throw new BadRequestException(apiMessage('wms.waveWrongKind'))
    }
    // The QR of the label (public link) is read like its barcode: token → order of this workspace.
    const label = (await qrOrderIdOf(this.prisma, tenantId, args.labelBarcode)) ?? args.labelBarcode.trim()
    const parcel = args.parcelBarcode.trim()
    if (!label || !parcel) {
      throw new BadRequestException(apiMessage('common.required', { field: 'barcode' }))
    }

    const tasks = await this.prisma.pickTask.findMany({
      where: {
        waveId: args.waveId,
        status: { notIn: [PickTaskStatus.CANCELLED, PickTaskStatus.DONE] },
        orderId: { not: null },
      },
      select: { id: true, orderId: true },
    })
    const orderIds = tasks.map((t) => t.orderId!).filter(Boolean)
    if (!orderIds.length) throw new BadRequestException(apiMessage('wms.wavePackEmpty'))

    const order = await this.prisma.order.findFirst({
      where: {
        tenantId,
        id: { in: orderIds },
        OR: labelCodeConditions(label),
      },
      select: { id: true, externalNumber: true, trackingNumber: true },
    })
    if (!order) throw new NotFoundException(apiMessage('wms.waveOrderNotInWave'))

    const scan = await this.pack.scan(tenantId, order.id, parcel, args.actorUserId)
    if (!scan.ok) {
      return { ok: false as const, orderId: order.id, scan }
    }

    await this.markWaveOrderPacked(tenantId, args.waveId, order.id)
    if (wave.status === PickWaveStatus.OPEN || wave.status === PickWaveStatus.PICKING) {
      await this.prisma.pickWave.update({
        where: { id: args.waveId },
        data: { status: PickWaveStatus.SORTING },
      })
    }
    return { ok: true as const, orderId: order.id, scan }
  }

  async multiToteSession(tenantId: string, args: { waveId: string; toteNumber: number }) {
    await this.assertWms(tenantId)
    const wave = await this.prisma.pickWave.findFirst({ where: { id: args.waveId, tenantId } })
    if (!wave) throw new NotFoundException(apiMessage('wms.waveNotFound'))
    if (wave.kind !== PickWaveKind.MULTI) {
      throw new BadRequestException(apiMessage('wms.waveWrongKind'))
    }
    const toteNumber = Math.trunc(Number(args.toteNumber))
    if (!Number.isFinite(toteNumber) || toteNumber < 1) {
      throw new BadRequestException(apiMessage('common.invalid', { field: 'toteNumber' }))
    }
    const task = await this.prisma.pickTask.findFirst({
      where: { waveId: args.waveId, toteNumber },
      include: { lines: { orderBy: { sortOrder: 'asc' } } },
    })
    if (!task?.orderId) throw new NotFoundException(apiMessage('wms.toteNotFound'))
    const order = await this.prisma.order.findFirst({
      where: { id: task.orderId, tenantId },
      select: {
        id: true,
        externalNumber: true,
        customerName: true,
        lines: true,
        status: true,
      },
    })
    return {
      toteNumber,
      taskId: task.id,
      taskStatus: task.status,
      order,
      lines: task.lines,
    }
  }

  async markWaveOrderPacked(tenantId: string, waveId: string, orderId: string) {
    const updated = await this.prisma.pickTask.updateMany({
      where: {
        waveId,
        orderId,
        tenantId,
        status: { not: PickTaskStatus.DONE },
      },
      data: { status: PickTaskStatus.DONE, completedAt: new Date() },
    })
    if (updated.count > 0) {
      await this.prisma.pickWave.update({
        where: { id: waveId },
        data: { packedOrders: { increment: 1 } },
      })
    }
    const left = await this.prisma.pickTask.count({
      where: {
        waveId,
        status: { in: [PickTaskStatus.OPEN, PickTaskStatus.IN_PROGRESS] },
      },
    })
    if (left === 0) {
      await this.prisma.pickWave.update({
        where: { id: waveId },
        data: { status: PickWaveStatus.DONE, completedAt: new Date() },
      })
    }
  }
}

function kindToBucket(kind: PickWaveKind): WaveBucket {
  if (kind === PickWaveKind.LABEL_ONLY) return 'LABEL_ONLY'
  if (kind === PickWaveKind.MONO) return 'MONO'
  return 'MULTI'
}

function startOfUtcDay(d: Date) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
}

function serializeWave(w: {
  id: string
  tenantId: string
  warehouseId: string
  status: PickWaveStatus
  kind: PickWaveKind
  code: string
  assignedUserId: string | null
  boutiqueId: string | null
  carrierAccountId: string | null
  cutoffAt: Date | null
  priorityMode: PickWavePriorityMode
  maxOrders: number | null
  maxUnits: number | null
  orderCount: number
  unitCount: number
  pickedUnits: number
  packedOrders: number
  blockedOrders: number
  suggestionKey: string | null
  createdAt: Date
  updatedAt: Date
  completedAt: Date | null
}) {
  return {
    id: w.id,
    tenantId: w.tenantId,
    warehouseId: w.warehouseId,
    status: w.status,
    kind: w.kind,
    code: w.code,
    assignedUserId: w.assignedUserId,
    boutiqueId: w.boutiqueId,
    carrierAccountId: w.carrierAccountId,
    cutoffAt: w.cutoffAt?.toISOString() ?? null,
    priorityMode: w.priorityMode,
    maxOrders: w.maxOrders,
    maxUnits: w.maxUnits,
    orderCount: w.orderCount,
    unitCount: w.unitCount,
    pickedUnits: w.pickedUnits,
    packedOrders: w.packedOrders,
    blockedOrders: w.blockedOrders,
    suggestionKey: w.suggestionKey,
    createdAt: w.createdAt.toISOString(),
    updatedAt: w.updatedAt.toISOString(),
    completedAt: w.completedAt?.toISOString() ?? null,
  }
}
