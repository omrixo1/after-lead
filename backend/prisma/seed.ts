import { MembershipRole, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

const prisma = new PrismaClient()

/** Comptes locaux pour `npm run db:local` (idempotent). */
const LOCAL_OWNER_EMAIL = process.env.SEED_OWNER_EMAIL || 'owner@local.test'
const LOCAL_OWNER_PASSWORD = process.env.SEED_OWNER_PASSWORD || 'LocalDev!2026Aa'
const LOCAL_TENANT_SLUG = process.env.SEED_TENANT_SLUG || 'local-dev'

async function main() {
  const passwordHash = await bcrypt.hash(LOCAL_OWNER_PASSWORD, 12)

  const tenant = await prisma.tenant.upsert({
    where: { slug: LOCAL_TENANT_SLUG },
    update: { name: 'Local Dev' },
    create: { name: 'Local Dev', slug: LOCAL_TENANT_SLUG },
  })

  const owner = await prisma.user.upsert({
    where: { email: LOCAL_OWNER_EMAIL },
    update: {
      passwordHash,
      status: UserStatus.ACTIVE,
      tenantId: tenant.id,
    },
    create: {
      email: LOCAL_OWNER_EMAIL,
      passwordHash,
      status: UserStatus.ACTIVE,
      tenantId: tenant.id,
      fullName: 'Local Owner',
    },
  })

  await prisma.membership.upsert({
    where: { userId_tenantId: { userId: owner.id, tenantId: tenant.id } },
    update: { role: MembershipRole.OWNER, disabledAt: null },
    create: {
      userId: owner.id,
      tenantId: tenant.id,
      role: MembershipRole.OWNER,
    },
  })

  // eslint-disable-next-line no-console
  console.log(
    `Seed OK · tenant=${tenant.slug} · owner=${LOCAL_OWNER_EMAIL} / ${LOCAL_OWNER_PASSWORD}`,
  )
}

main()
  .then(async () => prisma.$disconnect())
  .catch(async (e) => {
    // eslint-disable-next-line no-console
    console.error(e)
    await prisma.$disconnect()
    process.exit(1)
  })
