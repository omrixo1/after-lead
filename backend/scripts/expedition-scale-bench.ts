/**
 * Expédition scale bench on tenant `vea` ONLY (tagged #SCALE-* / note scale-seed).
 *
 * Usage (from backend/, with local .env pointing at Supabase — allowlisted test tenant):
 *   CONFIRM=SCALE_VEA npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/expedition-scale-bench.ts seed
 *   CONFIRM=SCALE_VEA npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/expedition-scale-bench.ts measure
 *   CONFIRM=SCALE_VEA npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/expedition-scale-bench.ts cleanup
 *
 * Never touches any tenant other than vea. Never runs without CONFIRM=SCALE_VEA.
 */
import {
  OrderStatus,
  PrismaClient,
  ShipmentLotStatus,
  ShippingManifestStatus,
} from '@prisma/client'

const SLUG = 'vea'
const NOTE = 'scale-seed'
const PREFIX = '#SCALE-'
const TARGET_ORDERS = 5000
const BIG_LOT = 1200
const LIVREURS = 3

function requireConfirm() {
  if (process.env.CONFIRM !== 'SCALE_VEA') {
    throw new Error('Refuse: set CONFIRM=SCALE_VEA to run expedition-scale-bench on vea only.')
  }
}

async function resolveVea(prisma: PrismaClient) {
  const tenant = await prisma.tenant.findFirst({ where: { slug: SLUG }, select: { id: true, slug: true } })
  if (!tenant || tenant.slug !== SLUG) throw new Error('Tenant vea not found')
  return tenant
}

async function cleanup(prisma: PrismaClient, tenantId: string) {
  const orders = await prisma.order.findMany({
    where: {
      tenantId,
      OR: [{ externalNumber: { startsWith: PREFIX } }, { internalNote: NOTE }],
    },
    select: { id: true, lotId: true },
  })
  const orderIds = orders.map((o) => o.id)
  const lotIds = [...new Set(orders.map((o) => o.lotId).filter(Boolean))] as string[]
  console.log(`cleanup vea: ${orderIds.length} orders, ${lotIds.length} lots`)
  if (orderIds.length) {
    await prisma.shippingManifestItem.deleteMany({ where: { orderId: { in: orderIds } } })
    await prisma.shipmentScanBatchItem.deleteMany({ where: { orderId: { in: orderIds } } })
    await prisma.wmsPrepackAllocation.deleteMany({ where: { tenantId, orderId: { in: orderIds } } })
    await prisma.order.deleteMany({ where: { tenantId, id: { in: orderIds } } })
  }
  if (lotIds.length) {
    const lots = await prisma.shipmentLot.findMany({
      where: { tenantId, id: { in: lotIds } },
      select: { id: true, manifestId: true },
    })
    const manifestIds = lots.map((l) => l.manifestId).filter(Boolean) as string[]
    await prisma.shipmentLot.updateMany({
      where: { tenantId, id: { in: lotIds } },
      data: { manifestId: null },
    })
    await prisma.shipmentLot.deleteMany({ where: { tenantId, id: { in: lotIds } } })
    if (manifestIds.length) {
      await prisma.shippingManifestItem.deleteMany({ where: { manifestId: { in: manifestIds } } })
      await prisma.shippingManifest.deleteMany({ where: { tenantId, id: { in: manifestIds } } })
    }
  }
  console.log('cleanup done')
}

async function seed(prisma: PrismaClient, tenantId: string) {
  await cleanup(prisma, tenantId)

  const carriers = await prisma.carrierAccount.findMany({
    where: { tenantId, active: true },
    take: LIVREURS,
    orderBy: { createdAt: 'asc' },
    select: { id: true, name: true },
  })
  if (carriers.length < LIVREURS) {
    throw new Error(`Need ≥${LIVREURS} carrier accounts on vea (found ${carriers.length})`)
  }

  const warehouse = await prisma.warehouse.findFirst({
    where: { tenantId, archivedAt: null },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  })
  if (!warehouse) throw new Error('No warehouse on vea')

  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis' }).format(new Date())
  const lots = []
  for (let i = 0; i < LIVREURS; i++) {
    const carrier = carriers[i]!
    const ref = `MAN-${day.replace(/-/g, '')}-SCALE${i + 1}`
    const manifest = await prisma.shippingManifest.create({
      data: {
        tenantId,
        code: ref,
        status: ShippingManifestStatus.OPEN,
        carrierAccountId: carrier.id,
        warehouseId: warehouse.id,
      },
      select: { id: true },
    })
    const lot = await prisma.shipmentLot.create({
      data: {
        tenantId,
        ref,
        status: ShipmentLotStatus.OPEN,
        carrierAccountId: carrier.id,
        warehouseId: warehouse.id,
        manifestId: manifest.id,
      },
      select: { id: true, ref: true, carrierAccountId: true, manifestId: true },
    })
    lots.push(lot)
  }

  const bigLot = lots[0]!
  const perOther = Math.floor((TARGET_ORDERS - BIG_LOT) / (LIVREURS - 1))
  const counts = [BIG_LOT, perOther, TARGET_ORDERS - BIG_LOT - perOther]
  console.log(`seeding ${TARGET_ORDERS} #SCALE-* on vea across ${LIVREURS} lots`, counts)

  let seq = 0
  for (let li = 0; li < lots.length; li++) {
    const lot = lots[li]!
    const n = counts[li]!
    const batch = 100
    for (let offset = 0; offset < n; offset += batch) {
      const size = Math.min(batch, n - offset)
      const rows = Array.from({ length: size }, (_, i) => {
        const idx = seq + i
        return {
          tenantId,
          warehouseId: warehouse.id,
          source: 'manual',
          status: OrderStatus.READY_TO_SHIP,
          externalNumber: `${PREFIX}${String(idx).padStart(5, '0')}`,
          customerName: `Scale ${idx}`,
          customerPhone: `2${String(1000000 + idx).slice(0, 7)}`,
          shippingGov: idx % 2 === 0 ? 'Tunis' : 'Sfax',
          shippingCity: 'Centre',
          shippingAddress: '1 rue scale',
          total: 39.92,
          shippingFee: 7,
          currency: 'TND',
          cancelled: false,
          lines: [{ title: 'Scale item', quantity: 1, unitPrice: 32.92 }],
          labelPrintedAt: new Date(),
          shipmentSyncedAt: new Date(),
          trackingNumber: `TRK-SCALE-${idx}`,
          assignedCarrierAccountId: lot.carrierAccountId,
          lotId: lot.id,
          internalNote: NOTE,
        }
      })
      await prisma.order.createMany({ data: rows })
      const created = await prisma.order.findMany({
        where: {
          tenantId,
          externalNumber: { in: rows.map((r) => r.externalNumber) },
        },
        select: { id: true },
      })
      if (lot.manifestId && created.length) {
        await prisma.shippingManifestItem.createMany({
          data: created.map((o) => ({ manifestId: lot.manifestId!, orderId: o.id })),
          skipDuplicates: true,
        })
      }
      seq += size
      process.stdout.write('.')
    }
  }
  console.log(`\nseeded ${seq} orders; big lot ${bigLot.ref}=${BIG_LOT}`)
}

async function measure(prisma: PrismaClient, tenantId: string) {
  const t0 = Date.now()
  const lots = await prisma.shipmentLot.findMany({
    where: { tenantId, ref: { contains: 'SCALE' }, status: { in: [ShipmentLotStatus.OPEN, ShipmentLotStatus.CLOSED] } },
    take: 200,
    select: { id: true },
  })
  const lotIds = lots.map((l) => l.id)
  const tLots = Date.now()
  const counts = lotIds.length
    ? await prisma.order.groupBy({
        by: ['lotId', 'currency'],
        where: { tenantId, lotId: { in: lotIds }, cancelled: false },
        _count: { _all: true },
        _sum: { total: true },
      })
    : []
  const tAgg = Date.now()
  const big = await prisma.shipmentLot.findFirst({
    where: { tenantId, ref: { contains: 'SCALE1' } },
    select: { id: true },
  })
  const parcels =
    big &&
    (await prisma.order.findMany({
      where: { tenantId, lotId: big.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 100,
      select: { id: true, externalNumber: true, customerName: true, total: true, status: true },
    }))
  const tParcels = Date.now()
  const scanHit = await prisma.order.findFirst({
    where: { tenantId, trackingNumber: { startsWith: 'TRK-SCALE-' } },
    select: { id: true, trackingNumber: true, status: true },
  })
  const tScan = Date.now()

  console.log(
    JSON.stringify(
      {
        lotsMs: tLots - t0,
        aggregateMs: tAgg - tLots,
        pageLikeMs: tAgg - t0,
        parcelsPageMs: tParcels - tAgg,
        scanLookupMs: tScan - tParcels,
        lotCount: lotIds.length,
        aggRows: counts.length,
        parcelSample: parcels ? parcels.length : 0,
        scanHit: Boolean(scanHit),
        targets: { pageLt1s: tAgg - t0 < 1000, parcelsLt500ms: tParcels - tAgg < 500, scanLt150ms: tScan - tParcels < 150 },
      },
      null,
      2,
    ),
  )
}

async function main() {
  requireConfirm()
  const cmd = process.argv[2] || 'seed'
  const prisma = new PrismaClient()
  try {
    const tenant = await resolveVea(prisma)
    if (cmd === 'seed') await seed(prisma, tenant.id)
    else if (cmd === 'measure') await measure(prisma, tenant.id)
    else if (cmd === 'cleanup') await cleanup(prisma, tenant.id)
    else if (cmd === 'bench') {
      await seed(prisma, tenant.id)
      await measure(prisma, tenant.id)
      await cleanup(prisma, tenant.id)
    } else throw new Error(`Unknown cmd ${cmd}`)
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
