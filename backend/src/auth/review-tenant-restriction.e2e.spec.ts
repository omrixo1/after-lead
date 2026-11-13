import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { JwtAuthCacheService } from './jwt-auth-cache.service'
import { REVIEW_TENANT_ALLOWLIST_ENV } from './review-tenant-restriction'
import { TurnstileService } from './turnstile.service'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'ReviewOnly!2026Aa'
const allowedEmail = `review.ok.${stamp}@example.com`
const blockedEmail = `review.no.${stamp}@example.com`
const signupEmail = `review.signup.${stamp}@example.com`
const allowedSlug = `rv-ok-${stamp}`
const blockedSlug = `rv-no-${stamp}`

describe('Review server: demo-tenant-only logins (REVIEW_TENANT_ALLOWLIST)', () => {
  let app: INestApplication
  let base = ''
  let blockedTokenBefore = ''
  const tenantIds: string[] = []

  async function call(method: string, path: string, body?: unknown, token?: string) {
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

  const login = (email: string) => call('POST', '/auth/login', { email, password, cfTurnstileToken: 'test' })

  beforeAll(async () => {
    delete process.env[REVIEW_TENANT_ALLOWLIST_ENV]
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
    await app.init()
    await app.listen(0)
    const address = app.getHttpServer().address()
    if (!address || typeof address === 'string') throw new Error('Port de test introuvable')
    base = `http://127.0.0.1:${address.port}`

    const hash = await bcrypt.hash(password, 12)
    for (const [email, slug] of [
      [allowedEmail, allowedSlug],
      [blockedEmail, blockedSlug],
    ]) {
      const tenant = await prisma.tenant.create({ data: { name: slug, slug } })
      tenantIds.push(tenant.id)
      const user = await prisma.user.create({
        data: { email, passwordHash: hash, status: UserStatus.ACTIVE, tenantId: tenant.id },
      })
      await prisma.membership.create({ data: { userId: user.id, tenantId: tenant.id, role: MembershipRole.OWNER } })
    }

    const before = await login(blockedEmail)
    expect(before.status).toBeLessThan(400)
    blockedTokenBefore = String(before.body.access_token)

    process.env[REVIEW_TENANT_ALLOWLIST_ENV] = allowedSlug
    app.get(JwtAuthCacheService).clear()
  })

  afterAll(async () => {
    delete process.env[REVIEW_TENANT_ALLOWLIST_ENV]
    const emails = [allowedEmail, blockedEmail, signupEmail]
    await prisma.authSession.deleteMany({ where: { user: { email: { in: emails } } } })
    await prisma.membership.deleteMany({ where: { tenantId: { in: tenantIds } } })
    await prisma.user.deleteMany({ where: { email: { in: emails } } })
    await prisma.tenant.deleteMany({ where: { id: { in: tenantIds } } })
    await app.close()
    await prisma.$disconnect()
  })

  it('the demo tenant signs in and calls the API', async () => {
    const res = await login(allowedEmail)
    expect(res.status).toBeLessThan(400)
    const me = await call('GET', '/auth/me', undefined, String(res.body.access_token))
    expect(me.status).toBe(200)
  })

  it('another tenant is refused before any session is written', async () => {
    const sessionsBefore = await prisma.authSession.count({ where: { user: { email: blockedEmail } } })
    const res = await login(blockedEmail)
    expect(res.status).toBe(403)
    expect(res.body.messageCode).toBe('auth.reviewTenantNotAllowed')
    expect(await prisma.authSession.count({ where: { user: { email: blockedEmail } } })).toBe(sessionsBefore)
  })

  it('a token issued before the restriction stops working', async () => {
    const me = await call('GET', '/auth/me', undefined, blockedTokenBefore)
    expect(me.status).toBe(401)
  })

  it('sign-up is disabled', async () => {
    const res = await call('POST', '/auth/register', {
      email: signupEmail,
      password,
      tenantName: `Signup ${stamp}`,
      cfTurnstileToken: 'test',
    })
    expect(res.status).toBe(403)
    expect(res.body.messageCode).toBe('auth.reviewSignupDisabled')
    expect(await prisma.user.count({ where: { email: signupEmail } })).toBe(0)
  })
})
