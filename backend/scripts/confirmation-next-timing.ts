/**
 * Times the confirmation « next order » path on the `vea` test workspace (steps are logged by StepTimer).
 * Takes locks on vea orders only (they expire / are released at the end). Never run against another tenant.
 *
 *   DEBUG_PERF=1 DISABLE_BACKGROUND_JOBS=true DEV_API_CONNECTION_LIMIT=3 DEV_API_SESSION_CONNECTION_LIMIT=1 \
 *     npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/confirmation-next-timing.ts
 */
import 'dotenv/config'
import { NestFactory } from '@nestjs/core'
import { OrderStatus, PrismaClient } from '@prisma/client'

import { AppModule } from '../src/app.module'
import { ConfirmationService } from '../src/confirmation/confirmation.service'

async function main() {
  const prisma = new PrismaClient()
  const tenant = await prisma.tenant.findFirst({ where: { slug: 'vea' }, select: { id: true } })
  if (!tenant) throw new Error('vea missing')
  const pending = await prisma.order.count({ where: { tenantId: tenant.id, status: OrderStatus.PENDING } })
  const sessions = await prisma.confirmationSession.findMany({
    where: { tenantId: tenant.id, endedAt: null },
    select: { agentUserId: true },
    take: 3,
  })
  const agent =
    sessions[0]?.agentUserId ??
    (await prisma.membership.findFirst({ where: { tenantId: tenant.id, disabledAt: null }, select: { userId: true } }))?.userId
  if (!agent) throw new Error('no vea member')
  console.log(`vea pending=${pending} activeSessions=${sessions.length}`)

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] })
  const conf = app.get(ConfirmationService)
  const startedHere = sessions.length === 0
  if (startedHere) await conf.startSession(tenant.id, agent)
  for (let i = 0; i < 3; i += 1) {
    const t0 = Date.now()
    const next = await conf.next(tenant.id, agent, { skipPresenceCheck: true })
    const t1 = Date.now()
    const pre = await conf.prefetchCard(tenant.id, agent)
    const t2 = Date.now()
    console.log(
      `run ${i}: next=${t1 - t0}ms (order=${next.order?.id ? 'yes' : 'none'}) prefetch=${t2 - t1}ms (card=${pre.order ? 'yes' : 'none'})`,
    )
  }
  if (startedHere) {
    await prisma.confirmationLock.deleteMany({ where: { agentUserId: agent, tenantId: tenant.id } })
    await conf.endSession(tenant.id, agent).catch(() => undefined)
  }
  await new Promise((r) => setTimeout(r, 3000)) // let background lock writes finish
  await app.close()
  await prisma.$disconnect()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
