import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { JwtAuthCacheService } from '../jwt-auth-cache.service'
import { JwtStrategy, type JwtPayloadUser } from './jwt.strategy'

/** A valid token whose session cannot be checked (DB down) is a 503, never a 401 (401 logs users out). */
describe('JwtStrategy when the database is unreachable', () => {
  const payload: JwtPayloadUser = {
    sub: 'u1',
    email: 'a@b.c',
    sid: 's1',
    tokenVersion: 1,
    aud: 'app',
    tenantId: 't1',
  }

  function strategy(prisma: unknown) {
    const config = { getOrThrow: () => 'test-secret' }
    return new JwtStrategy(config as never, prisma as never, new JwtAuthCacheService())
  }

  it('DB unreachable during the session lookup → 503', async () => {
    const down = new Prisma.PrismaClientInitializationError("Can't reach database server at `pooler:6543`", '6.19.3', 'P1001')
    const prisma = {
      user: { findUnique: jest.fn().mockRejectedValue(down) },
      authSession: { findFirst: jest.fn().mockRejectedValue(down) },
      membership: { findFirst: jest.fn().mockRejectedValue(down) },
    }
    await expect(strategy(prisma).validate(payload)).rejects.toBeInstanceOf(ServiceUnavailableException)
  })

  it('pool exhausted (P2024) → 503', async () => {
    const pool = new Prisma.PrismaClientKnownRequestError('Timed out fetching a new connection from the connection pool', {
      code: 'P2024',
      clientVersion: '6.19.3',
    })
    const prisma = {
      user: { findUnique: jest.fn().mockRejectedValue(pool) },
      authSession: { findFirst: jest.fn().mockResolvedValue(null) },
      membership: { findFirst: jest.fn().mockResolvedValue(null) },
    }
    await expect(strategy(prisma).validate(payload)).rejects.toBeInstanceOf(ServiceUnavailableException)
  })

  it('DB reachable but the session is gone → still 401', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'u1',
          email: 'a@b.c',
          status: 'ACTIVE',
          tokenVersion: 1,
          platformRole: null,
          isSuperAdmin: false,
        }),
      },
      authSession: { findFirst: jest.fn().mockResolvedValue(null) },
      membership: { findFirst: jest.fn().mockResolvedValue({ role: 'OWNER' }) },
    }
    await expect(strategy(prisma).validate(payload)).rejects.toBeInstanceOf(UnauthorizedException)
  })
})
