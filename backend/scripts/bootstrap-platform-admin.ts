/**
 * First-run bootstrap: create ONE platform SUPER_ADMIN invitation (no password).
 * Usage: npm run bootstrap:platform-admin -- admin@example.com
 * Prints an invite / set-password link for the admin dashboard.
 * Merchants are not created here — use the admin dashboard.
 */
import { createHash, randomBytes } from 'crypto'

import { PlatformRole, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'
import * as dotenv from 'dotenv'
import * as path from 'path'

dotenv.config({ path: path.join(__dirname, '../.env') })

const prisma = new PrismaClient()
const INVITE_TTL_MS = 72 * 60 * 60 * 1000
const BOOTSTRAP_ACTOR_EMAIL = 'bootstrap@internal.afterlead'

function hashInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

function adminBaseUrl(): string {
  return (
    process.env.ADMIN_PUBLIC_URL?.trim() ||
    process.env.FRONTEND_ADMIN_URL?.trim() ||
    'http://localhost:3004'
  ).replace(/\/$/, '')
}

async function ensureBootstrapActor(): Promise<string> {
  const existing = await prisma.user.findUnique({
    where: { email: BOOTSTRAP_ACTOR_EMAIL },
    select: { id: true },
  })
  if (existing) return existing.id

  const passwordHash = await bcrypt.hash(randomBytes(32).toString('hex'), 4)
  const created = await prisma.user.create({
    data: {
      email: BOOTSTRAP_ACTOR_EMAIL,
      passwordHash,
      fullName: 'Bootstrap',
      status: UserStatus.DISABLED,
      platformRole: null,
      isSuperAdmin: false,
      tenantId: null,
    },
    select: { id: true },
  })
  return created.id
}

async function main() {
  const emailRaw = process.argv[2]?.trim()
  if (!emailRaw || !emailRaw.includes('@')) {
    console.error('Usage: npm run bootstrap:platform-admin -- <email>')
    process.exit(1)
  }
  const email = emailRaw.toLowerCase()

  const existingSuper = await prisma.user.findFirst({
    where: { platformRole: PlatformRole.SUPER_ADMIN, status: { not: UserStatus.DISABLED } },
    select: { id: true, email: true },
  })
  if (existingSuper) {
    console.error(
      `A SUPER_ADMIN already exists (${existingSuper.email ?? existingSuper.id}). Bootstrap refuses to create another.`,
    )
    process.exit(1)
  }

  const taken = await prisma.user.findUnique({ where: { email }, select: { id: true } })
  if (taken) {
    console.error(`A user already exists for ${email}.`)
    process.exit(1)
  }

  await prisma.invitation.updateMany({
    where: {
      email,
      acceptedAt: null,
      revokedAt: null,
      platformRole: PlatformRole.SUPER_ADMIN,
    },
    data: { revokedAt: new Date() },
  })

  const actorId = await ensureBootstrapActor()
  const rawToken = randomBytes(32).toString('base64url')
  const invitation = await prisma.invitation.create({
    data: {
      email,
      fullName: null,
      tokenHash: hashInviteToken(rawToken),
      platformRole: PlatformRole.SUPER_ADMIN,
      permissions: [],
      invitedById: actorId,
      expiresAt: new Date(Date.now() + INVITE_TTL_MS),
    },
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: actorId,
      userId: actorId,
      userEmail: BOOTSTRAP_ACTOR_EMAIL,
      action: 'PLATFORM_SUPER_ADMIN_BOOTSTRAP_INVITED',
      description: `Invitation SUPER_ADMIN bootstrap · ${email}`,
      targetType: 'Invitation',
      targetId: invitation.id,
      entityType: 'Invitation',
      entityId: invitation.id,
      metadata: { email },
      userAgent: 'cli:bootstrap-platform-admin',
    },
  })

  const inviteLink = `${adminBaseUrl()}/invite/accept?token=${encodeURIComponent(rawToken)}`
  console.log(`Bootstrap invitation created for ${email}`)
  console.log(`Expires: ${invitation.expiresAt.toISOString()}`)
  console.log(`Set-password link:\n${inviteLink}`)
}

main()
  .then(async () => prisma.$disconnect())
  .catch(async (error: unknown) => {
    console.error(error instanceof Error ? error.message : error)
    await prisma.$disconnect()
    process.exit(1)
  })
