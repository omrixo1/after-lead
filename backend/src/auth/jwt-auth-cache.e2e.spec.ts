import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from './turnstile.service'
import { JwtAuthCacheService } from './jwt-auth-cache.service'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'JwtCache!2026Aa'
const ownerEmail = `jwt.owner.${stamp}@example.com`
const agentEmail = `jwt.agent.${stamp}@example.com`

describe('JWT auth cache invalidation', () => {
  let app: INestApplication
  let base = ''
  let ownerToken = ''
  let agentToken = ''
  let tenantId = ''
  let agentMembershipId = ''
  let agentUserId = ''
  let cache: JwtAuthCacheService

  async function call(
    method: string,
    path: string,
    body?: unknown,
    token?: string,
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : {} }
  }

  async function login(email: string) {
    const res = await call('POST', '/auth/login', {
      email,
      password,
      cfTurnstileToken: 'test',
    })
    expect(res.status).toBeLessThan(400)
    return String(res.body.access_token)
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    )
    await app.init()
    await app.listen(0)
    const address = app.getHttpServer().address()
    if (!address || typeof address === 'string') throw new Error('Port de test introuvable')
    base = `http://127.0.0.1:${address.port}`
    cache = app.get(JwtAuthCacheService)

    const hash = await bcrypt.hash(password, 12)
    const owner = await prisma.user.create({
      data: { email: ownerEmail, passwordHash: hash, status: UserStatus.ACTIVE },
    })
    const tenant = await prisma.tenant.create({
      data: { name: `JWT ${stamp}`, slug: `jwt-${stamp}` },
    })
    tenantId = tenant.id
    await prisma.membership.create({
      data: { userId: owner.id, tenantId, role: MembershipRole.OWNER },
    })
    await prisma.user.update({ where: { id: owner.id }, data: { tenantId } })

    const agent = await prisma.user.create({
      data: {
        email: agentEmail,
        passwordHash: hash,
        status: UserStatus.ACTIVE,
        tenantId,
      },
    })
    agentUserId = agent.id
    const m = await prisma.membership.create({
      data: { userId: agent.id, tenantId, role: MembershipRole.TENANT_ADMIN },
    })
    agentMembershipId = m.id

    ownerToken = await login(ownerEmail)
    agentToken = await login(agentEmail)
  })

  afterAll(async () => {
    await prisma.authSession.deleteMany({
      where: { user: { email: { in: [ownerEmail, agentEmail] } } },
    })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { email: { in: [ownerEmail, agentEmail] } } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  it('warm cache then disable → 401 on next request (not after TTL)', async () => {
    const warm = await call('GET', '/auth/me', undefined, agentToken)
    expect(warm.status).toBe(200)
    expect(cache.size()).toBeGreaterThan(0)

    const disabled = await call(
      'POST',
      `/team/${agentMembershipId}/disable`,
      undefined,
      ownerToken,
    )
    expect(disabled.status).toBeLessThan(300)

    const next = await call('GET', '/auth/me', undefined, agentToken)
    expect(next.status).toBe(401)
  })

  it('role TENANT_ADMIN→AGENT: old token 401; new token connect 403', async () => {
    // Re-enable agent as TENANT_ADMIN for this case
    await prisma.membership.update({
      where: { id: agentMembershipId },
      data: { disabledAt: null, role: MembershipRole.TENANT_ADMIN },
    })
    await prisma.user.update({
      where: { id: agentUserId },
      data: { tokenVersion: { increment: 1 } },
    })
    cache.invalidateUser(agentUserId)

    agentToken = await login(agentEmail)
    const warm = await call('GET', '/auth/me', undefined, agentToken)
    expect(warm.status).toBe(200)
    expect(cache.size()).toBeGreaterThan(0)

    const roleRes = await call(
      'PATCH',
      `/team/${agentMembershipId}/role`,
      { role: 'AGENT' },
      ownerToken,
    )
    expect(roleRes.status).toBeLessThan(300)

    // Ancien JWT (tokenVersion périmé) → 401 immédiat (cache invalidé)
    const stale = await call(
      'POST',
      '/apps/shopify/connect',
      { name: 'x', externalAccountId: 'x.myshopify.com' },
      agentToken,
    )
    expect(stale.status).toBe(401)

    // Nouveau login AGENT → 403 sur connect (MANAGE_APPS)
    const freshToken = await login(agentEmail)
    const forbidden = await call(
      'POST',
      '/apps/shopify/connect',
      { name: 'x', externalAccountId: 'x.myshopify.com' },
      freshToken,
    )
    expect(forbidden.status).toBe(403)
  })
})

