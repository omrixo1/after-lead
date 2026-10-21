import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { createSuperAdminAccount } from '../platform-admin/create-super-admin'
import { CredentialsCryptoService } from './core/credentials-crypto'
import { ConnectionRequestsService, normalizeShopifyShopDomain } from './core/connection-requests.service'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'ConnReq!2026Aa'
const ownerEmail = `creq.owner.${stamp}@example.com`
const agentEmail = `creq.agent.${stamp}@example.com`
const adminEmail = `creq.admin.${stamp}@example.com`

describe('ConnectionRequest merchant lifecycle', () => {
  let app: INestApplication
  let base = ''
  let ownerToken = ''
  let agentToken = ''
  let adminToken = ''
  let tenantId = ''
  let otherTenantId = ''
  let ownerId = ''
  let requests: ConnectionRequestsService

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
    requests = app.get(ConnectionRequestsService)

    const hash = await bcrypt.hash(password, 12)
    const owner = await prisma.user.create({
      data: {
        email: ownerEmail,
        passwordHash: hash,
        status: UserStatus.ACTIVE,
        platformRole: null,
      },
    })
    ownerId = owner.id
    const tenant = await prisma.tenant.create({
      data: { name: `CReq ${stamp}`, slug: `creq-${stamp}` },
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
    await prisma.membership.create({
      data: { userId: agent.id, tenantId, role: MembershipRole.AGENT },
    })

    const otherTenant = await prisma.tenant.create({
      data: { name: `CReq Other ${stamp}`, slug: `creq-other-${stamp}` },
    })
    otherTenantId = otherTenant.id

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

    const adminLogin = await call('POST', '/auth/platform/login', {
      email: adminEmail,
      password,
      cfTurnstileToken: 'test',
    })
    expect(adminLogin.status).toBe(201)
    adminToken = adminLogin.body.access_token as string
  })

  afterAll(async () => {
    await prisma.connectionRequest.deleteMany({
      where: { tenantId: { in: [tenantId, otherTenantId] } },
    })
    await prisma.appConnection.deleteMany({
      where: { tenantId: { in: [tenantId, otherTenantId] } },
    })
    await prisma.inAppNotification.deleteMany({
      where: { type: { startsWith: 'connection_request' } },
    })
    const users = await prisma.user.findMany({
      where: { email: { contains: stamp } },
      select: { id: true },
    })
    const userIds = users.map((u) => u.id)
    await prisma.membership.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.authSession.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    await prisma.tenant.deleteMany({ where: { id: { in: [tenantId, otherTenantId] } } })
    await app?.close()
    await prisma.$disconnect()
  })

  it('normalise le domaine *.myshopify.com', () => {
    expect(normalizeShopifyShopDomain('https://Demo-Shop.myshopify.com/')).toBe('demo-shop.myshopify.com')
    expect(() => normalizeShopifyShopDomain('demo.com')).toThrow()
  })

  it('OWNER peut créer une demande ; AGENT reçoit 403', async () => {
    const ok = await call(
      'POST',
      '/apps/shopify/request',
      { externalAccountId: `shop-${stamp}.myshopify.com`, contactPhone: '+21622100000' },
      ownerToken,
    )
    expect([200, 201]).toContain(ok.status)
    expect(ok.body.status).toBe('REQUESTED')

    const forbidden = await call(
      'POST',
      '/apps/shopify/request',
      { externalAccountId: `agent-${stamp}.myshopify.com` },
      agentToken,
    )
    expect(forbidden.status).toBe(403)
  })

  it('rejette un domaine déjà CONNECTED chez un autre tenant (message générique)', async () => {
    const shop = `taken-${stamp}.myshopify.com`
    await prisma.appConnection.create({
      data: {
        tenantId: otherTenantId,
        provider: 'shopify',
        name: shop,
        externalAccountId: shop,
        credentialsEnc: 'x',
        status: 'CONNECTED',
      },
    })
    const res = await call('POST', '/apps/shopify/request', { externalAccountId: shop }, ownerToken)
    expect(res.status).toBe(409)
    expect(String(res.body.message)).not.toContain(otherTenantId)
    expect(String(res.body.message)).toMatch(/support/i)
  })

  it('admin prêt → marchand voit install ; callback COMPLETED ; AGENT ne peut pas disconnect', async () => {
    await prisma.connectionRequest.updateMany({
      where: { tenantId, status: { in: ['REQUESTED', 'IN_PROGRESS', 'READY_TO_INSTALL'] } },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    })
    const shop = `ready-${stamp}.myshopify.com`
    const created = await requests.createRequest({
      tenantId,
      userId: ownerId,
      provider: 'shopify',
      externalAccountId: shop,
    })

    const crypto = app.get(CredentialsCryptoService)
    const enc = crypto.encryptJson({
      clientId: 'cid',
      clientSecret: 'csec',
      shop,
      mode: 'oauth',
      oauthState: 'nonce',
    })
    const conn = await prisma.appConnection.create({
      data: {
        tenantId,
        provider: 'shopify',
        name: shop,
        externalAccountId: shop,
        credentialsEnc: enc,
        status: 'PENDING',
        settings: { frontendPath: '/app/settings/canaux', mode: 'oauth' },
      },
    })
    await prisma.connectionRequest.update({
      where: { id: created.id },
      data: {
        status: 'READY_TO_INSTALL',
        connectionId: conn.id,
        installUrl: 'https://shopify.example/install',
        readyAt: new Date(),
      },
    })

    const view = await call('GET', '/apps/shopify/request', undefined, ownerToken)
    expect(view.status).toBe(200)
    expect(view.body.state).toBe('READY_TO_INSTALL')
    expect(String(view.body.installUrl)).toContain('http')

    const agentView = await call('GET', '/apps/shopify/request', undefined, agentToken)
    expect(agentView.status).toBe(200)

    const agentDisconnect = await call('DELETE', `/apps/connections/${conn.id}`, undefined, agentToken)
    expect(agentDisconnect.status).toBe(403)

    await requests.completeForConnection(conn.id)
    const done = await prisma.connectionRequest.findUnique({ where: { id: created.id } })
    expect(done?.status).toBe('COMPLETED')

    const list = await call('GET', '/platform/apps/requests', undefined, adminToken)
    expect(list.status).toBe(200)
    expect(Array.isArray(list.body)).toBe(true)
  })
})
