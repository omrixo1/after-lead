/**
 * Crée le premier utilisateur super admin en base (pas via .env).
 * Usage : npm run create-super-admin -- email@domain.com MotDePasseSûr
 */
import * as bcrypt from 'bcrypt'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  const [emailRaw, password] = process.argv.slice(2)
  if (!emailRaw || !password) {
    // eslint-disable-next-line no-console
    console.error('Usage: npm run create-super-admin -- <email> <password>')
    process.exit(1)
  }

  const email = emailRaw.toLowerCase().trim()

  const existingRoot = await prisma.user.findFirst({
    where: { isSuperAdmin: true },
  })
  if (existingRoot) {
    // eslint-disable-next-line no-console
    console.error('Un super admin existe déjà — abandon.')
    process.exit(1)
  }

  const taken = await prisma.user.findUnique({ where: { email } })
  if (taken) {
    // eslint-disable-next-line no-console
    console.error('Cet email est déjà utilisé.')
    process.exit(1)
  }

  const passwordHash = await bcrypt.hash(password, 12)
  await prisma.user.create({
    data: {
      email,
      passwordHash,
      isSuperAdmin: true,
    },
  })

  // eslint-disable-next-line no-console
  console.log(`Super admin enregistré en base : ${email}`)
}

main()
  .then(async () => prisma.$disconnect())
  .catch(async (e) => {
    // eslint-disable-next-line no-console
    console.error(e)
    await prisma.$disconnect()
    process.exit(1)
  })
