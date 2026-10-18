/**
 * Live E2E After Lead sur tenant Vea (script one-shot).
 * Usage: npx ts-node -r tsconfig-paths/register scripts/live-stock-e2e-vea.ts
 */
import { NestFactory } from '@nestjs/core'
import { OrderStatus, StockSourceMode } from '@prisma/client'

import { AppModule } from '../src/app.module'
import { InventorySettingsService } from '../src/inventory/inventory-settings.service'
import { StockService } from '../src/inventory/stock.service'
import { WarehouseService } from '../src/inventory/warehouse.service'
import { OrderLineBackfillService } from '../src/orders/order-line-backfill.service'
import { OrderTransitionService } from '../src/orders/order-transition.service'
import { PrismaService } from '../src/prisma/prisma.service'

async function levelSnapshot(
  prisma: PrismaService,
  warehouses: WarehouseService,
  tenantId: string,
  variantId: string,
) {
  const wh = await warehouses.ensureDefaultWarehouse(tenantId)
  const level = await prisma.inventoryLevel.findUnique({
    where: { variantId_warehouseId: { variantId, warehouseId: wh.id } },
  })
  const onHand = level?.onHand ?? 0
  const reserved = level?.reserved ?? 0
  return { onHand, reserved, available: onHand - reserved }
}

async function consistency(prisma: PrismaService, warehouses: WarehouseService, tenantId: string) {
  const wh = await warehouses.ensureDefaultWarehouse(tenantId)
  const levels = await prisma.inventoryLevel.findMany({ where: { warehouseId: wh.id } })
  const open = await prisma.order.findMany({
    where: { tenantId, status: { in: [OrderStatus.CONFIRMED, OrderStatus.READY_TO_SHIP] } },
    select: { lines: true },
  })
  const demand = new Map<string, number>()
  for (const o of open) {
    for (const l of Array.isArray(o.lines) ? o.lines : []) {
      const line = l as { variantId?: string; quantity?: number; mappingStatus?: string; lineType?: string }
      if (!line.variantId || line.mappingStatus === 'CUSTOM' || line.lineType === 'CUSTOM') continue
      if (line.mappingStatus === 'UNMAPPED') continue
      demand.set(line.variantId, (demand.get(line.variantId) ?? 0) + (Number(line.quantity) || 0))
    }
  }
  let reservedMismatch = 0
  let onHandMismatch = 0
  for (const l of levels) {
    const expect = demand.get(l.variantId) ?? 0
    if (l.reserved !== expect) reservedMismatch++
    const mov = await prisma.inventoryMovement.groupBy({
      by: ['type'],
      where: { variantId: l.variantId },
      _sum: { qty: true },
    })
    const by = Object.fromEntries(mov.map((m) => [m.type, m._sum.qty || 0]))
    // ADJUST inclus. RESERVE/RELEASE/DAMAGED exclus (reserved-only / audit-only).
    const calc =
      (by.RECEIVE || 0) + (by.ADJUST || 0) + (by.RETURN_IN || 0) + (by.SHIP || 0)
    if (l.onHand !== calc) onHandMismatch++
  }
  return { levels: levels.length, reservedMismatch, onHandMismatch }
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] })
  const prisma = app.get(PrismaService)
  const transitions = app.get(OrderTransitionService)
  const backfill = app.get(OrderLineBackfillService)
  const settingsSvc = app.get(InventorySettingsService)
  const stock = app.get(StockService)
  const warehouses = app.get(WarehouseService)

  const tenant = await prisma.tenant.findFirst({ where: { slug: 'vea' } })
  if (!tenant) throw new Error('tenant vea introuvable')
  const tenantId = tenant.id

  console.log('=== 1. Backfill dry-run ===')
  const dry = await backfill.backfillOrderLineMappings(tenantId, {
    dryRun: true,
    reconcileReservations: true,
  })
  console.log(JSON.stringify(dry, null, 2))

  console.log('=== 2. Backfill apply ===')
  const applied = await backfill.backfillOrderLineMappings(tenantId, {
    dryRun: false,
    reconcileReservations: true,
  })
  console.log(JSON.stringify({ ordersUpdated: applied.ordersUpdated, linesRemapped: applied.linesRemapped, reservationFixes: applied.reservationFixes }, null, 2))

  console.log('=== 3. Switch AFTER_LEAD (keep current stock) ===')
  const settings = await settingsSvc.getSettings(tenantId)
  if (settings.stockSourceMode !== StockSourceMode.AFTER_LEAD) {
    await settingsSvc.switchSource({
      tenantId,
      toMode: StockSourceMode.AFTER_LEAD,
      actorUserId: settings.lastSourceSwitchByUserId ?? 'live-script',
      afterLeadSeed: 'copy',
      role: 'OWNER' as never,
    })
  }
  console.log('mode', (await settingsSvc.getSettings(tenantId)).stockSourceMode)

  // Variante dédiée pour ne pas entrer en collision avec le FIFO AWAITING_STOCK existant.
  const product = await prisma.product.create({
    data: {
      tenantId,
      title: `Live E2E ${Date.now()}`,
      status: 'ACTIVE',
      variants: {
        create: { tenantId, title: 'Default', sku: `LIVE-E2E-${Date.now()}`, price: 10 },
      },
    },
    include: { variants: true },
  })
  const variantId = product.variants[0]!.id

  // Seed via StockService uniquement (jamais de write onHand direct).
  await stock.receive({
    tenantId,
    lines: [{ variantId, qty: 1 }],
    reason: 'live_test_seed',
    type: 'RECEIVE',
  })

  const snap = (label: string, s: Awaited<ReturnType<typeof levelSnapshot>>) =>
    console.log(label, JSON.stringify(s))

  snap('START stock=1', await levelSnapshot(prisma, warehouses, tenantId, variantId))

  const mkOrder = async (tag: string) => {
    const o = await prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 10,
        shippingFee: 0,
        isCod: true,
        customerName: `Live ${tag}`,
        customerPhone: '+21620000000',
        shippingCity: 'Tunis',
        shippingAddress: 'Test',
        lines: [
          {
            title: 'Live test product',
            quantity: 1,
            unitPrice: 10,
            variantId,
            mappingStatus: 'MAPPED',
            lineType: 'PRODUCT',
          },
        ],
      },
    })
    return o
  }

  const orderA = await mkOrder('A')
  const trA = await transitions.transition(orderA.id, OrderStatus.CONFIRMED, {
    tenantId,
    source: 'queue',
    reason: 'live_test_A',
  })
  snap(`A confirm → ${trA.appliedStatus}`, await levelSnapshot(prisma, warehouses, tenantId, variantId))

  const orderB = await mkOrder('B')
  const trB = await transitions.transition(orderB.id, OrderStatus.CONFIRMED, {
    tenantId,
    source: 'queue',
    reason: 'live_test_B',
  })
  snap(`B confirm → ${trB.appliedStatus}`, await levelSnapshot(prisma, warehouses, tenantId, variantId))

  await stock.receive({
    tenantId,
    lines: [{ variantId, qty: 2 }],
    reason: 'live_test_receive',
    type: 'RECEIVE',
  })
  let bAfter = await prisma.order.findUniqueOrThrow({ where: { id: orderB.id } })
  snap(`Receive +2 ; B status=${bAfter.status}`, await levelSnapshot(prisma, warehouses, tenantId, variantId))

  await transitions.transition(orderA.id, OrderStatus.CANCELLED, {
    tenantId,
    source: 'table',
    reason: 'live_test_cancel_A',
  })
  snap('Cancel A', await levelSnapshot(prisma, warehouses, tenantId, variantId))

  bAfter = await prisma.order.findUniqueOrThrow({ where: { id: orderB.id } })
  if (bAfter.status !== OrderStatus.CONFIRMED && bAfter.status !== OrderStatus.READY_TO_SHIP) {
    throw new Error(`B should be CONFIRMED after receive, got ${bAfter.status}`)
  }
  if (bAfter.status === OrderStatus.CONFIRMED) {
    await transitions.transition(orderB.id, OrderStatus.READY_TO_SHIP, {
      tenantId,
      source: 'table',
      reason: 'live_ready',
    })
  }
  await transitions.transition(orderB.id, OrderStatus.SHIPPED, {
    tenantId,
    source: 'table',
    reason: 'live_ship_B',
  })
  snap('Ship B', await levelSnapshot(prisma, warehouses, tenantId, variantId))

  await transitions.transition(orderB.id, OrderStatus.RETURN_IN_TRANSIT, {
    tenantId,
    source: 'table',
    reason: 'live_return_pending',
  })
  await transitions.transition(orderB.id, OrderStatus.RETURNED, {
    tenantId,
    source: 'table',
    reason: 'live_returned',
    returnDecisions: [{ lineIndex: 0, mode: 'RETURN_IN' }],
  })
  const finalSnap = await levelSnapshot(prisma, warehouses, tenantId, variantId)
  snap('Return B RETURN_IN', finalSnap)

  // Cohérence sur la variante de test (avant cleanup)
  const mov = await prisma.inventoryMovement.groupBy({
    by: ['type'],
    where: { variantId },
    _sum: { qty: true },
  })
  const by = Object.fromEntries(mov.map((m) => [m.type, m._sum.qty || 0]))
  // SHIP déjà signé. DAMAGED = audit only → exclu. ADJUST inclus.
  const onHandFromMov =
    (by.RECEIVE || 0) + (by.ADJUST || 0) + (by.RETURN_IN || 0) + (by.SHIP || 0)
  const lifecycleOk =
    finalSnap.reserved === 0 && finalSnap.onHand === 3 && finalSnap.available === 3
  const ledgerOk = finalSnap.onHand === onHandFromMov
  console.log('=== TEST VARIANT CHECK ===', {
    finalSnap,
    onHandFromMov,
    movements: by,
    lifecycleOk,
    ledgerOk,
  })

  const cons = await consistency(prisma, warehouses, tenantId)
  console.log('=== TENANT CONSISTENCY ===', cons)

  await prisma.order.deleteMany({ where: { id: { in: [orderA.id, orderB.id] } } })
  await prisma.inventoryMovement.deleteMany({ where: { variantId } })
  await prisma.inventoryLevel.deleteMany({ where: { variantId } })
  await prisma.variant.delete({ where: { id: variantId } })
  await prisma.product.delete({ where: { id: product.id } })

  await app.close()
  if (!lifecycleOk || !ledgerOk || cons.reservedMismatch || cons.onHandMismatch) {
    process.exit(1)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
