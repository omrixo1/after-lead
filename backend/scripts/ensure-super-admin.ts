/**
 * Crée ou met à jour un super admin (email + mot de passe).
 * Usage : npm run ensure-super-admin -- admin@afterlead.io 'motdepasse'
 */
import * as bcrypt from 'bcrypt'
import { PlatformRole, PrismaClient, UserStatus } from '@prisma/client'

import { assertStrongPassword } from '../src/platform-admin/password-policy'

const prisma = new PrismaClient()

async function main() {
  const [emailRaw, password] = process.argv.slice(2)
  if (!emailRaw || !password) {
    console.error('Usage: npm run ensure-super-admin -- <email> <password>')
    process.exit(1)
  }

  const email = emailRaw.toLowerCase().trim()
  assertStrongPassword(password, email)
  const passwordHash = await bcrypt.hash(password, 12)

  const existing = await prisma.user.findUnique({ where: { email } })

  const user = existing
    ? await prisma.user.update({
        where: { email },
        data: {
          passwordHash,
          isSuperAdmin: true,
          platformRole: PlatformRole.SUPER_ADMIN,
          status: UserStatus.ACTIVE,
          fullName: existing.fullName ?? 'After Lead Admin',
        },
      })
    : await prisma.user.create({
        data: {
          email,
          passwordHash,
          isSuperAdmin: true,
          platformRole: PlatformRole.SUPER_ADMIN,
          status: UserStatus.ACTIVE,
          fullName: 'After Lead Admin',
        },
      })

  await prisma.auditLog.create({
    data: {
      actorUserId: user.id,
      userId: user.id,
      userEmail: user.email,
      action: 'PLATFORM_SUPER_ADMIN_BOOTSTRAPPED',
      description: existing
        ? `Super admin mis à jour via CLI · ${email}`
        : `Super admin créé via CLI · ${email}`,
      targetType: 'User',
      targetId: user.id,
      entityType: 'User',
      entityId: user.id,
      metadata: { email, updated: Boolean(existing) },
      userAgent: 'cli',
    },
  })

  console.log(existing ? `Super admin mis à jour : ${email}` : `Super admin créé : ${email}`)
}

main()
  .then(async () => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e)
    await prisma.$disconnect()
    process.exit(1)
  })
