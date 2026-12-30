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
    // No e-mail given → no e-mail stored (never a made-up address).
    expect(user.email).toBeNull()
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

  it('rejects a wrong password, an unknown phone and a made-up address', async () => {
    expect((await loginAs(`+216${ph(1)}`, 'Wrong-pass-1')).status).toBe(401)
    expect((await loginAs('+21620999999', 'Secret1234')).status).toBe(401)
    expect((await loginAs('not a phone', 'Secret1234')).status).toBe(401)
    // Legacy technical addresses are not identifiers either.
    expect((await loginAs('emp.deadbeef@employee.afterlead.local', 'Secret1234')).status).toBe(401)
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
    // The Préparation « Ajouter un préparateur » flow uses this very endpoint (no password → no app access).
    const packer = await owner('POST', '/team/employees', { fullName: 'Ahmed', phone: `+216${ph(7)}` })
    expect(packer.status).toBe(201)
    const userId = String(packer.body.userId)
    createdUserIds.push(userId)
    const before = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
    expect(before).toMatchObject({ email: null, status: UserStatus.DISABLED })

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
    expect(after.email).toBeNull()
    expect(after.mustChangePassword).toBe(true)
    expect((await loginAs(`+216${ph(7)}`, 'Packer-pass-1')).status).toBeLessThan(300)
    // Already has access now.
    expect((await owner('POST', `/team/members/${row!.id}/grant-access`, { phone: `+216${ph(7)}`, password: 'Packer-pass-2' })).status).toBe(400)
  })

  it('refuses a floor packer with an invalid or already used phone', async () => {
    expect((await owner('POST', '/team/employees', { fullName: 'Bad', phone: '123' })).status).toBe(400)
    expect((await owner('POST', '/team/employees', { fullName: 'Dup', phone: `+216${ph(1)}` })).status).toBe(409)
  })

  it('Sami: phone only, no e-mail, team Confirmation → logs in with the local number; the list shows no e-mail', async () => {
    const sami = await create({ fullName: 'Sami', phone: '20 000 002'.replace(/\s/g, ' '), password: 'Sami-pass-2026', teamIds: [teamId] })
    expect(sami.status).toBe(201)
    const user = await prisma.user.findUniqueOrThrow({ where: { id: String(sami.body.userId) } })
    expect(user).toMatchObject({ phone: '+21620000002', email: null, status: UserStatus.ACTIVE })
    for (const id of ['20000002', '20 000 002', '+216 20 000 002', '+21620000002']) {
      expect((await loginAs(id, 'Sami-pass-2026')).status).toBeLessThan(300)
    }
    const list = await owner('GET', '/team/users')
    const row = (list.body.members as Array<{ user: { id: string; email: string | null }; teams: Array<{ name: string }> }>).find(
      (m) => m.user.id === user.id,
    )
    expect(row?.user.email).toBeNull()
    expect(row?.teams.map((t) => t.name)).toEqual(['Confirmation'])
  })

  it('edits name, phone, e-mail and teams; keeps one login; refuses taken values; audits what changed', async () => {
    const created = await create({ phone: ph(8), fullName: 'Edit Me' })
    const membershipId = (await prisma.membership.findFirstOrThrow({ where: { userId: String(created.body.userId), tenantId } })).id
    const second = await prisma.workTeam.create({ data: { tenantId, name: 'Support', permissions: [] } })
    const ok = await owner('PATCH', `/team/members/${membershipId}`, {
      fullName: 'Edited Name',
      phone: `+216${ph(9)}`,
      email: `ea.edit.${stamp}@example.com`,
      teamIds: [second.id],
    })
    expect(ok.status).toBe(200)
    expect(ok.body.changed).toEqual(['name', 'phone', 'email', 'teams'])
    expect(await prisma.user.findUniqueOrThrow({ where: { id: String(created.body.userId) } })).toMatchObject({
      fullName: 'Edited Name',
      phone: `+216${ph(9)}`,
      email: `ea.edit.${stamp}@example.com`,
    })
    expect(await prisma.workTeamMember.findMany({ where: { userId: String(created.body.userId) } })).toEqual([
      expect.objectContaining({ teamId: second.id }),
    ])
    expect((await loginAs(`+216${ph(9)}`, 'Secret1234')).status).toBeLessThan(300)
    expect((await owner('PATCH', `/team/members/${membershipId}`, { phone: `+216${ph(1)}` })).status).toBe(409)
    expect((await owner('PATCH', `/team/members/${membershipId}`, { email: `EA.Mail.${stamp}@example.com` })).status).toBe(409)
    // Cannot remove the only logins.
    expect((await owner('PATCH', `/team/members/${membershipId}`, { phone: '', email: '' })).status).toBe(400)
    // E-mail can be cleared while the phone stays.
    expect((await owner('PATCH', `/team/members/${membershipId}`, { email: '' })).status).toBe(200)
    expect((await prisma.user.findUniqueOrThrow({ where: { id: String(created.body.userId) } })).email).toBeNull()
    expect((await owner('PATCH', `/team/members/${membershipId}`, { fullName: '  ' })).status).toBe(400)
    // An unchanged save is a no-op.
    expect((await owner('PATCH', `/team/members/${membershipId}`, { fullName: 'Edited Name' })).body.changed).toEqual([])
    await prisma.workTeamMember.deleteMany({ where: { teamId: second.id } })
    await prisma.workTeam.delete({ where: { id: second.id } })
  })

  it('deactivating blocks the login and keeps the history; reactivating restores it; never hard-deleted', async () => {
    const created = await create({ phone: ph(10), fullName: 'Pause Me' })
    const userId = String(created.body.userId)
    const membershipId = (await prisma.membership.findFirstOrThrow({ where: { userId, tenantId } })).id
    expect((await loginAs(`+216${ph(10)}`, 'Secret1234')).status).toBeLessThan(300)
    expect((await owner('POST', `/team/${membershipId}/disable`)).status).toBe(201)
    expect((await loginAs(`+216${ph(10)}`, 'Secret1234')).status).toBeGreaterThanOrEqual(400)
    const row = ((await owner('GET', '/team/users')).body.members as Array<{ id: string; disabledAt: string | null }>).find(
      (m) => m.id === membershipId,
    )
    expect(row?.disabledAt).toBeTruthy()
    expect((await owner('POST', `/team/${membershipId}/enable`)).status).toBe(201)
    expect((await loginAs(`+216${ph(10)}`, 'Secret1234')).status).toBeLessThan(300)
    // No hard delete (legacy removal is behind the flag, off by default).
    expect((await owner('DELETE', `/team/members/${membershipId}`)).status).toBe(403)
    expect(await prisma.user.count({ where: { id: userId } })).toBe(1)
  })

  it('invitations are switched off (legacy code kept behind TEAM_INVITATIONS_ENABLED)', async () => {
    expect((await owner('POST', '/team/invitations', { email: `ea.inv.${stamp}@example.com`, role: MembershipRole.AGENT })).status).toBe(403)
    const list = await owner('GET', '/team/users')
    expect(list.body.invitationsEnabled).toBe(false)
    expect(list.body.invitations).toEqual([])
  })

  it('a Préparation manager without the users permission can only add password-less preparateurs', async () => {
    const prepTeam = await prisma.workTeam.create({
      data: { tenantId, name: 'Prépa', permissions: ['warehouse.ready.view', 'warehouse.ready.plan', 'warehouse.ready.close', 'warehouse.ready.undo'] },
    })
    const manager = await create({ fullName: 'Prépa Lead', phone: ph(13), teamIds: [prepTeam.id], mustChangePassword: false })
    expect(manager.status).toBe(201)
    const token = String((await loginAs(`+216${ph(13)}`, 'Secret1234')).body.access_token)
    const asManager = (body: Body) => call(token, 'POST', '/team/employees', body)
    const packer = await asManager({ fullName: 'Floor Mgr', phone: `+216${ph(11)}` })
    expect(packer.status).toBe(201)
    createdUserIds.push(String(packer.body.userId))
    expect((await asManager({ fullName: 'Nope', phone: `+216${ph(12)}`, password: 'Secret1234', teamIds: [teamId] })).status).toBe(403)
    expect((await asManager({ fullName: 'Nope', phone: `+216${ph(12)}`, role: MembershipRole.TENANT_ADMIN })).status).toBe(403)
    await prisma.workTeamMember.deleteMany({ where: { teamId: prepTeam.id } })
    await prisma.workTeam.delete({ where: { id: prepTeam.id } })
  })

  it('audits creation, edits, access grant, reset and deactivation without any password or hash', async () => {
    const rows = await prisma.auditLog.findMany({
      where: {
        tenantId,
        action: {
          in: [
            'TEAM_EMPLOYEE_CREATED',
            'TEAM_EMPLOYEE_UPDATED',
            'TEAM_EMPLOYEE_ACCESS_GRANTED',
            'TEAM_PASSWORD_RESET',
            'TEAM_MEMBER_DISABLED',
            'TEAM_MEMBER_ENABLED',
          ],
        },
      },
    })
    const actions = new Set(rows.map((r) => r.action))
    expect(actions).toEqual(
      new Set([
        'TEAM_EMPLOYEE_CREATED',
        'TEAM_EMPLOYEE_UPDATED',
        'TEAM_EMPLOYEE_ACCESS_GRANTED',
        'TEAM_PASSWORD_RESET',
        'TEAM_MEMBER_DISABLED',
        'TEAM_MEMBER_ENABLED',
      ]),
    )
    expect(rows.every((r) => Boolean(r.description))).toBe(true)
    for (const row of rows) {
      expect(row.actorUserId).toBeTruthy()
      expect(row.createdAt).toBeInstanceOf(Date)
      const blob = JSON.stringify(row)
      for (const secret of ['Secret1234', 'Chosen-pass-9', 'Packer-pass-1', 'Brand-new-pass-1', 'Sami-pass-2026', '$2b$', '$2a$']) {
        expect(blob).not.toContain(secret)
      }
    }
  })
})
