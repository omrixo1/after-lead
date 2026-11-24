/**
 * Seed démo WMS : tenant wms-demo, entrepôt, 20 emplacements, 10 produits,
 * couches FIFO à dates différentes, 5 commandes CONFIRMED, user préparateur.
 *
 * Usage: npm run seed:wms-demo -w erp-backend
 */
import {
  MembershipRole,
  OrderStatus,
  PrismaClient,
  ProductStatus,
  StockLayerSourceType,
  StockSourceMode,
  UserStatus,
  WarehouseKind,
} from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { WmsLocationService } from '../src/inventory/wms-location.service'
import { assertLocalDatabaseHost } from './lib/assert-test-db'

assertLocalDatabaseHost('seed-wms-demo')

const prisma = new PrismaClient()

const SLUG = 'wms-demo'
const OWNER_EMAIL = 'owner@wms-demo.test'
const PREP_EMAIL = 'prep@wms-demo.test'
const PASSWORD = 'WmsDemo!2026Aa'

async function main() {
  const passwordHash = await bcrypt.hash(PASSWORD, 12)
  const wmsLocations = new WmsLocationService(prisma as never)

  const tenant = await prisma.tenant.upsert({
    where: { slug: SLUG },
    update: { name: 'WMS Demo' },
    create: { name: 'WMS Demo', slug: SLUG },
  })

  const owner = await prisma.user.upsert({
    where: { email: OWNER_EMAIL },
    update: { passwordHash, status: UserStatus.ACTIVE, tenantId: tenant.id, fullName: 'WMS Owner' },
    create: {
      email: OWNER_EMAIL,
      passwordHash,
      status: UserStatus.ACTIVE,
      tenantId: tenant.id,
      fullName: 'WMS Owner',
    },
  })
  await prisma.membership.upsert({
    where: { userId_tenantId: { userId: owner.id, tenantId: tenant.id } },
    update: { role: MembershipRole.OWNER, disabledAt: null },
    create: { userId: owner.id, tenantId: tenant.id, role: MembershipRole.OWNER },
  })

  const prep = await prisma.user.upsert({
    where: { email: PREP_EMAIL },
    update: {
      passwordHash,
      status: UserStatus.ACTIVE,
      tenantId: tenant.id,
      fullName: 'WMS Préparateur',
    },
    create: {
      email: PREP_EMAIL,
      passwordHash,
      status: UserStatus.ACTIVE,
      tenantId: tenant.id,
      fullName: 'WMS Préparateur',
    },
  })
  await prisma.membership.upsert({
    where: { userId_tenantId: { userId: prep.id, tenantId: tenant.id } },
    update: { role: MembershipRole.PREPARATEUR, disabledAt: null },
    create: { userId: prep.id, tenantId: tenant.id, role: MembershipRole.PREPARATEUR },
  })

  let warehouse = await prisma.warehouse.findFirst({
    where: { tenantId: tenant.id, code: 'WMS-DEMO' },
  })
  if (!warehouse) {
    warehouse = await prisma.warehouse.create({
      data: {
        tenantId: tenant.id,
        name: 'Entrepôt WMS Demo',
        code: 'WMS-DEMO',
        kind: WarehouseKind.INTERNAL,
        isDefault: true,
        active: true,
        priority: 1,
        governorate: 'Tunis',
        city: 'Tunis',
        address: 'Zone industrielle démo',
      },
    })
  }

  await prisma.tenantInventorySettings.upsert({
    where: { tenantId: tenant.id },
    update: {
      wmsEnabled: true,
      wmsPackVerify: true,
      wmsWavePicking: true,
      wmsIssueRule: 'FIFO',
      stockSourceMode: StockSourceMode.AFTER_LEAD,
    },
    create: {
      tenantId: tenant.id,
      wmsEnabled: true,
      wmsPackVerify: true,
      wmsWavePicking: true,
      wmsIssueRule: 'FIFO',
      stockSourceMode: StockSourceMode.AFTER_LEAD,
    },
  })

  await wmsLocations.ensureDefaultLocation(tenant.id, warehouse.id)
  await wmsLocations.ensureReceivingLocation(tenant.id, warehouse.id)

  const storageZone = await prisma.warehouseZone.findUnique({
    where: { warehouseId_type: { warehouseId: warehouse.id, type: 'STORAGE' } },
  })
  if (!storageZone) throw new Error('STORAGE zone missing')

  const locationCodes: string[] = []
  let sort = 100
  for (let aisle of ['A', 'B']) {
    for (let rack = 1; rack <= 5; rack++) {
      for (let level = 1; level <= 2; level++) {
        const code = `${aisle}-${String(rack).padStart(2, '0')}-${level}`
        locationCodes.push(code)
        await prisma.warehouseLocation.upsert({
          where: { warehouseId_code: { warehouseId: warehouse.id, code } },
          create: {
            tenantId: tenant.id,
            warehouseId: warehouse.id,
            zoneId: storageZone.id,
            code,
            barcode: `LOC-${code.replace(/-/g, '')}`,
            pickable: true,
            active: true,
            sortOrder: sort++,
            isDefault: false,
          },
          update: { active: true, pickable: true },
        })
      }
    }
  }

  const locations = await prisma.warehouseLocation.findMany({
    where: { warehouseId: warehouse.id, code: { in: locationCodes } },
    orderBy: { sortOrder: 'asc' },
  })

  await prisma.warehouseStaff.deleteMany({ where: { tenantId: tenant.id, userId: prep.id } })
  await prisma.warehouseStaff.create({
    data: { tenantId: tenant.id, userId: prep.id, warehouseId: warehouse.id },
  })

  const products: Array<{ productId: string; variantId: string; barcode: string; title: string }> =
    []
  for (let i = 1; i <= 10; i++) {
    const barcode = `WMS${String(1000000000 + i)}`
    const title = `Produit WMS ${i}`
    let product = await prisma.product.findFirst({
      where: { tenantId: tenant.id, title },
      include: { variants: true },
    })
    if (!product) {
      product = await prisma.product.create({
        data: {
          tenantId: tenant.id,
          title,
          status: ProductStatus.ACTIVE,
          variants: {
            create: {
              tenantId: tenant.id,
              title: 'Default',
              sku: `WMS-SKU-${i}`,
              barcode,
              price: 19.9 + i,
            },
          },
        },
        include: { variants: true },
      })
    }
    const variant = product.variants[0]!
    await prisma.variant.update({
      where: { id: variant.id },
      data: { barcode, sku: `WMS-SKU-${i}` },
    })
    await prisma.variantBarcode.upsert({
      where: { tenantId_value: { tenantId: tenant.id, value: barcode } },
      create: { tenantId: tenant.id, variantId: variant.id, value: barcode, kind: 'EAN' },
      update: { variantId: variant.id, kind: 'EAN' },
    })
    await prisma.variantBarcode.upsert({
      where: { tenantId_value: { tenantId: tenant.id, value: `ALIAS-${i}` } },
      create: {
        tenantId: tenant.id,
        variantId: variant.id,
        value: `ALIAS-${i}`,
        kind: 'ALIAS',
      },
      update: { variantId: variant.id },
    })
    products.push({ productId: product.id, variantId: variant.id, barcode, title })
  }

  // Stock + layers with staggered receivedAt (FIFO demo)
  for (let i = 0; i < products.length; i++) {
    const p = products[i]!
    const loc = locations[i % locations.length]!
    const onHand = 20 + i
    await prisma.inventoryLevel.upsert({
      where: {
        variantId_locationId: { variantId: p.variantId, locationId: loc.id },
      },
      create: {
        variantId: p.variantId,
        warehouseId: warehouse.id,
        locationId: loc.id,
        onHand,
        reserved: 0,
      },
      update: { onHand, warehouseId: warehouse.id },
    })
    await prisma.stockLayer.deleteMany({
      where: { tenantId: tenant.id, variantId: p.variantId, locationId: loc.id },
    })
    const older = new Date()
    older.setDate(older.getDate() - (30 - i))
    const newer = new Date()
    newer.setDate(newer.getDate() - i)
    const half = Math.floor(onHand / 2)
    await prisma.stockLayer.createMany({
      data: [
        {
          tenantId: tenant.id,
          variantId: p.variantId,
          warehouseId: warehouse.id,
          locationId: loc.id,
          qtyReceived: half,
          qtyRemaining: half,
          receivedAt: older,
          sourceType: StockLayerSourceType.RECEPTION,
          sourceRef: 'seed-old',
        },
        {
          tenantId: tenant.id,
          variantId: p.variantId,
          warehouseId: warehouse.id,
          locationId: loc.id,
          qtyReceived: onHand - half,
          qtyRemaining: onHand - half,
          receivedAt: newer,
          sourceType: StockLayerSourceType.RECEPTION,
          sourceRef: 'seed-new',
        },
      ],
    })
  }

  // Putaway demo: some stock in RECV-IN
  const recv = await wmsLocations.ensureReceivingLocation(tenant.id, warehouse.id)
  const putawayProduct = products[0]!
  await prisma.inventoryLevel.upsert({
    where: {
      variantId_locationId: { variantId: putawayProduct.variantId, locationId: recv.id },
    },
    create: {
      variantId: putawayProduct.variantId,
      warehouseId: warehouse.id,
      locationId: recv.id,
      onHand: 8,
      reserved: 0,
    },
    update: { onHand: 8 },
  })
  await prisma.putawayTask.deleteMany({
    where: { tenantId: tenant.id, warehouseId: warehouse.id, status: { in: ['OPEN', 'IN_PROGRESS'] } },
  })
  await prisma.putawayTask.create({
    data: {
      tenantId: tenant.id,
      warehouseId: warehouse.id,
      status: 'OPEN',
      sourceType: 'seed',
      sourceRef: 'wms-demo',
      assignedUserId: prep.id,
      lines: {
        create: {
          variantId: putawayProduct.variantId,
          qtyExpected: 8,
          fromLocationId: recv.id,
          suggestedLocationId: locations[0]!.id,
        },
      },
    },
  })

  // 5 confirmed orders + pick tasks
  await prisma.pickTask.deleteMany({ where: { tenantId: tenant.id } })
  const orderIds: string[] = []
  for (let i = 1; i <= 5; i++) {
    const p = products[i - 1]!
    const loc = locations[(i - 1) % locations.length]!
    const qty = 2
    const externalNumber = `WMS-ORD-${i}`
    const existing = await prisma.order.findFirst({
      where: { tenantId: tenant.id, externalNumber },
    })
    const lines = [
      {
        title: p.title,
        quantity: qty,
        unitPrice: 19.9 + i,
        variantId: p.variantId,
        sku: `WMS-SKU-${i}`,
        barcode: p.barcode,
      },
    ]
    const order =
      existing ??
      (await prisma.order.create({
        data: {
          tenantId: tenant.id,
          source: 'manual',
          externalNumber,
          status: OrderStatus.CONFIRMED,
          confirmedAt: new Date(),
          customerName: `Client Demo ${i}`,
          customerPhone: `2000000${i}`,
          shippingCity: 'Tunis',
          shippingAddress: `Rue demo ${i}`,
          shippingGov: 'Tunis',
          currency: 'TND',
          total: (19.9 + i) * qty,
          warehouseId: warehouse.id,
          lines,
        },
      }))
    if (existing) {
      await prisma.order.update({
        where: { id: existing.id },
        data: {
          status: OrderStatus.PACKING,
          warehouseId: warehouse.id,
          lines,
        },
      })
    } else {
      await prisma.order.update({
        where: { id: order.id },
        data: { status: OrderStatus.PACKING },
      })
    }
    orderIds.push(order.id)

    // Reserve lightly on storage level
    const level = await prisma.inventoryLevel.findUnique({
      where: { variantId_locationId: { variantId: p.variantId, locationId: loc.id } },
    })
    if (level) {
      await prisma.inventoryLevel.update({
        where: { id: level.id },
        data: { reserved: Math.min(level.onHand, qty) },
      })
    }

    const oldest = await prisma.stockLayer.findFirst({
      where: { variantId: p.variantId, locationId: loc.id, qtyRemaining: { gt: 0 } },
      orderBy: { receivedAt: 'asc' },
    })
    await prisma.pickTask.create({
      data: {
        tenantId: tenant.id,
        warehouseId: warehouse.id,
        orderId: order.id,
        status: 'OPEN',
        assignedUserId: prep.id,
        lines: {
          create: {
            variantId: p.variantId,
            locationId: loc.id,
            qtyExpected: qty,
            sortOrder: i,
            oldestReceivedAt: oldest?.receivedAt ?? new Date(),
          },
        },
      },
    })
  }

  // Pack verification OPEN for first packing order (wrong-item demo ready)
  const packOrderId = orderIds[0]!
  await prisma.packVerification.deleteMany({ where: { tenantId: tenant.id, orderId: packOrderId } })
  const packProduct = products[0]!
  await prisma.packVerification.create({
    data: {
      tenantId: tenant.id,
      orderId: packOrderId,
      status: 'OPEN',
      actorUserId: prep.id,
      lines: {
        create: { variantId: packProduct.variantId, qtyExpected: 2, qtyScanned: 0 },
      },
    },
  })

  // eslint-disable-next-line no-console
  console.log(`
WMS demo ready
  tenant: ${SLUG}
  owner:  ${OWNER_EMAIL} / ${PASSWORD}
  prep:   ${PREP_EMAIL} / ${PASSWORD}
  warehouse: ${warehouse.name} (${warehouse.id})
  locations: ${locationCodes.length} (+ RECV-IN / STOCK-GENERAL)
  products: ${products.length}
  orders: ${orderIds.length} (PACKING + pick tasks)
  putaway: 1 open task
  pack: open on ${packOrderId}
`)
}

main()
  .then(async () => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e)
    await prisma.$disconnect()
    process.exit(1)
  })
