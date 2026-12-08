import { ForbiddenException, UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import { MembershipRole, UserStatus } from '@prisma/client'

import { AuthService } from './auth.service'
import type { GoogleOAuthProfile } from './strategies/google.strategy'

function profile(over: Partial<GoogleOAuthProfile> = {}): GoogleOAuthProfile {
  return {
    email: 'new@example.com',
    fullName: 'New User',
    googleId: 'g-sub-1',
    picture: null,
    emailVerified: true,
    ...over,
  }
}

describe('AuthService Google signup/login intents', () => {
  const userSelectResult = {
    id: 'u1',
    email: 'existing@example.com',
    passwordHash: 'hash',
    googleId: 'g-existing',
    isSuperAdmin: false,
    platformRole: null,
    status: UserStatus.ACTIVE,
    tokenVersion: 0,
    tenantId: 't1',
    fullName: 'Existing',
    phone: null,
    totpEnabled: false,
    platformPermissions: [],
  }

  let prisma: Record<string, any>
  let jwt: { signAsync: jest.Mock; verifyAsync: jest.Mock; decode: jest.Mock }
  let audit: { record: jest.Mock }
  let tenantProvisioning: { provisionTenant: jest.Mock }
  let service: AuthService

  beforeEach(() => {
    prisma = {
      user: {
        findFirst: jest.fn(),
        findUnique: jest.fn().mockResolvedValue({ tenantId: null }),
        findUniqueOrThrow: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      tenantInvitation: {
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn(),
      },
      googleSignupToken: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({}),
        findUnique: jest.fn(),
        updateMany: jest.fn(),
      },
      membership: {
        findFirst: jest.fn().mockResolvedValue({
          tenantId: 't1',
          role: MembershipRole.OWNER,
        }),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      tenant: { findUnique: jest.fn().mockResolvedValue({ singleSessionPerUser: false }) },
      workTeam: { findMany: jest.fn().mockResolvedValue([]) },
      workTeamMember: { createMany: jest.fn() },
      authSession: {
        create: jest.fn().mockResolvedValue({ id: 'sess1' }),
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn(),
      },
      auditLog: { count: jest.fn().mockResolvedValue(0), create: jest.fn() },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
    }
    jwt = {
      signAsync: jest.fn().mockResolvedValue('signup.jwt.token'),
      verifyAsync: jest.fn(),
      decode: jest.fn().mockReturnValue({ exp: 2000, iat: 1000 }),
    }
    audit = { record: jest.fn().mockResolvedValue(undefined) }
    tenantProvisioning = { provisionTenant: jest.fn().mockResolvedValue({ id: 't1' }) }

    service = new AuthService(
      prisma as never,
      jwt as never,
      {
        get: (k: string) => (k === 'JWT_SECRET' ? 'jwt-secret' : undefined),
        getOrThrow: (k: string) => {
          if (k === 'JWT_SECRET') return 'jwt-secret'
          throw new Error(`missing ${k}`)
        },
      } as ConfigService,
      tenantProvisioning as never,
      audit as never,
      { invalidateUser: jest.fn(), invalidateSession: jest.fn() } as never,
      {} as never,
    )
  })

  it('login + unknown email → UnauthorizedException (google_no_account)', async () => {
    prisma.user.findFirst.mockResolvedValue(null)
    await expect(
      service.loginWithGoogle(profile(), 'login', { requestId: 't' }),
    ).rejects.toBeInstanceOf(UnauthorizedException)
  })

  it('signup + unknown email → complete_signup token (no user create)', async () => {
    prisma.user.findFirst.mockResolvedValue(null)
    const result = await service.loginWithGoogle(profile(), 'signup', {
      requestId: 't',
      ip: '1.2.3.4',
    })
    expect(result.kind).toBe('complete_signup')
    if (result.kind === 'complete_signup') {
      expect(result.token).toBe('signup.jwt.token')
    }
    expect(prisma.user.create).not.toHaveBeenCalled()
    expect(prisma.googleSignupToken.create).toHaveBeenCalled()
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'GOOGLE_SIGNUP_TOKEN_ISSUED' }),
    )
  })

  it('signup + existing email → session + alreadyHadAccount', async () => {
    prisma.user.findFirst.mockResolvedValue(userSelectResult)
    prisma.user.update.mockResolvedValue(userSelectResult)
    const result = await service.loginWithGoogle(
      profile({ email: 'existing@example.com', googleId: 'g-existing' }),
      'signup',
    )
    expect(result.kind).toBe('session')
    if (result.kind === 'session') {
      expect(result.alreadyHadAccount).toBe(true)
      expect(result.access_token).toBeTruthy()
    }
  })

  it('rejects platform staff on merchant Google auth', async () => {
    prisma.user.findFirst.mockResolvedValue({
      ...userSelectResult,
      platformRole: 'SUPER_ADMIN',
      isSuperAdmin: true,
    })
    await expect(
      service.loginWithGoogle(profile({ email: 'staff@afterlead.io' }), 'login'),
    ).rejects.toBeInstanceOf(ForbiddenException)
  })

  it('pending invitation → joins tenant instead of complete signup', async () => {
    prisma.user.findFirst.mockResolvedValue(null)
    prisma.tenantInvitation.findFirst.mockResolvedValue({
      id: 'inv1',
      tenantId: 't-invite',
      role: MembershipRole.AGENT,
      teamIds: [],
      email: 'new@example.com',
    })
    prisma.user.create.mockResolvedValue({ id: 'u-new' })
    prisma.membership.findUnique.mockResolvedValue(null)
    prisma.user.findUniqueOrThrow.mockResolvedValue({
      ...userSelectResult,
      id: 'u-new',
      email: 'new@example.com',
      googleId: 'g-sub-1',
      passwordHash: '',
      tenantId: 't-invite',
    })
    // First findFirst = other-company guard (must be empty); later calls = post-accept membership.
    prisma.membership.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValue({
        tenantId: 't-invite',
        role: MembershipRole.AGENT,
      })

    const result = await service.loginWithGoogle(profile(), 'signup')
    expect(result.kind).toBe('session')
    if (result.kind === 'session') {
      expect(result.joinedViaInvite).toBe(true)
      expect(result.lookupOutcome).toBe('joined_via_invite')
    }
  })

  it('completeGoogleSignup creates tenant owner from consumed token', async () => {
    jwt.verifyAsync.mockResolvedValue({
      typ: 'google_signup',
      jti: 'jti-1',
      email: 'new@example.com',
      fullName: 'New User',
      googleId: 'g-sub-1',
      picture: null,
    })
    prisma.googleSignupToken.findUnique.mockResolvedValue({
      jti: 'jti-1',
      email: 'new@example.com',
      googleId: 'g-sub-1',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: null,
    })
    prisma.googleSignupToken.updateMany.mockResolvedValue({ count: 1 })
    prisma.user.findFirst.mockResolvedValue(null)
    prisma.user.findUniqueOrThrow.mockResolvedValue({
      ...userSelectResult,
      id: 'u-new',
      email: 'new@example.com',
      googleId: 'g-sub-1',
      passwordHash: '',
    })
    prisma.user.create.mockResolvedValue({ id: 'u-new' })

    const result = await service.completeGoogleSignup({
      token: 'raw-token',
      tenantName: 'Acme SARL',
      acceptedTerms: true,
      cfTurnstileToken: 'cf',
    })
    expect(result.kind).toBe('session')
    expect(tenantProvisioning.provisionTenant).toHaveBeenCalled()
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'GOOGLE_SIGNUP_COMPLETED' }),
    )
  })

  it('completeGoogleSignup rejects reused token', async () => {
    jwt.verifyAsync.mockResolvedValue({
      typ: 'google_signup',
      jti: 'jti-used',
      email: 'new@example.com',
      fullName: 'New User',
      googleId: 'g-sub-1',
      picture: null,
    })
    prisma.googleSignupToken.findUnique.mockResolvedValue({
      jti: 'jti-used',
      email: 'new@example.com',
      googleId: 'g-sub-1',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: new Date(),
    })
    await expect(
      service.completeGoogleSignup({
        token: 'raw',
        tenantName: 'Org',
        acceptedTerms: true,
        cfTurnstileToken: 'cf',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException)
  })
})
