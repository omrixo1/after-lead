import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
  Optional,
  forwardRef,
} from '@nestjs/common'
import {
  AuditSource,
  InventoryMovementType,
  OrderStatus,
  PickTaskStatus,
  PickWaveStatus,
  type PickTaskLine,
} from '@prisma/client'
import { comparePickPath } from '@afterlead/shared'

import { ActivityLogService } from '../activity/activity-log.service'
import { apiMessage } from '../common/api-text'
import { mapLimit, REQUEST_DB_CONCURRENCY } from '../common/map-limit'
import { perfStep } from '../common/perf-trace'
import { storedReason } from '../common/stored-reason'
import { displayProductTitle } from '../confirmation/confirmation.types'
import { OrderChangeHooks } from '../orders/order-change-hooks.service'
import { OrderTransitionService } from '../orders/order-transition.service'
import { PrismaService } from '../prisma/prisma.service'
import { InventorySettingsService } from './inventory-settings.service'
import { StockLayerService } from './stock-layer.service'
import { StockService } from './stock.service'
import { findPackingWithoutPickTask } from './wms-pick-backfill'
import { eligiblePickers, pickLineProgress, PICKER_ROLES } from './wms-pick-board'
import { WmsLocationService } from './wms-location.service'
import { WmsPrepackService } from './wms-prepack.service'
import { WmsStructureService } from './wms-structure.service'

const PICK_TASK_BATCH_MS = 300

/**
 * Préparation (picking) FIFO : alloue les emplacements aux couches les plus
 * anciennes, chemin de picking, vague optionnelle.
 */
@Injectable()
export class WmsPickService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stockLayers: StockLayerService,
    private readonly stock: StockService,
    private readonly locations: WmsLocationService,
    private readonly inventorySettings: InventorySettingsService,
    @Inject(forwardRef(() => OrderTransitionService))
    private readonly transitions: OrderTransitionService,
    @Optional() private readonly activity?: ActivityLogService,
    @Optional() private readonly structure?: WmsStructureService,
    @Optional() private readonly changeHooks?: OrderChangeHooks,
    @Optional() private readonly prepack?: WmsPrepackService,
  ) {}

  private readonly logger = new Logger(WmsPickService.name)
  /** Orders entering PACKING, flushed per tenant in one batch (one wave lookup, no wave race). */
  private readonly pendingPick = new Map<string, { ids: Set<string>; actorUserId?: string }>()
  private readonly pickChain = new Map<string, Promise<void>>()

  onModuleInit() {
    // Handoff (source 'shipping') and pick-start (source 'wms') create tasks themselves.
    this.changeHooks?.register('wms.pickTasks', async (change) => {
      if (change.toStatus !== OrderStatus.PACKING) return
      if (change.source === 'shipping' || change.source === 'wms') return
      this.queuePickTask(change.tenantId, change.orderId, change.actorUserId ?? undefined)
    })
  }

  private queuePickTask(tenantId: string, orderId: string, actorUserId?: string) {
    const pending = this.pendingPick.get(tenantId)
    if (pending) {
      pending.ids.add(orderId)
      return
    }
    const entry = { ids: new Set([orderId]), actorUserId }
    this.pendingPick.set(tenantId, entry)
    const timer = setTimeout(() => {
      this.pendingPick.delete(tenantId)
      const next = (this.pickChain.get(tenantId) ?? Promise.resolve())
        .then(() =>
          this.createPickTasksForOrders(tenantId, [...entry.ids], { actorUserId: entry.actorUserId }),
        )
        .then(() => undefined)
        .catch((err) =>
          this.logger.warn(`pick tasks ${[...entry.ids].join(',')}: ${err instanceof Error ? err.message : String(err)}`),
        )
      this.pickChain.set(tenantId, next)
      void next.finally(() => {
        if (this.pickChain.get(tenantId) === next) this.pickChain.delete(tenantId)
      })
    }, PICK_TASK_BATCH_MS)
    timer.unref?.()
  }

  /** Creates the missing pick tasks of PACKING orders (one batch per tenant). */
  async backfillPickTasks(tenantId?: string | null) {
    const missing = await findPackingWithoutPickTask(this.prisma, tenantId)
    const byTenant = new Map<string, string[]>()
    for (const o of missing) byTenant.set(o.tenantId, [...(byTenant.get(o.tenantId) ?? []), o.id])
    const out: Array<{ tenantId: string; orders: number; created: number; error?: string }> = []
    for (const [tid, ids] of byTenant) {
      try {
        const res = await this.createPickTasksForOrders(tid, ids)
        out.push({ tenantId: tid, orders: ids.length, created: res.tasks.length })
      } catch (err) {
        out.push({ tenantId: tid, orders: ids.length, created: 0, error: err instanceof Error ? err.message : String(err) })
      }
    }
    return out
  }

  private async assertWms(tenantId: string) {
    // Picking works with « Emplacements » on or off: off = one place per warehouse (STOCK-GENERAL).
    const s = await this.inventorySettings.getSettings(tenantId)
    if (s.wmsIssueRule === 'FEFO' && !s.wmsFefo) {
      throw new BadRequestException(apiMessage('wms.fefoUnavailable'))
    }
    return s
  }

  async ensureStagingLocation(tenantId: string, warehouseId: string) {
    const existing = await this.prisma.warehouseLocation.findUnique({
      where: { warehouseId_code: { warehouseId, code: 'STAGING-OUT' } },
    })
    if (existing) return existing
    await this.locations.ensureZonesForWarehouse(tenantId, warehouseId)
    const zone = await this.prisma.warehouseZone.findUnique({
      where: { warehouseId_type: { warehouseId, type: 'STAGING' } },
    })
    if (!zone) throw new BadRequestException(apiMessage('wms.pickingZoneMissing'))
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
    const settings = await perfStep('wms.assert', () => this.assertWms(tenantId))
    const [wh, orders, openTasks] = await perfStep('wms.load', () => Promise.all([
      this.prisma.warehouse.findFirst({
        where: { id: args.warehouseId, tenantId, kind: 'INTERNAL', archivedAt: null },
      }),
      this.prisma.order.findMany({
        where: {
          tenantId,
          id: { in: args.orderIds },
          status: { in: [OrderStatus.CONFIRMED, OrderStatus.PACKING, OrderStatus.READY_TO_SHIP] },
        },
      }),
      this.prisma.pickTask.findMany({
        where: {
          tenantId,
          orderId: { in: args.orderIds },
          status: { in: [PickTaskStatus.OPEN, PickTaskStatus.IN_PROGRESS] },
        },
        orderBy: { createdAt: 'asc' },
      }),
    ]))
    if (!wh) throw new NotFoundException(apiMessage('inventory.warehouseNotFound'))
    if (!orders.length) throw new BadRequestException(apiMessage('wms.noEligibleOrder'))

    // Parcel-only mode: orders never create pick tasks (labels + ready parcels only).
    if (settings.reservationMode === 'PARCEL_ONLY') {
      if (this.prepack) await this.prepack.reserveForOrders(tenantId, wh.id, orders)
      return openTasks
    }

    // Classic: warehouse work starts → CONFIRMED (released) becomes PACKING.
    const toPack = orders.filter((o) => o.status === OrderStatus.CONFIRMED)
    for (const o of toPack) {
      await this.transitions.transition(o.id, OrderStatus.PACKING, {
        tenantId,
        actorUserId: args.assignedUserId ?? null,
        reason: storedReason('wmsPickStart').reason,
        source: 'wms',
        stockSettings: settings,
      })
    }

    // Zones / STOCK-GENERAL are not read by allocation: ensure them alongside task creation.
    const ensured = this.locations.ensureDefaultLocation(tenantId, wh.id)
    ensured.catch(() => undefined)
    const openByOrder = new Map<string, (typeof openTasks)[number]>()
    for (const t of openTasks) if (t.orderId && !openByOrder.has(t.orderId)) openByOrder.set(t.orderId, t)
    // Orders matching a template take a ready parcel first: no pick task for them.
    const byParcel = this.prepack
      ? await perfStep('wms.prepack', () =>
          this.prepack!.reserveForOrders(tenantId, wh.id, orders.filter((o) => !openByOrder.has(o.id))),
        )
      : new Set<string>()

    // Allocation is read-only (no stock change), so orders are independent.
    const perOrder = await mapLimit(orders, REQUEST_DB_CONCURRENCY, async (order) => {
      const existing = openByOrder.get(order.id)
      if (existing) return existing
      if (byParcel.has(order.id)) return null

      const lines = (Array.isArray(order.lines) ? order.lines : []) as Array<{
        variantId?: string | null
        quantity?: number
        title?: string
        isBundle?: boolean
        bundleComponents?: Array<{ variantId?: string; componentVariantId?: string; qty: number }>
      }>
      const demand = new Map<string, number>()
      const lineVariantIds = [
        ...new Set(lines.map((l) => l.variantId).filter((id): id is string => Boolean(id))),
      ]
      const bundleRows =
        lineVariantIds.length > 0
          ? await this.prisma.variant.findMany({
              where: { tenantId, id: { in: lineVariantIds }, isBundle: true },
              select: {
                id: true,
                bundleComponents: { select: { componentVariantId: true, qty: true } },
              },
            })
          : []
      const bundleMap = new Map(bundleRows.map((b) => [b.id, b.bundleComponents]))
      for (const l of lines) {
        if (!l.variantId || !l.quantity) continue
        const comps =
          l.bundleComponents?.length
            ? l.bundleComponents.map((c) => ({
                componentVariantId: c.componentVariantId || c.variantId || '',
                qty: c.qty,
              })).filter((c) => c.componentVariantId)
            : bundleMap.get(l.variantId)
        if (comps?.length) {
          for (const c of comps) {
            const need = c.qty * l.quantity
            demand.set(c.componentVariantId, (demand.get(c.componentVariantId) ?? 0) + need)
          }
        } else {
          demand.set(l.variantId, (demand.get(l.variantId) ?? 0) + l.quantity)
        }
      }
      if (!demand.size) return null

      const pickLines: Array<{
        variantId: string
        locationId: string
        qtyExpected: number
        sortOrder: number
        oldestReceivedAt: Date
      }> = []
      const variants = [...demand]
      const allocations = await perfStep('wms.allocate', () => Promise.all(
        variants.map(([variantId, qty]) =>
          this.stockLayers.allocateFifoLocations(this.prisma, {
            tenantId,
            warehouseId: wh.id,
            variantId,
            qty,
            issueRule: settings.wmsIssueRule,
          }),
        ),
      ))
      let sortBase = 0
      for (const [index, [variantId]] of variants.entries()) {
        for (const a of allocations[index]!) {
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
      if (this.structure && pickLines.length > 1) {
        const order = await perfStep('wms.pickPath', () =>
          this.structure!.sortByPickPath(
            tenantId,
            pickLines.map((l) => l.locationId),
          ),
        )
        const rank = new Map(order.map((id, i) => [id, i]))
        pickLines.sort(
          (a, b) =>
            (rank.get(a.locationId) ?? 0) - (rank.get(b.locationId) ?? 0) ||
            a.oldestReceivedAt.getTime() - b.oldestReceivedAt.getTime(),
        )
        pickLines.forEach((l, i) => {
          l.sortOrder = (i + 1) * 10
        })
      }

      return perfStep('wms.createTask', () => this.prisma.pickTask.create({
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
      }))
    })
    await ensured
    return perOrder.filter((t): t is NonNullable<typeof t> => t != null)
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
      throw new BadRequestException(apiMessage('wms.enableWaves'))
    }
    const dayStart = new Date()
    dayStart.setUTCHours(0, 0, 0, 0)
    const seq =
      (await this.prisma.pickWave.count({
        where: { tenantId, warehouseId: args.warehouseId, createdAt: { gte: dayStart } },
      })) + 1
    const y = dayStart.getUTCFullYear()
    const m = String(dayStart.getUTCMonth() + 1).padStart(2, '0')
    const d = String(dayStart.getUTCDate()).padStart(2, '0')
    const code = `V-${y}${m}${d}-${String(seq).padStart(3, '0')}`
    const wave = await this.prisma.pickWave.create({
      data: {
        tenantId,
        warehouseId: args.warehouseId,
        status: PickWaveStatus.OPEN,
        kind: 'MULTI',
        code,
        carrierAccountId: args.carrierAccountId ?? null,
        assignedUserId: args.assignedUserId ?? null,
        orderCount: args.orderIds.length,
      },
    })
    const tasks = await this.createTasksForOrders(tenantId, {
      warehouseId: args.warehouseId,
      orderIds: args.orderIds,
      waveId: wave.id,
      assignedUserId: args.assignedUserId,
    })
    await this.prisma.pickWave.update({
      where: { id: wave.id },
      data: { orderCount: tasks.length },
    })
    return { wave, tasks }
  }

  /**
   * Hook « Envoyer en préparation » : no-op si wmsEnabled=false (les commandes vont directement en colisage).
   * Avec vagues : rattache à une vague OPEN existante ou en crée une.
   */
  async createPickTasksForOrders(
    tenantId: string,
    orderIds: string[],
    opts?: { actorUserId?: string },
  ) {
    const settings = await this.inventorySettings.getSettings(tenantId)
    if (!settings.wmsEnabled || orderIds.length === 0) {
      return { skipped: true as const, tasks: [] as Awaited<ReturnType<WmsPickService['createTasksForOrders']>> }
    }

    const orders = await perfStep('wms.orders', () =>
      this.prisma.order.findMany({
        where: { tenantId, id: { in: orderIds } },
        select: { id: true, warehouseId: true },
      }),
    )
    const byWh = new Map<string, string[]>()
    const fallbackWh = settings.defaultWarehouse?.id
    for (const o of orders) {
      const whId = o.warehouseId ?? fallbackWh
      if (!whId) continue
      const list = byWh.get(whId) ?? []
      list.push(o.id)
      byWh.set(whId, list)
    }

    const allTasks: Awaited<ReturnType<WmsPickService['createTasksForOrders']>> = []
    for (const [warehouseId, ids] of byWh) {
      if (settings.wmsWavePicking) {
        const openWave = await perfStep('wms.wave', () =>
          this.prisma.pickWave.findFirst({
            where: { tenantId, warehouseId, status: PickWaveStatus.OPEN },
            orderBy: { createdAt: 'desc' },
          }),
        )
        if (openWave) {
          const tasks = await this.createTasksForOrders(tenantId, {
            warehouseId,
            orderIds: ids,
            waveId: openWave.id,
            assignedUserId: opts?.actorUserId,
          })
          allTasks.push(...tasks)
        } else {
          const { tasks } = await this.createWave(tenantId, {
            warehouseId,
            orderIds: ids,
            assignedUserId: opts?.actorUserId,
          })
          allTasks.push(...tasks)
        }
      } else {
        const tasks = await this.createTasksForOrders(tenantId, {
          warehouseId,
          orderIds: ids,
          assignedUserId: opts?.actorUserId,
        })
        allTasks.push(...tasks)
      }
    }
    return { skipped: false as const, tasks: allTasks }
  }

  /** Quantités consolidées par emplacement (vague). */
  async getWaveConsolidated(tenantId: string, waveId: string) {
    await this.assertWms(tenantId)
    const wave = await this.prisma.pickWave.findFirst({
      where: { id: waveId, tenantId },
      include: {
        tasks: {
          include: { lines: { orderBy: { sortOrder: 'asc' } } },
        },
      },
    })
    if (!wave) throw new NotFoundException(apiMessage('wms.waveNotFound'))

    type Agg = {
      locationId: string
      variantId: string
      qtyExpected: number
      qtyPicked: number
      oldestReceivedAt: Date | null
      orderIds: string[]
    }
    const map = new Map<string, Agg>()
    for (const task of wave.tasks) {
      for (const line of task.lines) {
        const key = `${line.locationId}|${line.variantId}`
        const prev = map.get(key)
        if (prev) {
          prev.qtyExpected += line.qtyExpected
          prev.qtyPicked += line.qtyPicked
          if (task.orderId && !prev.orderIds.includes(task.orderId)) {
            prev.orderIds.push(task.orderId)
          }
          if (
            line.oldestReceivedAt &&
            (!prev.oldestReceivedAt || line.oldestReceivedAt < prev.oldestReceivedAt)
          ) {
            prev.oldestReceivedAt = line.oldestReceivedAt
          }
        } else {
          map.set(key, {
            locationId: line.locationId,
            variantId: line.variantId,
            qtyExpected: line.qtyExpected,
            qtyPicked: line.qtyPicked,
            oldestReceivedAt: line.oldestReceivedAt,
            orderIds: task.orderId ? [task.orderId] : [],
          })
        }
      }
    }

    const locationIds = [...new Set([...map.values()].map((a) => a.locationId))]
    const variantIds = [...new Set([...map.values()].map((a) => a.variantId))]
    const [locations, variants] = await Promise.all([
      this.prisma.warehouseLocation.findMany({
        where: { id: { in: locationIds } },
        select: {
          id: true,
          code: true,
          barcode: true,
          sortOrder: true,
          slot: { select: { aisle: true, rackNo: true, levelNo: true, binNo: true } },
        },
      }),
      this.prisma.variant.findMany({
        where: { id: { in: variantIds } },
        select: { id: true, title: true, sku: true, barcode: true, product: { select: { title: true } } },
      }),
    ])
    const lMap = new Map(locations.map((l) => [l.id, l]))
    const vMap = new Map(
      variants.map(({ product, ...v }) => [
        v.id,
        { ...v, displayTitle: displayProductTitle(product?.title, v.title) },
      ]),
    )

    const lines = [...map.values()]
      .map((a) => ({
        ...a,
        location: lMap.get(a.locationId) ?? null,
        variant: vMap.get(a.variantId) ?? null,
        fifoHint: a.oldestReceivedAt
          ? `Prendre en priorité le stock reçu le ${formatFrDate(a.oldestReceivedAt)}`
          : null,
      }))
      .sort((a, b) =>
        comparePickPath(
          { code: a.location?.code ?? '', sortOrder: a.location?.sortOrder, slot: a.location?.slot },
          { code: b.location?.code ?? '', sortOrder: b.location?.sortOrder, slot: b.location?.slot },
        ),
      )

    return { wave: { id: wave.id, status: wave.status, warehouseId: wave.warehouseId }, lines }
  }

  /**
   * Tri vers commande (vague) : scan produit → commandes / bacs cibles.
   */
  async sortToOrderHint(tenantId: string, waveId: string, barcode: string) {
    await this.assertWms(tenantId)
    const code = barcode.trim()
    if (!code) throw new BadRequestException(apiMessage('wms.codeRequired'))

    const found = await this.prisma.variant.findFirst({
      where: {
        product: { tenantId },
        OR: [{ barcode: code }, { sku: code }],
      },
      select: { id: true, title: true, sku: true, barcode: true, product: { select: { title: true } } },
    })
    if (!found) throw new NotFoundException(apiMessage('wms.productNotFoundForCode'))
    const { product, ...rest } = found
    const variant = { ...rest, displayTitle: displayProductTitle(product?.title, rest.title) }

    const tasks = await this.prisma.pickTask.findMany({
      where: {
        tenantId,
        waveId,
        status: { in: [PickTaskStatus.OPEN, PickTaskStatus.IN_PROGRESS, PickTaskStatus.DONE, PickTaskStatus.SHORT] },
      },
      include: {
        lines: { where: { variantId: variant.id } },
      },
    })

    const orderIds = [...new Set(tasks.map((t) => t.orderId).filter(Boolean))] as string[]
    const orders = orderIds.length
      ? await this.prisma.order.findMany({
          where: { id: { in: orderIds }, tenantId },
          select: { id: true, externalNumber: true, customerName: true },
        })
      : []
    const oMap = new Map(orders.map((o) => [o.id, o]))

    const targets = tasks
      .filter((t) => t.lines.some((l) => l.qtyPicked < l.qtyExpected || l.qtyPicked > 0))
      .map((t) => {
        const need = t.lines.reduce((s, l) => s + Math.max(0, l.qtyExpected - l.qtyPicked), 0)
        const picked = t.lines.reduce((s, l) => s + l.qtyPicked, 0)
        const order = t.orderId ? oMap.get(t.orderId) : null
        return {
          taskId: t.id,
          orderId: t.orderId,
          binLabel: order?.externalNumber ?? (t.orderId ? t.orderId.slice(-6) : t.id.slice(-6)),
          customerName: order?.customerName ?? null,
          qtyStillNeeded: need,
          qtyPicked: picked,
        }
      })
      .filter((t) => t.qtyStillNeeded > 0 || t.qtyPicked > 0)

    return { variant, targets }
  }

  async listOpenTasks(
    tenantId: string,
    opts?: { warehouseId?: string | { in: string[] }; assignedUserId?: string },
  ) {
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

  /** Members who may pick in this warehouse (+ display names of every picker-role member). */
  async pickersFor(tenantId: string, warehouseId: string) {
    const members = await this.prisma.membership.findMany({
      where: { tenantId, disabledAt: null, role: { in: [...PICKER_ROLES] } },
      select: { userId: true, role: true, user: { select: { fullName: true, email: true } } },
    })
    const memberIds = members.map((m) => m.userId)
    const [staff, teams] = memberIds.length
      ? await Promise.all([
          this.prisma.warehouseStaff.findMany({
            where: { tenantId, userId: { in: memberIds }, warehouse: { archivedAt: null } },
            select: { userId: true, warehouseId: true },
          }),
          this.prisma.workTeamMember.findMany({
            where: { userId: { in: memberIds }, team: { tenantId } },
            select: { userId: true, team: { select: { permissions: true } } },
          }),
        ])
      : [[], []]
    const names = new Map(
      members.map((m) => [m.userId, m.user?.fullName?.trim() || m.user?.email || m.userId.slice(0, 8)]),
    )
    const pickers = eligiblePickers(
      members.map((m) => ({
        userId: m.userId,
        role: m.role,
        name: names.get(m.userId) ?? '',
        warehouseIds: staff.filter((r) => r.userId === m.userId).map((r) => r.warehouseId),
        teamPermissions: teams.filter((r) => r.userId === m.userId).map((r) => r.team.permissions),
      })),
      warehouseId,
    )
    return { pickers, names }
  }

  /**
   * « Préparation & vagues » board for one warehouse: every open task with its order,
   * picker and progress, orders en préparation without a task, and the eligible pickers.
   */
  async board(tenantId: string, warehouseId: string) {
    const [tasks, packing, { pickers, names }] = await Promise.all([
      this.prisma.pickTask.findMany({
        where: {
          tenantId,
          warehouseId,
          status: { in: [PickTaskStatus.OPEN, PickTaskStatus.IN_PROGRESS] },
        },
        orderBy: { createdAt: 'asc' },
        take: 300,
        select: {
          id: true,
          status: true,
          waveId: true,
          orderId: true,
          assignedUserId: true,
          createdAt: true,
          lines: { select: { qtyExpected: true, qtyPicked: true, shortReason: true } },
        },
      }),
      this.prisma.order.findMany({
        where: { tenantId, warehouseId, status: OrderStatus.PACKING, cancelled: false },
        orderBy: { updatedAt: 'asc' },
        take: 300,
        select: { id: true, externalNumber: true, customerName: true, updatedAt: true },
      }),
      this.pickersFor(tenantId, warehouseId),
    ])
    const packingIds = new Set(packing.map((o) => o.id))
    const missingRefs = [
      ...new Set(tasks.map((t) => t.orderId).filter((id): id is string => !!id && !packingIds.has(id))),
    ]
    const [withTask, otherOrders] = await Promise.all([
      packing.length
        ? this.prisma.pickTask.findMany({
            where: { tenantId, orderId: { in: [...packingIds] }, status: { not: PickTaskStatus.CANCELLED } },
            select: { orderId: true },
            distinct: ['orderId'],
          })
        : Promise.resolve([]),
      missingRefs.length
        ? this.prisma.order.findMany({
            where: { tenantId, id: { in: missingRefs } },
            select: { id: true, externalNumber: true, customerName: true, updatedAt: true },
          })
        : Promise.resolve([]),
    ])
    const hasTask = new Set(withTask.map((t) => t.orderId))
    const orderById = new Map([...packing, ...otherOrders].map((o) => [o.id, o]))
    const orderRef = (id: string | null) => {
      const o = id ? orderById.get(id) : undefined
      return o ? { id: o.id, externalNumber: o.externalNumber, customerName: o.customerName } : null
    }
    return {
      tasks: tasks.map((t) => ({
        id: t.id,
        status: t.status,
        waveId: t.waveId,
        createdAt: t.createdAt.toISOString(),
        order: orderRef(t.orderId),
        assignee: t.assignedUserId
          ? { id: t.assignedUserId, name: names.get(t.assignedUserId) ?? t.assignedUserId.slice(0, 8) }
          : null,
        ...pickLineProgress(t.lines),
      })),
      ordersWithoutTask: packing
        .filter((o) => !hasTask.has(o.id))
        .map((o) => ({
          id: o.id,
          externalNumber: o.externalNumber,
          customerName: o.customerName,
          updatedAt: o.updatedAt.toISOString(),
        })),
      pickers,
    }
  }

  /** Assign (or unassign with null) an open pick task; the picker must be eligible for its warehouse. */
  async assignTask(
    tenantId: string,
    taskId: string,
    userId: string | null,
    opts?: { claim?: boolean },
  ) {
    const task = await this.prisma.pickTask.findFirst({
      where: { id: taskId, tenantId },
      select: { id: true, status: true, warehouseId: true, assignedUserId: true },
    })
    if (!task) throw new NotFoundException(apiMessage('wms.pickTaskNotFound'))
    if (task.status !== PickTaskStatus.OPEN && task.status !== PickTaskStatus.IN_PROGRESS) {
      throw new BadRequestException(apiMessage('wms.pickTaskClosed'))
    }
    if (
      opts?.claim &&
      task.status === PickTaskStatus.IN_PROGRESS &&
      task.assignedUserId &&
      task.assignedUserId !== userId
    ) {
      throw new ConflictException(apiMessage('wms.pickTaskTaken'))
    }
    if (userId) {
      const { pickers } = await this.pickersFor(tenantId, task.warehouseId)
      if (!pickers.some((p) => p.id === userId)) {
        throw new BadRequestException(apiMessage('wms.pickerNotEligible'))
      }
    }
    const res = await this.prisma.pickTask.updateMany({
      where: {
        id: task.id,
        tenantId,
        status: { in: [PickTaskStatus.OPEN, PickTaskStatus.IN_PROGRESS] },
        assignedUserId: task.assignedUserId,
      },
      data: { assignedUserId: userId },
    })
    if (res.count === 0) throw new ConflictException(apiMessage('wms.pickTaskTaken'))
    return { id: task.id, assignedUserId: userId }
  }

  async getTaskForPick(tenantId: string, taskId: string) {
    const task = await this.prisma.pickTask.findFirst({
      where: { id: taskId, tenantId },
      include: {
        lines: { orderBy: { sortOrder: 'asc' } },
      },
    })
    if (!task) throw new NotFoundException(apiMessage('wms.pickTaskNotFound'))

    const [variants, locations, order] = await Promise.all([
      this.prisma.variant.findMany({
        where: { id: { in: [...new Set(task.lines.map((l) => l.variantId))] } },
        select: { id: true, title: true, sku: true, barcode: true, product: { select: { title: true } } },
      }),
      this.prisma.warehouseLocation.findMany({
        where: { id: { in: [...new Set(task.lines.map((l) => l.locationId))] } },
        select: { id: true, code: true, barcode: true },
      }),
      task.orderId
        ? this.prisma.order.findFirst({
            where: { id: task.orderId, tenantId },
            select: { id: true, externalNumber: true, customerName: true },
          })
        : Promise.resolve(null),
    ])
    const vMap = new Map(
      variants.map(({ product, ...v }) => [
        v.id,
        { ...v, displayTitle: displayProductTitle(product?.title, v.title) },
      ]),
    )
    const lMap = new Map(locations.map((l) => [l.id, l]))

    return {
      ...task,
      order,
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
    if (qty <= 0) throw new BadRequestException(apiMessage('wms.invalidQuantity'))
    await this.assertWms(tenantId)

    // Reads stay outside the transaction: each statement inside it holds the stock locks for a
    // DB round trip. Keep the transaction at ≤ 10 statements.
    const task = await this.prisma.pickTask.findFirst({
      where: { id: args.taskId, tenantId },
      include: { lines: true },
    })
    if (!task) throw new NotFoundException(apiMessage('wms.taskNotFound'))
    if (task.status === 'DONE' || task.status === 'CANCELLED') {
      throw new BadRequestException(apiMessage('wms.taskAlreadyClosed'))
    }
    const line = task.lines.find((l) => l.id === args.lineId)
    if (!line) throw new NotFoundException(apiMessage('wms.lineNotFound'))
    const remaining = line.qtyExpected - line.qtyPicked
    if (qty > remaining) throw new BadRequestException(apiMessage('wms.remainingToPick', { remaining }))
    const staging = await this.ensureStagingLocation(tenantId, task.warehouseId)

    const result = await this.prisma.$transaction(async (tx) => {
      // Re-checked under the row lock: a concurrent confirm or a closed task claims nothing.
      const [updated] = await tx.$queryRaw<PickTaskLine[]>`
        UPDATE "PickTaskLine" AS l
        SET "qtyPicked" = l."qtyPicked" + ${qty}::int
        FROM "PickTask" AS t
        WHERE l.id = ${line.id}
          AND t.id = l."taskId"
          AND t.status NOT IN ('DONE', 'CANCELLED')
          AND l."qtyPicked" + ${qty}::int <= l."qtyExpected"
        RETURNING l.*
      `
      if (!updated) {
        const fresh = await tx.pickTaskLine.findUnique({ where: { id: line.id }, include: { task: true } })
        if (!fresh || fresh.task.status === 'DONE' || fresh.task.status === 'CANCELLED') {
          throw new BadRequestException(apiMessage('wms.taskAlreadyClosed'))
        }
        throw new BadRequestException(
          apiMessage('wms.remainingToPick', { remaining: fresh.qtyExpected - fresh.qtyPicked }),
        )
      }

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
          ...storedReason('fifoPick'),
          actorUserId: args.actorUserId ?? null,
        },
      })

      const [status] = await tx.$queryRaw<Array<{ status: PickTaskStatus }>>`
        UPDATE "PickTask" AS t
        SET status = (CASE WHEN o.open THEN 'IN_PROGRESS' ELSE 'DONE' END)::"PickTaskStatus",
            "completedAt" = CASE WHEN o.open THEN t."completedAt" ELSE CURRENT_TIMESTAMP END,
            "updatedAt" = CURRENT_TIMESTAMP
        FROM (
          SELECT EXISTS (
            SELECT 1 FROM "PickTaskLine" WHERE "taskId" = ${task.id} AND "qtyPicked" < "qtyExpected"
          ) AS open
        ) AS o
        WHERE t.id = ${task.id}
        RETURNING t.status
      `
      if (status?.status === PickTaskStatus.DONE && task.waveId) {
        await tx.$executeRaw`
          UPDATE "PickWave"
          SET status = ${PickWaveStatus.DONE}::"PickWaveStatus", "completedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP
          WHERE id = ${task.waveId}
            AND NOT EXISTS (
              SELECT 1 FROM "PickTask"
              WHERE "waveId" = ${task.waveId} AND status IN ('OPEN', 'IN_PROGRESS')
            )
        `
      }

      return updated
    })

    if (this.activity) {
      await this.activity.append(this.prisma, {
        tenantId,
        actorUserId: args.actorUserId,
        action: 'wms.pick.confirm',
        entityType: 'PickTask',
        entityId: args.taskId,
        description: `Pick ×${qty}`,
        source: AuditSource.WEB,
        metadata: { module: 'wms', lineId: args.lineId },
      })
    }
    return result
  }

  /**
   * Short-pick :
   * - MARK_ONLY (défaut) : marque la ligne
   * - AWAIT_STOCK : remet le pické en stock, RELEASE, commande → AWAITING_STOCK
   * - PARTIAL_SHIP : seulement si allowSplitShipment ; laisse PACKING pour coliser le pické
   */
  async shortLine(
    tenantId: string,
    args: {
      taskId: string
      lineId: string
      reason?: string
      resolution?: 'MARK_ONLY' | 'AWAIT_STOCK' | 'PARTIAL_SHIP'
      actorUserId?: string
    },
  ) {
    const resolution = args.resolution ?? 'MARK_ONLY'
    const settings = await this.assertWms(tenantId)
    const task = await this.prisma.pickTask.findFirst({
      where: { id: args.taskId, tenantId },
      include: { lines: true },
    })
    if (!task) throw new NotFoundException(apiMessage('wms.taskNotFound'))
    const line = task.lines.find((l) => l.id === args.lineId)
    if (!line) throw new NotFoundException(apiMessage('wms.lineNotFound'))

    if (resolution === 'PARTIAL_SHIP' && !settings.allowSplitShipment) {
      throw new BadRequestException(
        apiMessage('wms.splitShipmentDisabled'),
      )
    }

    const reason = args.reason ?? 'Rupture emplacement'
    await this.prisma.pickTaskLine.update({
      where: { id: line.id },
      data: { shortReason: reason },
    })
    await this.prisma.pickTask.update({
      where: { id: task.id },
      data: { status: PickTaskStatus.SHORT },
    })

    if (resolution === 'MARK_ONLY' || !task.orderId) {
      return { ok: true as const, resolution }
    }

    if (resolution === 'AWAIT_STOCK') {
      const staging = await this.ensureStagingLocation(tenantId, task.warehouseId)
      const fresh = await this.prisma.pickTask.findFirst({
        where: { id: task.id },
        include: { lines: true },
      })
      if (fresh) {
        await this.prisma.$transaction(async (tx) => {
          for (const l of fresh.lines) {
            if (l.qtyPicked <= 0) continue
            await this.stock.applyLocationMove(tx, {
              variantId: l.variantId,
              warehouseId: task.warehouseId,
              fromLocationId: staging.id,
              toLocationId: l.locationId,
              qty: l.qtyPicked,
            })
            await this.stockLayers.splitMove(tx, {
              tenantId,
              variantId: l.variantId,
              fromLocationId: staging.id,
              toLocationId: l.locationId,
              toWarehouseId: task.warehouseId,
              qty: l.qtyPicked,
            })
            await tx.inventoryMovement.create({
              data: {
                tenantId,
                variantId: l.variantId,
                warehouseId: task.warehouseId,
                locationFromId: staging.id,
                locationToId: l.locationId,
                type: InventoryMovementType.MOVE,
                qty: l.qtyPicked,
                orderId: task.orderId,
                ...storedReason('shortPickReturn'),
                actorUserId: args.actorUserId ?? null,
              },
            })
            await tx.pickTaskLine.update({
              where: { id: l.id },
              data: {
                qtyPicked: 0,
                shortReason: l.shortReason ?? reason,
              },
            })
          }
          await tx.pickTask.update({
            where: { id: task.id },
            data: { status: PickTaskStatus.CANCELLED, completedAt: new Date() },
          })
        })
      }

      if (task.orderId) {
        await this.transitions.transition(task.orderId, OrderStatus.AWAITING_STOCK, {
          tenantId,
          actorUserId: args.actorUserId,
          reason: storedReason('shortPick', { reason }).reason,
          source: 'table',
        })
      }
      return { ok: true as const, resolution }
    }

    // PARTIAL_SHIP : laisse le stock pické en STAGING, commande en PACKING
    return { ok: true as const, resolution }
  }

  /** Allocation emplacements + hint FIFO pour une commande (impression liste). */
  async allocationForOrder(tenantId: string, orderId: string) {
    const byOrder = await this.allocationForOrders(tenantId, [orderId])
    return byOrder?.get(orderId) ?? null
  }

  /** Latest pick task allocation per order (orders without a task are absent). */
  async allocationForOrders(tenantId: string, orderIds: string[]) {
    const tasks = orderIds.length
      ? await this.prisma.pickTask.findMany({
          where: {
            tenantId,
            orderId: { in: [...new Set(orderIds)] },
            status: { in: [PickTaskStatus.OPEN, PickTaskStatus.IN_PROGRESS, PickTaskStatus.DONE, PickTaskStatus.SHORT] },
          },
          include: { lines: { orderBy: { sortOrder: 'asc' } } },
          orderBy: { createdAt: 'desc' },
        })
      : []
    const latest = new Map<string, (typeof tasks)[number]>()
    for (const t of tasks) if (t.orderId && !latest.has(t.orderId)) latest.set(t.orderId, t)
    const lines = [...latest.values()].flatMap((t) => t.lines)

    const [variants, locations] = lines.length
      ? await Promise.all([
          this.prisma.variant.findMany({
            where: { id: { in: [...new Set(lines.map((l) => l.variantId))] } },
            select: { id: true, title: true, sku: true, product: { select: { title: true } } },
          }),
          this.prisma.warehouseLocation.findMany({
            where: { id: { in: [...new Set(lines.map((l) => l.locationId))] } },
            select: { id: true, code: true },
          }),
        ])
      : [[], []]
    const vMap = new Map(variants.map((v) => [v.id, v]))
    const lMap = new Map(locations.map((l) => [l.id, l]))

    const out = new Map<
      string,
      Array<{
        variantId: string
        title: string
        sku: string | null
        qty: number
        locationCode: string | null
        fifoHint: string | null
      }>
    >()
    for (const [orderId, task] of latest) {
      out.set(
        orderId,
        task.lines.map((l) => ({
          variantId: l.variantId,
          title: displayProductTitle(vMap.get(l.variantId)?.product?.title, vMap.get(l.variantId)?.title),
          sku: vMap.get(l.variantId)?.sku ?? null,
          qty: l.qtyExpected,
          locationCode: lMap.get(l.locationId)?.code ?? null,
          fifoHint: l.oldestReceivedAt
            ? `FIFO ${formatFrDate(l.oldestReceivedAt)}`
            : null,
        })),
      )
    }
    return out
  }
}

function formatFrDate(d: Date): string {
  const day = String(d.getDate()).padStart(2, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const year = String(d.getFullYear()).slice(-2)
  return `${day}/${month}/${year}`
}
