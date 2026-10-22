import { BadRequestException, ForbiddenException } from '@nestjs/common'
import * as bcrypt from 'bcrypt'
import { createHash } from 'crypto'

import { TotpService, currentTotpCode } from '../auth/totp.service'
import { UsersService } from './users.service'

const hash = (pw: string) => bcrypt.hash(pw, 4)

describe('UsersService — changement d’e-mail vérifié', () => {
  it('demande : stocke pendingEmail + empreinte + expiration, n’applique rien', async () => {
    const passwordHash = await hash('password123')
    let stored: Record<string, unknown> = {}
    const prisma = {
      user: {
        findUniqueOrThrow: jest.fn(async () => ({ id: 'u1', email: 'old@x.tn', passwordHash })),
        findUnique: jest.fn(async () => null),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          stored = { ...stored, ...data }
          return {}
        }),
      },
      auditLog: { create: jest.fn(async () => ({})) },
    }
    const svc = new UsersService(prisma as never, {} as never, {} as never)
    const res = await svc.requestEmailChange('u1', {
      newEmail: 'New@X.tn',
      currentPassword: 'password123',
    })
    expect(res.pendingEmail).toBe('new@x.tn')
    expect(stored.pendingEmail).toBe('new@x.tn')
    expect(typeof stored.emailChangeTokenHash).toBe('string')
    expect((stored.emailChangeExpiresAt as Date).getTime()).toBeGreaterThan(Date.now())
  })

  it('confirmation : applique le nouvel e-mail et nettoie le jeton', async () => {
    const tokenHash = createHash('sha256').update('tok123').digest('hex')
    let stored: Record<string, unknown> = {}
    const prisma = {
      user: {
        findFirst: jest.fn(async () => ({
          id: 'u1',
          email: 'old@x.tn',
          pendingEmail: 'new@x.tn',
          emailChangeTokenHash: tokenHash,
          emailChangeExpiresAt: new Date(Date.now() + 60_000),
        })),
        findUnique: jest.fn(async () => null),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          stored = data
          return {}
        }),
      },
      auditLog: { create: jest.fn(async () => ({})) },
    }
    const svc = new UsersService(prisma as never, {} as never, {} as never)
    const res = await svc.confirmEmailChange('tok123')
    expect(res.email).toBe('new@x.tn')
    expect(stored.email).toBe('new@x.tn')
    expect(stored.pendingEmail).toBeNull()
    expect(stored.tokenVersion).toEqual({ increment: 1 })
  })

  it('confirmation expirée ou invalide → rejet', async () => {
    const prisma = {
      user: {
        findFirst: jest.fn(async () => ({
          id: 'u1',
          email: 'old@x.tn',
          pendingEmail: 'new@x.tn',
          emailChangeExpiresAt: new Date(Date.now() - 1000),
        })),
        findUnique: jest.fn(async () => null),
        update: jest.fn(async () => ({})),
      },
      auditLog: { create: jest.fn(async () => ({})) },
    }
    const svc = new UsersService(prisma as never, {} as never, {} as never)
    await expect(svc.confirmEmailChange('tok123')).rejects.toBeInstanceOf(BadRequestException)
  })
})

describe('UsersService — mot de passe : révoque les autres sessions', () => {
  it('bump tokenVersion + supprime les autres sessions, garde l’actuelle', async () => {
    const passwordHash = await hash('password123')
    let updateData: Record<string, unknown> = {}
    let deleteWhere: Record<string, unknown> = {}
    const prisma = {
      user: {
        findUniqueOrThrow: jest.fn(async () => ({ id: 'u1', passwordHash })),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          updateData = data
          return {}
        }),
      },
      authSession: {
        deleteMany: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
          deleteWhere = where
          return { count: 3 }
        }),
      },
      auditLog: { create: jest.fn(async () => ({})) },
    }
    const svc = new UsersService(prisma as never, {} as never, {} as never)
    const res = await svc.changePassword(
      'u1',
      { currentPassword: 'password123', newPassword: 'new-password-456', keepCurrentSession: true },
      'session-actuelle',
    )
    expect(res).toEqual({ ok: true, revokedSessions: 3 })
    expect(updateData.tokenVersion).toEqual({ increment: 1 })
    expect(deleteWhere).toEqual({ userId: 'u1', id: { not: 'session-actuelle' } })
  })

  it('mauvais mot de passe actuel → 401', async () => {
    const passwordHash = await hash('password123')
    const prisma = {
      user: { findUniqueOrThrow: jest.fn(async () => ({ id: 'u1', passwordHash })) },
      authSession: { deleteMany: jest.fn(async () => ({ count: 0 })) },
      auditLog: { create: jest.fn(async () => ({})) },
    }
    const svc = new UsersService(prisma as never, {} as never, {} as never)
    await expect(
      svc.changePassword('u1', { currentPassword: 'wrong', newPassword: 'new-password-456' }, 's1'),
    ).rejects.toThrow('Mot de passe actuel incorrect')
  })
})

describe('UsersService — quitter / transférer la propriété', () => {
  function makeSvc(memberships: Array<{ id: string; userId: string; role: string }>) {
    const prisma = {
      membership: {
        findFirst: jest.fn(
          async ({ where }: { where: { userId: string } }) =>
            memberships.find((m) => m.userId === where.userId) ?? null,
        ),
        count: jest.fn(
          async () => memberships.filter((m) => m.role === 'OWNER').length,
        ),
        delete: jest.fn(async () => ({})),
        update: jest.fn(
          async ({ where, data }: { where: { id: string }; data: { role: string } }) => {
            const row = memberships.find((m) => m.id === where.id)!
            row.role = data.role
            return row
          },
        ),
      },
      user: { update: jest.fn(async () => ({})) },
      auditLog: { create: jest.fn(async () => ({})) },
      $transaction: jest.fn(async (ops: unknown[]) => Promise.all(ops as Promise<unknown>[])),
    }
    return { svc: new UsersService(prisma as never, {} as never, {} as never), memberships }
  }

  it('dernier propriétaire : départ refusé sans transfert', async () => {
    const { svc } = makeSvc([{ id: 'm1', userId: 'u1', role: 'OWNER' }])
    await expect(svc.leaveWorkspace('u1', 't1')).rejects.toBeInstanceOf(BadRequestException)
  })

  it('transfert puis départ autorisé', async () => {
    const { svc, memberships } = makeSvc([
      { id: 'm1', userId: 'u1', role: 'OWNER' },
      { id: 'm2', userId: 'u2', role: 'AGENT' },
    ])
    await svc.transferOwnership('u1', 't1', 'u2')
    expect(memberships.find((m) => m.userId === 'u2')!.role).toBe('OWNER')
    expect(memberships.find((m) => m.userId === 'u1')!.role).toBe('TENANT_ADMIN')
    await expect(svc.leaveWorkspace('u1', 't1')).resolves.toEqual({ ok: true })
  })

  it('un non-propriétaire ne peut pas transférer', async () => {
    const { svc } = makeSvc([
      { id: 'm1', userId: 'u1', role: 'TENANT_ADMIN' },
      { id: 'm2', userId: 'u2', role: 'AGENT' },
    ])
    await expect(svc.transferOwnership('u1', 't1', 'u2')).rejects.toBeInstanceOf(
      ForbiddenException,
    )
  })
})

describe('TotpService marchand — enroll / login / disable', () => {
  function makeTotp(passwordHash: string) {
    const store: Record<string, unknown> = {
      id: 'u1',
      email: 'a@x.tn',
      passwordHash,
      totpSecretEnc: null,
      totpEnabled: false,
      totpVerifiedAt: null,
      totpBackupCodes: [],
    }
    const prisma = {
      user: {
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          Object.assign(store, data)
          return store
        }),
        findUniqueOrThrow: jest.fn(async () => store),
        findUnique: jest.fn(async () => store),
      },
    }
    const config = { get: jest.fn(() => 'cle-de-test-totp') }
    return { totp: new TotpService(prisma as never, config as never), store }
  }

  it('enroll → code valide au login → codes de secours à usage unique → disable', async () => {
    const passwordHash = await hash('password123')
    const { totp, store } = makeTotp(passwordHash)

    const setup = await totp.beginMerchantSetup('u1')
    expect(setup.secret).toMatch(/^[A-Z2-7]{32}$/)
    expect(setup.otpauthUrl).toContain('otpauth://totp/AfterLead')

    const code = currentTotpCode(setup.secret)
    const enabled = await totp.enableMerchant('u1', code)
    expect(enabled.enabled).toBe(true)
    expect(enabled.backupCodes).toHaveLength(8)
    expect(store.totpEnabled).toBe(true)

    // Login avec un code TOTP frais.
    await expect(totp.verifyMerchantLogin('u1', currentTotpCode(setup.secret))).resolves.toBe(true)
    // Mauvais code refusé.
    await expect(totp.verifyMerchantLogin('u1', '000000')).resolves.toBe(false)

    // Code de secours : utilisable une seule fois.
    const backup = enabled.backupCodes[0]!
    await expect(totp.verifyMerchantLogin('u1', backup)).resolves.toBe(true)
    await expect(totp.verifyMerchantLogin('u1', backup)).resolves.toBe(false)

    // Désactivation avec mot de passe + code.
    await expect(
      totp.disableMerchant('u1', 'password123', currentTotpCode(setup.secret)),
    ).resolves.toEqual({ enabled: false })
    expect(store.totpEnabled).toBe(false)
    expect(store.totpSecretEnc).toBeNull()
  })
})
