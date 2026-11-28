/**
 * One-shot: clean-reset 6+ Vea Shopify test orders, then confirm 6 in a row
 * via ConfirmationService (no browser tab). Measures click→next ms.
 *
 * Usage (from backend/):
 *   npx ts-node -r tsconfig-paths/register scripts/vea-confirm-6-bench.ts
 */
import { NestFactory } from '@nestjs/core'
import { InventoryMovementType, OrderStatus, PrismaClient } from '@prisma/client'

import { AppModule } from '../src/app.module'
import { ConfirmationService } from '../src/confirmation/confirmation.service'
import { StockService } from '../src/inventory/stock.service'

const NUMS = ['#1042', '#1043', '#1044', '#1045', '#1046', '#1047', '#1048', '#1052', '#1053', '#1040']

async function main() {
  const prisma = new PrismaClient()
  const tenant = await prisma.tenant.findFirst({ where: { slug: 'vea' }, select: { id: true } })
  if (!tenant) throw new Error('vea missing')
  const member = await prisma.membership.findFirst({
    where: { tenantId: tenant.id, disabledAt: null },
    select: { userId: true },
  })
  if (!member) throw new Error('vea member missing')
  const agentUserId = member.userId

  const orders = await prisma.order.findMany({
    where: { tenantId: tenant.id, externalNumber: { in: NUMS } },
    select: {
      id: true,
      externalNumber: true,
      status: true,
      warehouseId: true,
      customerPhone: true,
      lines: true,
    },
  })

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] })
  const stock = app.get(StockService)
  const confirmation = app.get(ConfirmationService)
  const now = new Date()

  // ── Clean reset (release open reserves, undo attempts, clear locks) ──
  for (const o of orders) {
    const lines = (Array.isArray(o.lines) ? o.lines : []) as Array<{
      variantId?: string
      quantity?: number
      title?: string
      mappingStatus?: string
      lineType?: string
    }>
    if (await stock.hasActiveReservation(o.id)) {
      await stock.releaseOrder({
        tenantId: tenant.id,
        orderId: o.id,
        lines: lines as never,
        actorUserId: agentUserId,
      }).catch(async () => {
        // Fallback: write RELEASE for each open cycle
        const variants = [...new Set(lines.map((l) => l.variantId).filter(Boolean))] as string[]
        for (const variantId of variants) {
          const reserved = await prisma.inventoryMovement.count({
            where: { orderId: o.id, variantId, type: InventoryMovementType.RESERVE },
          })
          const released = await prisma.inventoryMovement.count({
            where: { orderId: o.id, variantId, type: InventoryMovementType.RELEASE },
          })
          for (let i = released; i < reserved; i++) {
            const wh =
              o.warehouseId ??
              (
                await prisma.inventoryMovement.findFirst({
                  where: { orderId: o.id, variantId, type: InventoryMovementType.RESERVE },
                  select: { warehouseId: true },
                })
              )?.warehouseId
            if (!wh) continue
            await prisma.inventoryMovement.create({
              data: {
                tenantId: tenant.id,
                variantId,
                warehouseId: wh,
                type: InventoryMovementType.RELEASE,
                qty: 1,
                orderId: o.id,
                reserveCycle: i,
                reason: 'reset_confirmation_test_orders',
                fromBucket: 'ENGAGE',
                toBucket: 'DISPONIBLE',
              },
            })
            await prisma.inventoryLevel.updateMany({
              where: { variantId, warehouseId: wh },
              data: { reserved: { decrement: 1 } },
            })
          }
        }
      })
    }

    await prisma.confirmationAttempt.updateMany({
      where: { orderId: o.id, undoneAt: null },
      data: { undoneAt: now },
    })
    await prisma.confirmationLock.deleteMany({ where: { orderId: o.id } })
    await prisma.orderStatusHistory.updateMany({
      where: { orderId: o.id, exitedAt: null },
      data: { exitedAt: now },
    })
    await prisma.order.update({
      where: { id: o.id },
      data: {
        status: OrderStatus.PENDING,
        confirmedAt: null,
        callbackAt: null,
        unreachableAt: null,
        needsReviewAt: null,
        attemptCount: 0,
        recallCount: 0,
      },
    })
    await prisma.orderStatusHistory.create({
      data: {
        orderId: o.id,
        fromStatus: o.status,
        toStatus: OrderStatus.PENDING,
        reason: 'reset_confirmation_test_orders',
        enteredAt: now,
      },
    })
  }

  const phones = [
    ...new Set(orders.map((o) => o.customerPhone.replace(/[^0-9+]/g, ''))),
  ]
  await prisma.confirmationPhoneLock.deleteMany({
    where: { tenantId: tenant.id, phoneNormalized: { in: phones } },
  })
  await prisma.confirmationLock.deleteMany({ where: { agentUserId } })

  // Prefer unique-phone orders first for the 6 confirms
  const byPhone = new Map<string, typeof orders>()
  for (const o of orders) {
    const ph = o.customerPhone.replace(/[^0-9+]/g, '')
    if (!byPhone.has(ph)) byPhone.set(ph, [])
    byPhone.get(ph)!.push(o)
  }
  const uniqueFirst = [...byPhone.values()].map((g) => g[0]!).slice(0, 6)
  console.log(
    'reset pool',
    orders.map((o) => o.externalNumber).join(', '),
    '| confirm targets',
    uniqueFirst.map((o) => o.externalNumber).join(', '),
  )

  await confirmation.startSession(tenant.id, agentUserId)

  const timings: number[] = []
  const confirmed: string[] = []
  for (let i = 0; i < 6; i++) {
    const t0 = Date.now()
    const next = await confirmation.next(tenant.id, agentUserId, { skipPresenceCheck: true })
    if (next.empty || !next.order) {
      throw new Error(`no order at step ${i + 1}: ${JSON.stringify(next)}`)
    }
    const card = next.order
    const res = await confirmation.applyOutcome({
      tenantId: tenant.id,
      agentUserId,
      outcome: 'confirmed',
      confirmStatus: 'CONFIRMED',
      skipNext: true,
      clientMutationId: `bench_${Date.now()}_${i}`,
    })
    const ms = Date.now() - t0
    timings.push(ms)
    confirmed.push(card.externalNumber ?? card.id)
    const nextId = res.order?.id ?? res.nextOrderId
    console.log(
      `${i + 1}. ${card.externalNumber} → ok next=${res.order?.externalNumber ?? nextId ?? 'none'} in ${ms} ms`,
    )
    if (!res.undo?.attemptId) {
      throw new Error(`no attempt logged for ${card.externalNumber}`)
    }
  }

  const sorted = [...timings].sort((a, b) => a - b)
  const p50 = sorted[Math.floor(sorted.length * 0.5)]!
  const p95 = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)]!
  console.log(
    JSON.stringify({
      confirmed,
      timings,
      p50,
      p95,
      max: Math.max(...timings),
      allUnder500: timings.every((t) => t < 500),
    }),
  )

  await confirmation.endSession(tenant.id, agentUserId).catch(() => undefined)
  await app.close()
  await prisma.$disconnect()
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
