import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  const placeholders = [
    {
      slug: 'module_dashboard',
      name: 'Dashboard',
      description: 'Module tableau de bord (placeholder)',
    },
    {
      slug: 'module_inventory',
      name: 'Inventory',
      description: 'Module stocks (placeholder)',
    },
    {
      slug: 'module_sales',
      name: 'Sales',
      description: 'Module ventes (placeholder)',
    },
  ]

  for (const r of placeholders) {
    await prisma.role.upsert({
      where: { slug: r.slug },
      update: { name: r.name, description: r.description },
      create: r,
    })
  }

  // eslint-disable-next-line no-console
  console.log('Rôles modules seedés. Le compte super admin se crée en base (voir README / npm run create-super-admin).')
}

main()
  .then(async () => prisma.$disconnect())
  .catch(async (e) => {
    // eslint-disable-next-line no-console
    console.error(e)
    await prisma.$disconnect()
    process.exit(1)
  })
