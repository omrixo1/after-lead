/**
 * Tenant for the front-end performance e2e: 2 000 orders, 200 products, one month of events.
 * Local `*_test` database only (see merchant-app/e2e-perf).
 */
import { MembershipRole, OrderStatus, PrismaClient, ProductStatus, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { WmsLocationService } from '../src/inventory/wms-location.service'
import { assertTestDatabase } from './lib/assert-test-db'

assertTestDatabase(process.env.DATABASE_URL, { label: 'seed-perf-tenant' })

const prisma = new PrismaClient()

const SLUG = 'perf-e2e'
const EMAIL = 'owner@perf-e2e.test'
const PASSWORD = 'PerfE2e!2026Aa'
const ORDERS = 2000
const PRODUCTS = 200

/** Status mix: a full confirmation queue and preparation board, the rest spread out. */
const STATUSES: OrderStatus[] = [
  OrderStatus.PENDING,
  OrderStatus.PENDING,
  OrderStatus.PENDING,
  OrderStatus.CONFIRMED,
  OrderStatus.CONFIRMED,
  OrderStatus.PACKING,
  OrderStatus.READY_TO_SHIP,
  OrderStatus.SHIPPED,
  OrderStatus.DELIVERED,
  OrderStatus.CANCELLED,
]

async function main() {
  const existing = await prisma.tenant.findUnique({ where: { slug: SLUG }, select: { id: true } })
  // Call hours always open, so the confirmation panel renders whenever the test runs.
  const openAllDay = async (tenantId: string) =>
    prisma.tenantConfirmationSettings.upsert({
      where: { tenantId },
      update: { workdayStart: '00:00', workdayEnd: '23:59' },
      create: { tenantId, workdayStart: '00:00', workdayEnd: '23:59' },
    })
  if (existing) await openAllDay(existing.id)
  if (existing && (await prisma.order.count({ where: { tenantId: existing.id } })) >= ORDERS) {
    console.log('perf tenant already seeded')
    return
  }

  const tenant = await prisma.tenant.upsert({
    where: { slug: SLUG },
    update: {},
    create: { name: 'Perf E2E', slug: SLUG },
  })
  await openAllDay(tenant.id)
  const passwordHash = await bcrypt.hash(PASSWORD, 10)
  const user = await prisma.user.upsert({
    where: { email: EMAIL },
    update: { passwordHash, status: UserStatus.ACTIVE, tenantId: tenant.id },
    create: { email: EMAIL, passwordHash, status: UserStatus.ACTIVE, tenantId: tenant.id, fullName: 'Perf Owner' },
  })
  await prisma.membership.upsert({
    where: { userId_tenantId: { userId: user.id, tenantId: tenant.id } },
    update: { role: MembershipRole.OWNER },
    create: { userId: user.id, tenantId: tenant.id, role: MembershipRole.OWNER },
  })
  const warehouse =
    (await prisma.warehouse.findFirst({ where: { tenantId: tenant.id } })) ??
    (await prisma.warehouse.create({
      data: { tenantId: tenant.id, name: 'Perf', code: 'PERF', isDefault: true, active: true },
    }))
  await prisma.tenantInventorySettings.upsert({
    where: { tenantId: tenant.id },
    update: { wmsEnabled: true },
    create: { tenantId: tenant.id, wmsEnabled: true },
  })
  const locations = new WmsLocationService(prisma as never)
  const location = await locations.ensureDefaultLocation(tenant.id, warehouse.id)

  const variants: { id: string; title: string; sku: string }[] = []
  for (let i = 0; i < PRODUCTS; i += 1) {
    const sku = `PERF-${i}`
    const title = `Produit ${i}`
    const found = await prisma.variant.findFirst({ where: { tenantId: tenant.id, sku } })
    const variant =
      found ??
      (
        await prisma.product.create({
          data: {
            tenantId: tenant.id,
            title,
            status: ProductStatus.ACTIVE,
            variants: { create: { tenantId: tenant.id, title: 'Default', sku, price: 20 + (i % 60) } },
          },
          include: { variants: true },
        })
      ).variants[0]!
    variants.push({ id: variant.id, title, sku })
    await prisma.inventoryLevel.upsert({
      where: { variantId_locationId: { variantId: variant.id, locationId: location.id } },
      update: {},
      create: { variantId: variant.id, warehouseId: warehouse.id, locationId: location.id, onHand: 500 },
    })
  }

  const done = await prisma.order.count({ where: { tenantId: tenant.id } })
  for (let start = done; start < ORDERS; start += 200) {
    await prisma.order.createMany({
      data: Array.from({ length: Math.min(200, ORDERS - start) }, (_, j) => {
        const k = start + j
        const status = STATUSES[k % STATUSES.length]!
        const variant = variants[k % variants.length]!
        const createdAt = new Date(Date.now() - (k % 30) * 86_400_000 - k * 1000)
        return {
          tenantId: tenant.id,
          source: 'manual',
          externalNumber: `#${10_000 + k}`,
          status,
          confirmedAt: status === OrderStatus.PENDING ? null : createdAt,
          warehouseId: warehouse.id,
          currency: 'TND',
          total: 47 + (k % 80),
          shippingFee: 7,
          customerName: `Client ${k}`,
          customerPhone: `+216${20_000_000 + k}`,
          shippingCity: k % 2 ? 'Tunis' : 'Sfax Ville',
          shippingAddress: `${k} rue des Jasmins`,
          shippingGov: k % 2 ? 'Tunis' : 'Sfax',
          lines: [
            { title: variant.title, sku: variant.sku, variantId: variant.id, quantity: 1 + (k % 3), unitPrice: 40 },
          ],
          createdAt,
        }
      }),
    })
  }

  const monthStart = new Date()
  monthStart.setDate(1)
  await prisma.calendarEvent.deleteMany({ where: { tenantId: tenant.id } })
  await prisma.calendarEvent.createMany({
    data: Array.from({ length: 200 }, (_, i) => {
      const startAt = new Date(monthStart)
      startAt.setDate(1 + (i % 28))
      startAt.setHours(8 + (i % 10), 0, 0, 0)
      return {
        tenantId: tenant.id,
        title: `Événement ${i}`,
        startAt,
        endAt: new Date(startAt.getTime() + 3_600_000),
        calendar: 'team',
        createdByUserId: user.id,
      }
    }),
  })

  console.log(`perf tenant ready: ${await prisma.order.count({ where: { tenantId: tenant.id } })} orders`)
}

main()
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
