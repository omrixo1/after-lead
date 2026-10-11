import { PlatformRole, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { assertStrongPassword } from './password-policy'

export type CreateSuperAdminResult = {
  created: boolean
  email: string
  userId: string
}

/**
 * Crée un SUPER_ADMIN hors API. Idempotent pour le même email déjà super admin.
 * Ne rattache aucun tenant.
 */
export async function createSuperAdminAccount(
  prisma: PrismaClient,
  input: { email: string; password: string; ip?: string | null; userAgent?: string | null },
): Promise<CreateSuperAdminResult> {
  const email = input.email.toLowerCase().trim()
  if (!email || !email.includes('@')) {
    throw new Error('Email invalide.')
  }
  assertStrongPassword(input.password, email)

  const existing = await prisma.user.findUnique({ where: { email } })
  if (existing?.platformRole === PlatformRole.SUPER_ADMIN) {
    return { created: false, email, userId: existing.id }
  }
  if (existing) {
    throw new Error('Cet email est déjà utilisé par un compte qui n’est pas super admin.')
  }

  const passwordHash = await bcrypt.hash(input.password, 12)
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      isSuperAdmin: true,
      platformRole: PlatformRole.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
      tenantId: null,
    },
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: user.id,
      userId: user.id,
      userEmail: user.email,
      action: 'PLATFORM_SUPER_ADMIN_BOOTSTRAPPED',
      description: `Super admin créé via CLI · ${user.email}`,
      targetType: 'User',
      targetId: user.id,
      entityType: 'User',
      entityId: user.id,
      metadata: { email: user.email },
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? 'cli',
    },
  })

  return { created: true, email, userId: user.id }
}
