import { createHash, randomBytes } from 'crypto'

import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, PlatformRole, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from './turnstile.service'
import { createSuperAdminAccount } from '../platform-admin/create-super-admin'

jest.setTimeout(90_000)

// The e-mail invitation flow is retired in the product (off by default); this spec still guards its
// authorization rules for the day it is switched back on.
process.env.TEAM_INVITATIONS_ENABLED = 'true'

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'AuthzSep!2026Aa'
const ownerEmail = `e2e.owner.${stamp}@example.com`
const agentEmail = `e2e.agent.${stamp}@example.com`
const adminEmail = `e2e.platform.${stamp}@example.com`
const otherOwnerEmail = `e2e.other.${stamp}@example.com`

describe('authz separation (platform vs merchant)', () => {
  let app: INestApplication
  let base = ''
  let ownerToken = ''
  let agentToken = ''
  let platformToken = ''
  let tenantId = ''
  let otherTenantId = ''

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

    const hash = await bcrypt.hash(password, 12)

    const owner = await prisma.user.create({
      data: {
        email: ownerEmail,
        passwordHash: hash,
        status: UserStatus.ACTIVE,
        platformRole: null,
        isSuperAdmin: false,
      },
    })
    const tenant = await prisma.tenant.create({
      data: { name: `E2E Tenant ${stamp}`, slug: `e2e-tenant-${stamp}` },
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
        platformRole: null,
        isSuperAdmin: false,
        tenantId,
      },
    })
    await prisma.membership.create({
      data: { userId: agent.id, tenantId, role: MembershipRole.AGENT },
    })

    const otherOwner = await prisma.user.create({
      data: {
        email: otherOwnerEmail,
        passwordHash: hash,
        status: UserStatus.ACTIVE,
        platformRole: null,
        isSuperAdmin: false,
      },
    })
    const otherTenant = await prisma.tenant.create({
      data: { name: `E2E Other ${stamp}`, slug: `e2e-other-${stamp}` },
    })
    otherTenantId = otherTenant.id
    await prisma.membership.create({
      data: {
        userId: otherOwner.id,
        tenantId: otherTenantId,
        role: MembershipRole.OWNER,
      },
    })

    await createSuperAdminAccount(prisma, { email: adminEmail, password })

    const ownerLogin = await call('POST', '/auth/login', {
      email: ownerEmail,
      password,
      cfTurnstileToken: 'test',
    })
    expect(ownerLogin.status).toBe(201)
    ownerToken = ownerLogin.body.access_token as string

    const agentLogin = await call('POST', '/auth/login', {
      email: agentEmail,
      password,
      cfTurnstileToken: 'test',
    })
    expect(agentLogin.status).toBe(201)
    agentToken = agentLogin.body.access_token as string

    const platformLogin = await call('POST', '/auth/platform/login', {
      email: adminEmail,
      password,
      cfTurnstileToken: 'test',
    })
    expect(platformLogin.status).toBe(201)
    platformToken = platformLogin.body.access_token as string
  })

  afterAll(async () => {
    const users = await prisma.user.findMany({
      where: { email: { contains: stamp } },
      select: { id: true },
    })
    const userIds = users.map((u) => u.id)
    await prisma.tenantInvitation.deleteMany({
      where: { OR: [{ email: { contains: stamp } }, { tenantId: { in: [tenantId, otherTenantId] } }] },
    })
    await prisma.membership.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.authSession.deleteMany({ where: { userId: { in: userIds } } })
    const { forceDeleteAuditLogs } = await import('../activity/audit-log-test-cleanup')
    await forceDeleteAuditLogs(prisma, { actorUserId: { in: userIds } })
    await forceDeleteAuditLogs(prisma, { tenantId: { in: [tenantId, otherTenantId] } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    await prisma.tenant.deleteMany({ where: { id: { in: [tenantId, otherTenantId] } } })
    await app?.close()
    await prisma.$disconnect()
  })

  it('rejette un compte plateforme sur POST /auth/login', async () => {
    const res = await call('POST', '/auth/login', {
      email: adminEmail,
      password,
      cfTurnstileToken: 'test',
    })
    expect(res.status).toBe(403)
    expect(String(res.body.message ?? '')).toMatch(/admin\.afterlead\.io/i)
  })

  it('rejette un compte marchand sur POST /auth/platform/login', async () => {
    const res = await call('POST', '/auth/platform/login', {
      email: ownerEmail,
      password,
      cfTurnstileToken: 'test',
    })
    expect(res.status).toBe(403)
  })

  it('AGENT reçoit 403 sur apps connect', async () => {
    const res = await call(
      'POST',
      '/apps/woocommerce/connect',
      {
        name: 'Woo',
        externalAccountId: 'https://example.com',
        credentials: { consumerKey: 'ck', consumerSecret: 'cs' },
      },
      agentToken,
    )
    expect(res.status).toBe(403)
  })

  it('OWNER peut lister les apps (catalog)', async () => {
    const res = await call('GET', '/apps/catalog', undefined, ownerToken)
    expect(res.status).toBe(200)
  })

  it('jeton app refusé sur /platform', async () => {
    const res = await call('GET', '/platform/tenants', undefined, ownerToken)
    expect(res.status).toBe(403)
  })

  it('jeton admin refusé sur routes tenant /orders', async () => {
    const res = await call('GET', '/orders', undefined, platformToken)
    expect([401, 403]).toContain(res.status)
  })

  it('isolation cross-tenant : membership autre tenant inaccessible', async () => {
    const otherMembership = await prisma.membership.findFirst({
      where: { tenantId: otherTenantId },
      select: { id: true },
    })
    expect(otherMembership).toBeTruthy()
    const res = await call(
      'POST',
      `/team/${otherMembership!.id}/disable`,
      {},
      ownerToken,
    )
    expect([403, 404]).toContain(res.status)
  })

  it('seul OWNER peut inviter un OWNER', async () => {
    const agentInvite = await call(
      'POST',
      '/team/invitations',
      { email: `agent.invite.${stamp}@example.com`, role: 'OWNER' },
      agentToken,
    )
    expect(agentInvite.status).toBe(403)

    const ownerInvite = await call(
      'POST',
      '/team/invitations',
      { email: `owner.invite.${stamp}@example.com`, role: 'OWNER' },
      ownerToken,
    )
    expect(ownerInvite.status).toBe(201)
  })

  it('invitation expirée / révoquée / réutilisée', async () => {
    const owner = await prisma.user.findUniqueOrThrow({ where: { email: ownerEmail } })
    const expiredToken = randomBytes(32).toString('base64url')
    await prisma.tenantInvitation.create({
      data: {
        tenantId,
        email: `expired.team.${stamp}@example.com`,
        role: MembershipRole.AGENT,
        tokenHash: createHash('sha256').update(expiredToken).digest('hex'),
        invitedById: owner.id,
        expiresAt: new Date(Date.now() - 60_000),
      },
    })
    const expired = await call('POST', '/team/invitations/accept', {
      token: expiredToken,
      password: 'TempPass!2026Aa',
      fullName: 'Expiré',
    })
    expect(expired.status).toBe(400)

    const created = await call(
      'POST',
      '/team/invitations',
      { email: `revoked.team.${stamp}@example.com`, role: 'AGENT' },
      ownerToken,
    )
    expect(created.status).toBe(201)
    const inviteId = created.body.id as string
    const inviteLink = created.body.inviteLink as string
    const raw = new URL(inviteLink).searchParams.get('token')
    expect(raw).toBeTruthy()

    const revoked = await call('DELETE', `/team/invitations/${inviteId}`, undefined, ownerToken)
    expect(revoked.status).toBe(200)
    const acceptRevoked = await call('POST', '/team/invitations/accept', {
      token: raw,
      password: 'TempPass!2026Aa',
      fullName: 'Révoqué',
    })
    expect(acceptRevoked.status).toBe(400)

    const okInvite = await call(
      'POST',
      '/team/invitations',
      { email: `reuse.team.${stamp}@example.com`, role: 'AGENT' },
      ownerToken,
    )
    expect(okInvite.status).toBe(201)
    const okToken = new URL(okInvite.body.inviteLink as string).searchParams.get('token')
    const first = await call('POST', '/team/invitations/accept', {
      token: okToken,
      password: 'TempPass!2026Aa',
      fullName: 'Reuse',
    })
    expect(first.status).toBe(201)
    const second = await call('POST', '/team/invitations/accept', {
      token: okToken,
      password: 'TempPass!2026Aa',
      fullName: 'Reuse',
    })
    expect(second.status).toBe(400)
  })
})
