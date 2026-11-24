/**
 * Warm prefetch path: time only applyOutcome(skipNext) after CURRENT (+prefetch) is held.
 */
import { NestFactory } from '@nestjs/core'
import { OrderStatus, PrismaClient } from '@prisma/client'

import { AppModule } from '../src/app.module'
import { ConfirmationService } from '../src/confirmation/confirmation.service'

async function run() {
  const prisma = new PrismaClient()
  const tenant = await prisma.tenant.findFirst({ where: { slug: 'vea' }, select: { id: true } })
  if (!tenant) throw new Error('vea missing')
  const member = await prisma.membership.findFirst({
    where: { tenantId: tenant.id, disabledAt: null },
    select: { userId: true },
  })
  if (!member) throw new Error('member missing')
  const agentUserId = member.userId

  const pending = await prisma.order.findMany({
    where: {
      tenantId: tenant.id,
      status: OrderStatus.PENDING,
      externalNumber: { in: ['#1047', '#1048', '#1052', '#1053'] },
    },
    select: { id: true, externalNumber: true },
    orderBy: { externalNumber: 'asc' },
  })
  console.log('pending', pending.map((o) => o.externalNumber))
  if (pending.length < 2) throw new Error('need >=2 pending')

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  })
  const conf = app.get(ConfirmationService)
  await prisma.confirmationLock.deleteMany({ where: { agentUserId } })
  await conf.startSession(tenant.id, agentUserId)

  const timings: number[] = []
  for (let i = 0; i < Math.min(4, pending.length); i++) {
    const n1 = await conf.next(tenant.id, agentUserId, { skipPresenceCheck: true })
    if (n1.empty || !n1.order) {
      console.log('empty at', i)
      break
    }
    if (!n1.prefetch) {
      await conf.next(tenant.id, agentUserId, { skipPresenceCheck: true }).catch(() => null)
    }
    const t0 = Date.now()
    const res = await conf.applyOutcome({
      tenantId: tenant.id,
      agentUserId,
      outcome: 'confirmed',
      confirmStatus: 'CONFIRMED',
      skipNext: true,
      clientMutationId: `warm_${Date.now()}_${i}`,
    })
    const ms = Date.now() - t0
    timings.push(ms)
    console.log(
      'warm',
      n1.order.externalNumber,
      '→',
      res.order?.externalNumber ?? res.nextOrderId ?? 'none',
      `${ms}ms`,
      'prefetchHit=',
      Boolean(res.order),
    )
  }
  const sorted = [...timings].sort((a, b) => a - b)
  console.log(
    JSON.stringify({
      timings,
      p50: sorted[Math.floor(sorted.length / 2)] ?? null,
      max: timings.length ? Math.max(...timings) : null,
      under500: timings.length > 0 && timings.every((t) => t < 500),
    }),
  )
  await conf.endSession(tenant.id, agentUserId).catch(() => undefined)
  await app.close()
  await prisma.$disconnect()
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
