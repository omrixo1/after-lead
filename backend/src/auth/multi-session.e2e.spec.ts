import cookieParser from 'cookie-parser'
import { INestApplication, ValidationPipe } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import { Test } from '@nestjs/testing'
import { MembershipRole, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from './turnstile.service'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'MultiSess!2026Aa'
const ownerEmail = `multi.owner.${stamp}@example.com`
const agentEmail = `multi.agent.${stamp}@example.com`

const CHROME_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
const SAFARI_IPAD =
  'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/604.1'

type Session = { accessToken: string; refreshToken: string; sessionId: string }

describe('Multiple sessions per user (one per device/browser)', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let agentMembershipId = ''
  let expiredSigner: JwtService

  async function call(
    method: string,
    path: string,
    opts: {
      body?: unknown
      token?: string
      userAgent?: string
      /** Merchant web (cookie auth) — omit X-Device-Id. */
      webAuth?: boolean
    } = {},
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'user-agent': opts.userAgent ?? CHROME_MAC,
        ...(opts.webAuth ? {} : { 'x-device-id': 'jest-e2e-device' }),
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    })
    const text = await response.text()
    return { status: response.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : {} }
  }

  async function login(email: string, userAgent = CHROME_MAC): Promise<Session> {
    const res = await call('POST', '/auth/login', {
      body: { email, password, cfTurnstileToken: 'test' },
      userAgent,
    })
    expect(res.status).toBeLessThan(400)
    const user = res.body.user as { sessionId: string }
    return {
      accessToken: String(res.body.access_token),
      refreshToken: String(res.body.refresh_token),
      sessionId: user.sessionId,
    }
  }

  async function refresh(s: Session) {
    return call('POST', '/auth/refresh', { body: { refreshToken: s.refreshToken } })
  }

  /** Same claims as the session's access token, but already expired. */
  function expire(s: Session): string {
    const claims = expiredSigner.decode(s.accessToken) as Record<string, unknown>
    const { exp: _exp, iat: _iat, ...rest } = claims
    return expiredSigner.sign({ ...rest, exp: Math.floor(Date.now() / 1000) - 60 })
  }

  async function meStatus(token: string) {
    return (await call('GET', '/auth/me', { token })).status
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    app.use(cookieParser())
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    )
    await app.init()
    await app.listen(0)
    const address = app.getHttpServer().address()
    if (!address || typeof address === 'string') throw new Error('Port de test introuvable')
    base = `http://127.0.0.1:${address.port}`
    expiredSigner = new JwtService({ secret: app.get(ConfigService).getOrThrow<string>('JWT_SECRET') })

    const hash = await bcrypt.hash(password, 4)
    const owner = await prisma.user.create({
      data: { email: ownerEmail, passwordHash: hash, status: UserStatus.ACTIVE },
    })
    const tenant = await prisma.tenant.create({
      data: { name: `Multi ${stamp}`, slug: `multi-${stamp}` },
    })
    tenantId = tenant.id
    await prisma.membership.create({ data: { userId: owner.id, tenantId, role: MembershipRole.OWNER } })
    await prisma.user.update({ where: { id: owner.id }, data: { tenantId } })

    const agent = await prisma.user.create({
      data: { email: agentEmail, passwordHash: hash, status: UserStatus.ACTIVE, tenantId },
    })
    const m = await prisma.membership.create({
      data: { userId: agent.id, tenantId, role: MembershipRole.AGENT },
    })
    agentMembershipId = m.id
  })

  afterAll(async () => {
    await prisma.authSession.deleteMany({
      where: { user: { email: { in: [ownerEmail, agentEmail] } } },
    })
    await prisma.loginHistory.deleteMany({ where: { email: { in: [ownerEmail, agentEmail] } } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { email: { in: [ownerEmail, agentEmail] } } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  it('login on browser B never signs out browser A (same IP); both refresh after access expiry', async () => {
    const a = await login(ownerEmail, CHROME_MAC)
    const b = await login(ownerEmail, SAFARI_IPAD)
    expect(a.sessionId).not.toBe(b.sessionId)

    expect(await meStatus(a.accessToken)).toBe(200)
    expect(await meStatus(b.accessToken)).toBe(200)

    for (const s of [a, b]) {
      expect(await meStatus(expire(s))).toBe(401)
      const refreshed = await refresh(s)
      expect(refreshed.status).toBeLessThan(300)
      expect(await meStatus(String(refreshed.body.access_token))).toBe(200)
    }
    // Refresh tokens stay valid for further refreshes.
    expect((await refresh(a)).status).toBeLessThan(300)
    expect((await refresh(b)).status).toBeLessThan(300)
  })

  it('lists one row per device with its last activity', async () => {
    const a = await login(ownerEmail, CHROME_MAC)
    const b = await login(ownerEmail, SAFARI_IPAD)
    const res = await call('GET', '/users/me/sessions', { token: a.accessToken })
    expect(res.status).toBe(200)
    const rows = res.body as unknown as Array<{ id: string; current: boolean; lastSeenAt: string | null; userAgent: string }>
    expect(rows[0]?.id).toBe(a.sessionId)
    expect(rows[0]?.current).toBe(true)
    const rowB = rows.find((r) => r.id === b.sessionId)
    expect(rowB?.userAgent).toContain('iPad')
    expect(rowB?.lastSeenAt).toBeTruthy()
  })

  it('« Déconnecter » revokes only that session; logout ends only the current one', async () => {
    const a = await login(ownerEmail)
    const b = await login(ownerEmail, SAFARI_IPAD)
    const c = await login(ownerEmail)

    const revoked = await call('DELETE', `/users/me/sessions/${b.sessionId}`, { token: a.accessToken })
    expect(revoked.status).toBe(204)
    expect(await meStatus(b.accessToken)).toBe(401)
    expect((await refresh(b)).status).toBe(401)
    expect(await meStatus(a.accessToken)).toBe(200)
    expect(await meStatus(c.accessToken)).toBe(200)

    const out = await call('POST', '/auth/logout', { token: c.accessToken })
    expect(out.status).toBeLessThan(300)
    expect((await refresh(c)).status).toBe(401)
    expect(await meStatus(a.accessToken)).toBe(200)
    expect((await refresh(a)).status).toBeLessThan(300)
  })

  it('« Déconnecter tous les autres appareils » keeps the current session only', async () => {
    const a = await login(ownerEmail)
    const b = await login(ownerEmail, SAFARI_IPAD)
    const c = await login(ownerEmail)

    const res = await call('DELETE', '/users/me/sessions/others', { token: a.accessToken })
    expect(res.status).toBe(204)
    for (const s of [b, c]) {
      expect(await meStatus(s.accessToken)).toBe(401)
      expect((await refresh(s)).status).toBe(401)
    }
    expect(await meStatus(a.accessToken)).toBe(200)
    expect((await refresh(a)).status).toBeLessThan(300)
  })

  it('opt-in « Une seule session par utilisateur »: a new login signs out the other sessions', async () => {
    const a = await login(ownerEmail)
    const enabled = await call('PATCH', '/users/me/security/workspace', {
      token: a.accessToken,
      body: { singleSessionPerUser: true },
    })
    expect(enabled.status).toBe(200)
    expect(enabled.body).toEqual({ requireTwoFactorForAdmins: false, singleSessionPerUser: true })

    const b = await login(ownerEmail, SAFARI_IPAD)
    expect(await meStatus(a.accessToken)).toBe(401)
    expect((await refresh(a)).status).toBe(401)
    expect(await meStatus(b.accessToken)).toBe(200)

    const disabled = await call('PATCH', '/users/me/security/workspace', {
      token: b.accessToken,
      body: { singleSessionPerUser: false },
    })
    expect(disabled.body).toEqual({ requireTwoFactorForAdmins: false, singleSessionPerUser: false })
    const c = await login(ownerEmail)
    expect(await meStatus(b.accessToken)).toBe(200)
    expect(await meStatus(c.accessToken)).toBe(200)
  })

  it('merchant web login omits refresh_token from JSON (cookie auth)', async () => {
    const res = await call('POST', '/auth/login', {
      body: { email: ownerEmail, password, cfTurnstileToken: 'test' },
      webAuth: true,
    })
    expect(res.status).toBeLessThan(400)
    expect(res.body.refresh_token).toBeUndefined()
    expect(String(res.body.access_token)).toBeTruthy()
  })

  it('an admin disabling a member ends all of their sessions', async () => {
    const owner = await login(ownerEmail)
    const phone = await login(agentEmail, SAFARI_IPAD)
    const pc = await login(agentEmail)

    const res = await call('POST', `/team/${agentMembershipId}/disable`, { token: owner.accessToken })
    expect(res.status).toBeLessThan(300)
    for (const s of [phone, pc]) {
      expect(await meStatus(s.accessToken)).toBe(401)
      expect((await refresh(s)).status).toBe(401)
    }
  })
})
