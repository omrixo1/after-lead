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
    // Owner invites created via POST /platform/tenants (RESTRICT on invitedById).
    await prisma.tenantInvitation.deleteMany({
      where: {
        OR: [
          { email: { contains: stamp } },
          { invitedById: { in: userIds } },
          ...(tenantIds.length ? [{ tenantId: { in: tenantIds } }] : []),
        ],
      },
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

  it('POST /auth/register → 403 SIGNUP_DISABLED (sauf PUBLIC_SIGNUP_ENABLED)', async () => {
    const rejected = await call('POST', '/auth/register', {
      email: merchantEmail,
      password: 'merchant-pass-1',
      tenantName: `E2E ${stamp}`,
      cfTurnstileToken: 'test',
    })
    expect(rejected.status).toBe(403)
    expect(JSON.stringify(rejected.body)).toContain('SIGNUP_DISABLED')
    const user = await prisma.user.findUnique({ where: { email: merchantEmail } })
    expect(user).toBeNull()
  })

  it('créer un marchand sans adresse d’entrepôt → 400', async () => {
    const rejected = await call(
      'POST',
      '/platform/tenants',
      {
        name: `E2E No WH ${stamp}`,
        ownerEmail: `e2e.platform.nowh.${stamp}@example.com`,
        ownerFullName: 'Owner No WH',
      },
      superToken,
    )
    expect(rejected.status).toBe(400)
  })

  it('admin crée un marchand → invitation → accept → login OK ; jeton app refusé sur create', async () => {
    expect(superToken).toBeTruthy()

    const ownerEmail = `e2e.platform.owner.${stamp}@example.com`
    const created = await call(
      'POST',
      '/platform/tenants',
      {
        name: `E2E Merchant ${stamp}`,
        ownerEmail,
        ownerFullName: 'Owner E2E',
        ownerPhone: '+21698111222',
        warehouseGovernorate: 'Tunis',
        warehouseCity: 'Bab Bhar',
        warehouseAddress: '12 rue de Marseille',
      },
      superToken,
    )
    expect([200, 201]).toContain(created.status)
    const invitation = created.body.invitation as {
      inviteLink: string
      id: string
      email: string
    }
    expect(invitation.inviteLink).toContain('/invite/team?token=')
    const inviteToken = new URL(invitation.inviteLink).searchParams.get('token')
    expect(inviteToken).toBeTruthy()

    const tenantId = (created.body.tenant as { id: string }).id
    const boutique = await prisma.boutique.findFirst({
      where: { tenantId, isDefault: true },
    })
    expect(boutique?.name).toBe(`E2E Merchant ${stamp}`)

    const preview = await call(
      'GET',
      `/team/invitations/preview?token=${encodeURIComponent(inviteToken!)}`,
    )
    expect(preview.status).toBe(200)
    expect(preview.body).toEqual(expect.objectContaining({ status: 'pending', email: ownerEmail }))

    const accepted = await call('POST', '/team/invitations/accept', {
      token: inviteToken,
      fullName: 'Owner E2E',
      password: 'merchant-pass-1',
    })
    expect([200, 201]).toContain(accepted.status)

    const reused = await call('POST', '/team/invitations/accept', {
      token: inviteToken,
      fullName: 'Owner E2E',
      password: 'merchant-pass-1',
    })
    expect(reused.status).toBe(400)

    const loginMerchant = await call('POST', '/auth/login', {
      email: ownerEmail,
      password: 'merchant-pass-1',
      cfTurnstileToken: 'test',
    })
    expect([200, 201]).toContain(loginMerchant.status)
    const merchantToken = String(loginMerchant.body.access_token)

    const forbidden = await call(
      'POST',
      '/platform/tenants',
      {
        name: `Hack ${stamp}`,
        ownerEmail: `hack.${stamp}@example.com`,
        ownerFullName: 'Hack',
      },
      merchantToken,
    )
    expect([401, 403]).toContain(forbidden.status)
  })

  it('crée un marchand avec mot de passe → login → force change → ancien rejeté ; password hors audit', async () => {
    expect(superToken).toBeTruthy()

    const ownerEmail = `e2e.platform.pwowner.${stamp}@example.com`
    const initialPassword = 'TempOwner9!pass'
    const created = await call(
      'POST',
      '/platform/tenants',
      {
        name: `E2E PW Merchant ${stamp}`,
        ownerEmail,
        ownerFullName: 'Owner PW',
        ownerPassword: initialPassword,
        warehouseGovernorate: 'Tunis',
        warehouseCity: 'Bab Bhar',
        warehouseAddress: '12 rue de Marseille',
      },
      superToken,
    )
    expect([200, 201]).toContain(created.status)
    expect(created.body.invitation).toBeNull()
    const credentials = created.body.credentials as {
      loginUrl: string
      email: string
      temporaryPassword: string
    }
    expect(credentials.email).toBe(ownerEmail)
    expect(credentials.temporaryPassword).toBe(initialPassword)
    expect(credentials.loginUrl).toContain('/login')

    const tenantId = (created.body.tenant as { id: string }).id
    const owner = await prisma.user.findUnique({
      where: { email: ownerEmail },
      select: { id: true, mustChangePassword: true, status: true, passwordHash: true },
    })
    expect(owner?.mustChangePassword).toBe(true)
    expect(owner?.status).toBe('ACTIVE')
    expect(owner?.passwordHash).toBeTruthy()
    expect(JSON.stringify(created.body)).not.toMatch(/passwordHash/i)

    const audit = await prisma.auditLog.findFirst({
      where: { tenantId, action: 'merchant.created_with_password' },
    })
    expect(audit).toBeTruthy()
    const auditBlob = JSON.stringify(audit)
    expect(auditBlob).not.toContain(initialPassword)
    expect(auditBlob).toContain(ownerEmail)

    const login = await call('POST', '/auth/login', {
      email: ownerEmail,
      password: initialPassword,
      cfTurnstileToken: 'test',
    })
    expect([200, 201]).toContain(login.status)
    const user = login.body.user as { mustChangePassword?: boolean }
    expect(user.mustChangePassword).toBe(true)
    const accessToken = String(login.body.access_token)

    const reuse = await call(
      'POST',
      '/users/me/account/password',
      { currentPassword: initialPassword, newPassword: initialPassword, keepCurrentSession: true },
      accessToken,
    )
    expect(reuse.status).toBe(400)

    const nextPassword = 'ChosenOwner9!pass'
    const changed = await call(
      'POST',
      '/users/me/account/password',
      { currentPassword: initialPassword, newPassword: nextPassword, keepCurrentSession: true },
      accessToken,
    )
    expect([200, 201]).toContain(changed.status)

    const after = await prisma.user.findUnique({
      where: { email: ownerEmail },
      select: { mustChangePassword: true },
    })
    expect(after?.mustChangePassword).toBe(false)

    const oldRejected = await call('POST', '/auth/login', {
      email: ownerEmail,
      password: initialPassword,
      cfTurnstileToken: 'test',
    })
    expect(oldRejected.status).toBe(401)

    const newLogin = await call('POST', '/auth/login', {
      email: ownerEmail,
      password: nextPassword,
      cfTurnstileToken: 'test',
    })
    expect([200, 201]).toContain(newLogin.status)
    expect((newLogin.body.user as { mustChangePassword?: boolean }).mustChangePassword).toBeUndefined()

    const resetPassword = 'ResetOwner9!pass'
    const reset = await call(
      'POST',
      `/platform/tenants/${tenantId}/owner/reset-password`,
      { password: resetPassword },
      superToken,
    )
    expect([200, 201]).toContain(reset.status)
    expect((reset.body as { temporaryPassword: string }).temporaryPassword).toBe(resetPassword)
    const resetAudit = await prisma.auditLog.findFirst({
      where: { tenantId, action: 'merchant.owner_password_reset' },
    })
    expect(JSON.stringify(resetAudit)).not.toContain(resetPassword)

    const afterResetLogin = await call('POST', '/auth/login', {
      email: ownerEmail,
      password: resetPassword,
      cfTurnstileToken: 'test',
    })
    expect([200, 201]).toContain(afterResetLogin.status)
    expect((afterResetLogin.body.user as { mustChangePassword?: boolean }).mustChangePassword).toBe(
      true,
    )
  })
})
