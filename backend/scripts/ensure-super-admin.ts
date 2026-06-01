/**
 * Crée ou met à jour un super admin (email + mot de passe).
 * Usage : npm run ensure-super-admin -- admin@afterlead.io 'motdepasse'
 */
import * as bcrypt from 'bcrypt'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  const [emailRaw, password] = process.argv.slice(2)
  if (!emailRaw || !password) {
    console.error('Usage: npm run ensure-super-admin -- <email> <password>')
    process.exit(1)
  }

  const email = emailRaw.toLowerCase().trim()
  const passwordHash = await bcrypt.hash(password, 12)

  const existing = await prisma.user.findUnique({ where: { email } })

  if (existing) {
    await prisma.user.update({
      where: { email },
      data: { passwordHash, isSuperAdmin: true, fullName: existing.fullName ?? 'After Lead Admin' },
    })
    console.log(`Super admin mis à jour : ${email}`)
    return
  }

  await prisma.user.create({
    data: {
      email,
      passwordHash,
      isSuperAdmin: true,
      fullName: 'After Lead Admin',
    },
  })
  console.log(`Super admin créé : ${email}`)
}

main()
  .then(async () => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e)
    await prisma.$disconnect()
    process.exit(1)
  })
