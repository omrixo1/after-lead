import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
// Phones are global unique identifiers: derive a distinct block per run.
const block = String(Number(stamp) % 100000).padStart(5, '0')
const ph = (n: number) => `2${block}${String(n).padStart(2, '0')}`.slice(0, 8)
const password = 'Employee!2026Aa'
const ownerEmail = `ea.owner.${stamp}@example.com`
const agentEmail = `ea.agent.${stamp}@example.com`
const ownerHash = bcrypt.hashSync(password, 4)

type Body = Record<string, unknown>

describe('Ajouter un employé (comptes, connexion téléphone, mot de passe)', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let ownerToken = ''
  let agentToken = ''
  let teamId = ''
  const createdUserIds: string[] = []

  async function call(token: string, method: string, path: string, body?: unknown) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, body: (text ? JSON.parse(text) : {}) as Body }
  }
  const owner = (method: string, path: string, body?: unknown) => call(ownerToken, method, path, body)
  const loginAs = (identifier: string, pwd = password) =>
    call('', 'POST', '/auth/login', { email: identifier, password: pwd, cfTurnstileToken: 'test' })

  function employeeBody(over: Body = {}) {
    return { fullName: 'Sami Agent', phone: ph(1), password: 'Secret1234', teamIds: [teamId], ...over }
  }

  async function create(over: Body = {}) {
    const r = await owner('POST', '/team/employees', employeeBody(over))
    if (r.status < 300) createdUserIds.push(String(r.body.userId))
    return r
  }

  beforeAll(async () => {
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

    tenantId = (await prisma.tenant.create({ data: { name: `EA ${stamp}`, slug: `ea-${stamp}` } })).id
    const [ownerUser, agentUser] = await Promise.all(
      [ownerEmail, agentEmail].map((email, i) =>
        prisma.user.create({
          data: { email, passwordHash: ownerHash, status: UserStatus.ACTIVE, tenantId, fullName: i ? 'Agent' : 'Owner' },
        }),
      ),
    )
    createdUserIds.push(ownerUser!.id, agentUser!.id)
    await prisma.membership.createMany({
      data: [
        { userId: ownerUser!.id, tenantId, role: MembershipRole.OWNER },
        { userId: agentUser!.id, tenantId, role: MembershipRole.AGENT },
      ],
    })
    teamId = (await prisma.workTeam.create({ data: { tenantId, name: 'Confirmation', permissions: [] } })).id
    ownerToken = String((await loginAs(ownerEmail)).body.access_token)
    agentToken = String((await loginAs(agentEmail)).body.access_token)
  })

  afterAll(async () => {
    await prisma.workTeamMember.deleteMany({ where: { team: { tenantId } } })
    await prisma.workTeam.deleteMany({ where: { tenantId } })
    await prisma.authSession.deleteMany({ where: { userId: { in: createdUserIds } } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  it('creates an employee (role defaults to Agent, phone normalized, no email needed)', async () => {
    const r = await create({ phone: `+216 ${ph(1).slice(0, 2)} ${ph(1).slice(2, 5)} ${ph(1).slice(5)}` })
    expect(r.status).toBe(201)
    const user = await prisma.user.findUniqueOrThrow({ where: { id: String(r.body.userId) } })
    expect(user.phone).toBe(`+216${ph(1)}`)
    expect(user.email.endsWith('@employee.afterlead.local')).toBe(true)
    expect(user.mustChangePassword).toBe(true)
    expect(user.passwordHash).not.toContain('Secret1234')
    const membership = await prisma.membership.findFirstOrThrow({ where: { userId: user.id, tenantId } })
    expect(membership.role).toBe(MembershipRole.AGENT)
    expect(await prisma.workTeamMember.count({ where: { userId: user.id, teamId } })).toBe(1)
  })

  it('validates name, phone, password, teams and role', async () => {
    expect((await create({ fullName: '   ', phone: ph(2) })).status).toBe(400)
    expect((await create({ phone: '12345' })).status).toBe(400)
    expect((await create({ phone: ph(2), password: 'short' })).status).toBe(400)
    expect((await create({ phone: ph(2), teamIds: [] })).status).toBe(400)
    expect((await create({ phone: ph(2), teamIds: ['00000000-0000-0000-0000-000000000000'] })).status).toBe(400)
    expect((await create({ phone: ph(2), role: MembershipRole.OWNER })).status).toBe(400)
  })

  it('refuses a duplicate phone or e-mail', async () => {
    expect((await create({ phone: ph(1), fullName: 'Doublon' })).status).toBe(409)
    const withEmail = await create({ phone: ph(3), email: `ea.mail.${stamp}@example.com`, fullName: 'Avec mail' })
    expect(withEmail.status).toBe(201)
    expect((await create({ phone: ph(4), email: `EA.Mail.${stamp}@example.com` })).status).toBe(409)
  })

  it('refuses employee creation by a member without the users permission', async () => {
    const r = await call(agentToken, 'POST', '/team/employees', employeeBody({ phone: ph(5) }))
    expect(r.status).toBe(403)
  })

  it('logs in with phone (any +216 spelling) or e-mail, and exposes mustChangePassword', async () => {
    for (const id of [`+216${ph(1)}`, ph(1), `00216${ph(1)}`, `+216 ${ph(1).slice(0, 2)} ${ph(1).slice(2, 5)} ${ph(1).slice(5)}`]) {
      const r = await loginAs(id, 'Secret1234')
      expect(r.status).toBeLessThan(300)
      const user = r.body.user as Body
      expect(user.mustChangePassword).toBe(true)
      expect(String(user.email)).toBe('')
    }
    const byEmail = await loginAs(`EA.Mail.${stamp}@example.com`, 'Secret1234')
    expect(byEmail.status).toBeLessThan(300)
  })

  it('rejects a wrong password, an unknown phone, and technical addresses as identifiers', async () => {
    expect((await loginAs(`+216${ph(1)}`, 'Wrong-pass-1')).status).toBe(401)
    expect((await loginAs('+21620999999', 'Secret1234')).status).toBe(401)
    expect((await loginAs('not a phone', 'Secret1234')).status).toBe(401)
    const user = await prisma.user.findFirstOrThrow({ where: { phone: `+216${ph(1)}` } })
    expect((await loginAs(user.email, 'Secret1234')).status).toBe(401)
  })

  it('clears mustChangePassword once the employee changes the password', async () => {
    const login = await loginAs(`+216${ph(1)}`, 'Secret1234')
    const token = String(login.body.access_token)
    const changed = await call(token, 'POST', '/users/me/account/password', { currentPassword: 'Secret1234', newPassword: 'Brand-new-pass-1' })
    expect(changed.status).toBeLessThan(300)
    const again = await loginAs(`+216${ph(1)}`, 'Brand-new-pass-1')
    expect(again.status).toBeLessThan(300)
    expect((again.body.user as Body).mustChangePassword).toBeUndefined()
  })

  it('lets an admin reset a password: generated once, or chosen; sessions revoked; mustChange default ON', async () => {
    const created = await create({ phone: ph(6), fullName: 'Reset Me', mustChangePassword: false })
    const userId = String(created.body.userId)
    const membershipId = (await prisma.membership.findFirstOrThrow({ where: { userId, tenantId } })).id
    const first = await loginAs(`+216${ph(6)}`, 'Secret1234')
    expect(first.status).toBeLessThan(300)
    expect((first.body.user as Body).mustChangePassword).toBeUndefined()

    const generated = await owner('POST', `/team/members/${membershipId}/reset-password`, {})
    expect(generated.status).toBe(201)
    const temp = String(generated.body.temporaryPassword)
    expect(temp.length).toBeGreaterThanOrEqual(8)
    expect((await loginAs(`+216${ph(6)}`, 'Secret1234')).status).toBe(401)
    const withTemp = await loginAs(`+216${ph(6)}`, temp)
    expect((withTemp.body.user as Body).mustChangePassword).toBe(true)

    const chosen = await owner('POST', `/team/members/${membershipId}/reset-password`, { password: 'Chosen-pass-9', mustChangePassword: false })
    expect(chosen.status).toBe(201)
    expect(chosen.body.temporaryPassword).toBeUndefined()
    const withChosen = await loginAs(`+216${ph(6)}`, 'Chosen-pass-9')
    expect(withChosen.status).toBeLessThan(300)
    expect((withChosen.body.user as Body).mustChangePassword).toBeUndefined()

    expect((await owner('POST', `/team/members/${membershipId}/reset-password`, { password: 'short' })).status).toBe(400)
  })

  it('hides technical e-mails in the team list and flags app access', async () => {
    const list = await owner('GET', '/team/users')
    const members = list.body.members as Array<{ user: { phone: string | null; email: string | null; hasAppAccess: boolean } }>
    const phoneOnly = members.find((m) => m.user.phone === `+216${ph(1)}`)
    expect(phoneOnly?.user.email).toBeNull()
    expect(phoneOnly?.user.hasAppAccess).toBe(true)
    expect(JSON.stringify(list.body)).not.toContain('@employee.afterlead.local')
  })

  it('converts a floor packer into an employee, keeping the same user (history)', async () => {
    const packer = await owner('POST', '/inventory/wms/handouts/workers', { name: 'Ahmed', phone: `+216${ph(7)}` })
    expect(packer.status).toBeLessThan(300)
    const userId = String((packer.body as { id?: string; userId?: string }).userId ?? (packer.body as { id?: string }).id)
    createdUserIds.push(userId)
    const before = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
    expect(before.email.endsWith('@packer.staff.afterlead.local')).toBe(true)

    const list = await owner('GET', '/team/users')
    const row = (list.body.members as Array<{ id: string; user: { id: string; email: string | null; hasAppAccess: boolean } }>).find((m) => m.user.id === userId)
    expect(row?.user.email).toBeNull()
    expect(row?.user.hasAppAccess).toBe(false)
    expect((await owner('POST', `/team/members/${row!.id}/reset-password`, {})).status).toBe(400)
    expect((await loginAs(`+216${ph(7)}`, 'Secret1234')).status).toBe(401)

    expect((await owner('POST', `/team/members/${row!.id}/grant-access`, { phone: `+216${ph(1)}`, password: 'Secret1234' })).status).toBe(409)
    const granted = await owner('POST', `/team/members/${row!.id}/grant-access`, { phone: `+216${ph(7)}`, password: 'Packer-pass-1' })
    expect(granted.status).toBe(201)
    const after = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
    expect(after.id).toBe(userId)
    expect(after.status).toBe(UserStatus.ACTIVE)
    expect(after.email.endsWith('@employee.afterlead.local')).toBe(true)
    expect(after.mustChangePassword).toBe(true)
    expect((await loginAs(`+216${ph(7)}`, 'Packer-pass-1')).status).toBeLessThan(300)
    // Already has access now.
    expect((await owner('POST', `/team/members/${row!.id}/grant-access`, { phone: `+216${ph(7)}`, password: 'Packer-pass-2' })).status).toBe(400)
  })

  it('refuses a floor packer with an invalid or already used phone', async () => {
    expect((await owner('POST', '/inventory/wms/handouts/workers', { name: 'Bad', phone: '123' })).status).toBe(400)
    expect((await owner('POST', '/inventory/wms/handouts/workers', { name: 'Dup', phone: `+216${ph(1)}` })).status).toBe(409)
  })

  it('audits creation, access grant and password reset without any password or hash', async () => {
    const rows = await prisma.auditLog.findMany({
      where: { tenantId, action: { in: ['TEAM_EMPLOYEE_CREATED', 'TEAM_EMPLOYEE_ACCESS_GRANTED', 'TEAM_PASSWORD_RESET'] } },
    })
    const actions = new Set(rows.map((r) => r.action))
    expect(actions).toEqual(new Set(['TEAM_EMPLOYEE_CREATED', 'TEAM_EMPLOYEE_ACCESS_GRANTED', 'TEAM_PASSWORD_RESET']))
    for (const row of rows) {
      expect(row.actorUserId).toBeTruthy()
      expect(row.createdAt).toBeInstanceOf(Date)
      const blob = JSON.stringify(row)
      for (const secret of ['Secret1234', 'Chosen-pass-9', 'Packer-pass-1', 'Brand-new-pass-1', '$2b$', '$2a$']) {
        expect(blob).not.toContain(secret)
      }
    }
  })
})
