import { createHash, randomBytes } from 'crypto'

import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { PlatformPermission, PlatformRole, PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'

import { createSuperAdminAccount } from './create-super-admin'

jest.setTimeout(60_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const superEmail = `e2e.platform.super.${stamp}@example.com`
const adminEmail = `e2e.platform.admin.${stamp}@example.com`
const merchantEmail = `e2e.platform.merchant.${stamp}@example.com`
const password = 'Plateforme!2026'

describe('platform admin', () => {
  let app: INestApplication
  let base = ''
  let superToken = ''
  let adminToken = ''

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
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    )
    await app.init()
    await app.listen(0)
    const address = app.getHttpServer().address()
    if (!address || typeof address === 'string') throw new Error('Port de test introuvable')
    base = `http://127.0.0.1:${address.port}`
  })

  afterAll(async () => {
    const users = await prisma.user.findMany({
      where: { email: { contains: `e2e.platform.` } , AND: { email: { contains: stamp } } },
      select: { id: true, tenantId: true },
    })
    const userIds = users.map((user) => user.id)
    const tenantIds = users.map((user) => user.tenantId).filter((id): id is string => Boolean(id))
    await prisma.invitation.deleteMany({
      where: { OR: [{ email: { contains: stamp } }, { invitedById: { in: userIds } }] },
    })
    await prisma.platformAdminPermission.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.membership.deleteMany({ where: { userId: { in: userIds } } })
    await prisma.authSession.deleteMany({ where: { userId: { in: userIds } } })
    const { forceDeleteAuditLogs } = await import('../activity/audit-log-test-cleanup')
    await forceDeleteAuditLogs(prisma, {
      OR: [
        { actorUserId: { in: userIds } },
        { targetId: { in: userIds } },
        ...(tenantIds.length ? [{ tenantId: { in: tenantIds } }] : []),
      ],
    })
    await prisma.user.deleteMany({ where: { id: { in: userIds } } })
    if (tenantIds.length) await prisma.tenant.deleteMany({ where: { id: { in: tenantIds } } })
    await app?.close()
    await prisma.$disconnect()
  })

  it('crée un super admin hors API, puis un admin qui ne peut pas inviter', async () => {
    const boot = await createSuperAdminAccount(prisma, { email: superEmail, password, userAgent: 'e2e' })
    const bootLog = await prisma.auditLog.findFirst({
      where: { actorUserId: boot.userId, action: 'PLATFORM_SUPER_ADMIN_BOOTSTRAPPED' },
    })
    expect(bootLog).toBeTruthy()

    const login = await call('POST', '/auth/platform/login', {
      email: superEmail,
      password,
      cfTurnstileToken: 'test',
    })
    expect(login.status).toBe(201)
    superToken = login.body.access_token as string
    const loginUser = login.body.user as { platformRole?: string; tenantId?: string }
    expect(loginUser.platformRole).toBe('SUPER_ADMIN')
    expect(loginUser.tenantId).toBeUndefined()

    const invited = await call(
      'POST',
      '/platform/admins/invitations',
      { email: adminEmail, name: 'Admin E2E', permissions: [PlatformPermission.USERS_READ] },
      superToken,
    )
    expect(invited.status).toBe(201)
    expect(invited.body.inviteLink).toContain('/invite/accept?token=')
    const inviteLog = await prisma.auditLog.findFirst({
      where: { action: 'PLATFORM_ADMIN_INVITED', targetId: String(invited.body.id) },
    })
    expect(inviteLog).toBeTruthy()

    const token = new URL(invited.body.inviteLink as string).searchParams.get('token')
    expect(token).toBeTruthy()
    const accepted = await call('POST', '/platform/invitations/accept', {
      token,
      name: 'Admin E2E',
      password,
    })
    expect(accepted.status).toBe(201)
    expect(accepted.body.platformRole).toBe('PLATFORM_ADMIN')
    const acceptLog = await prisma.auditLog.findFirst({
      where: { action: 'PLATFORM_INVITE_ACCEPTED', targetId: String(invited.body.id) },
    })
    expect(acceptLog).toBeTruthy()

    const reused = await call('POST', '/platform/invitations/accept', {
      token,
      name: 'Admin E2E',
      password,
    })
    expect(reused.status).toBe(400)

    const adminLogin = await call('POST', '/auth/platform/login', {
      email: adminEmail,
      password,
      cfTurnstileToken: 'test',
    })
    expect(adminLogin.status).toBe(201)
    adminToken = adminLogin.body.access_token as string

    const forbidden = await call(
      'POST',
      '/platform/admins/invitations',
      { email: `other.${stamp}@example.com`, name: 'Non', permissions: [] },
      adminToken,
    )
    expect(forbidden.status).toBe(403)
  })

  it('rejette le JWT dès qu’un admin est désactivé', async () => {
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: adminEmail } })
    const disabled = await call('POST', `/platform/admins/${admin.id}/disable`, {}, superToken)
    expect(disabled.status).toBe(201)
    const disableLog = await prisma.auditLog.findFirst({
      where: { action: 'PLATFORM_ADMIN_DISABLED', targetId: admin.id },
    })
    expect(disableLog).toBeTruthy()

    const rejected = await call('GET', '/platform/admins', undefined, adminToken)
    expect(rejected.status).toBe(401)
  })

  it('rejette une invitation expirée ou révoquée', async () => {
    const superAdmin = await prisma.user.findUniqueOrThrow({ where: { email: superEmail } })
    const expiredToken = randomBytes(32).toString('base64url')
    await prisma.invitation.create({
      data: {
        email: `expired.${stamp}@example.com`,
        tokenHash: createHash('sha256').update(expiredToken).digest('hex'),
        platformRole: PlatformRole.PLATFORM_ADMIN,
        permissions: [],
        invitedById: superAdmin.id,
        expiresAt: new Date(Date.now() - 60_000),
      },
    })
    const expired = await call('POST', '/platform/invitations/accept', {
      token: expiredToken,
      name: 'Expiré',
      password,
    })
    expect(expired.status).toBe(400)

    const revokedEmail = `revoked.${stamp}@example.com`
    const created = await call(
      'POST',
      '/platform/admins/invitations',
      { email: revokedEmail, name: 'Révoqué', permissions: [] },
      superToken,
    )
    expect(created.status).toBe(201)
    const revokedCall = await call(
      'DELETE',
      `/platform/admins/invitations/${created.body.id as string}`,
      undefined,
      superToken,
    )
    expect(revokedCall.status).toBe(200)
    const revokedToken = new URL(created.body.inviteLink as string).searchParams.get('token')
    const revoked = await call('POST', '/platform/invitations/accept', {
      token: revokedToken,
      name: 'Révoqué',
      password,
    })
    expect(revoked.status).toBe(400)
    const revokeLog = await prisma.auditLog.findFirst({
      where: { action: 'PLATFORM_INVITE_REVOKED', targetId: String(created.body.id) },
    })
    expect(revokeLog).toBeTruthy()
  })

  it('empêche l’inscription publique de poser un rôle plateforme', async () => {
    const rejected = await call('POST', '/auth/register', {
      email: merchantEmail,
      password: 'merchant-pass-1',
      tenantName: `E2E ${stamp}`,
      cfTurnstileToken: 'test',
      platformRole: 'SUPER_ADMIN',
    })
    expect(rejected.status).toBe(400)

    const created = await call('POST', '/auth/register', {
      email: merchantEmail,
      password: 'merchant-pass-1',
      tenantName: `E2E ${stamp}`,
      cfTurnstileToken: 'test',
    })
    expect(created.status).toBe(201)
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: merchantEmail },
      include: { memberships: true },
    })
    expect(user.platformRole).toBeNull()
    expect(user.isSuperAdmin).toBe(false)
    expect(user.memberships).toEqual([expect.objectContaining({ role: 'OWNER', tenantId: user.tenantId })])
  })
})
