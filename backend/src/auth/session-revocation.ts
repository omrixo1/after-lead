import type { AuthTokenAudience, Prisma } from '@prisma/client'

type SessionStore = {
  authSession: {
    updateMany(args: Prisma.AuthSessionUpdateManyArgs): Promise<{ count: number }>
  }
}

/**
 * Revokes a user's active sessions (refresh token dropped, access token rejected on its next check).
 * Callers must also invalidate the JWT auth cache for the user.
 */
export async function revokeUserSessions(
  prisma: SessionStore,
  userId: string,
  opts: { exceptSessionId?: string; audience?: AuthTokenAudience } = {},
): Promise<number> {
  const { count } = await prisma.authSession.updateMany({
    where: {
      userId,
      revokedAt: null,
      ...(opts.exceptSessionId ? { id: { not: opts.exceptSessionId } } : {}),
      ...(opts.audience ? { audience: opts.audience } : {}),
    },
    data: { revokedAt: new Date(), refreshTokenHash: null },
  })
  return count
}
