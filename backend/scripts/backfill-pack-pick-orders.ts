import 'dotenv/config'

import type { FulfillmentType, PackStatus } from '@prisma/client'
import { PrismaClient } from '@prisma/client'

import { resolvePackPickFulfillmentTypeForOrder } from '../src/shopify/resolve-execution-fulfillment-type'

const prisma = new PrismaClient()

const TARGET_STATUSES = ['CONFIRMED', 'SHIPPED'] as const

type BackfillOptions = {
  dryRun: boolean
  limit: number | null
}

function parseArgs(): BackfillOptions {
  const args = new Set(process.argv.slice(2))
  const limitArg = process.argv.find((a) => a.startsWith('--limit='))
  const parsedLimit = limitArg ? Number.parseInt(limitArg.split('=')[1] ?? '', 10) : NaN
  return {
    dryRun: args.has('--dry-run'),
    limit: Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : null,
  }
}

function packStatusForOrder(status: string): PackStatus {
  return status === 'SHIPPED' ? 'DELIVERED' : 'PENDING_PACK'
}

async function main() {
  const options = parseArgs()
  console.log(
    `Backfill PackPickOrder (dryRun=${options.dryRun}${options.limit ? `, limit=${options.limit}` : ''})`,
  )

  const rows = await prisma.universalOrder.findMany({
    where: {
      status: { in: [...TARGET_STATUSES] },
      packPickOrder: null,
    },
    select: {
      id: true,
      tenantId: true,
      status: true,
      warehouseId: true,
      firstSeenAt: true,
      executionFulfillmentType: true,
      fulfillmentActiveModesSnapshot: true,
      fulfillmentConfig: { select: { type: true } },
    },
    orderBy: { firstSeenAt: 'asc' },
    take: options.limit ?? undefined,
  })

  let created = 0
  let skipped = 0
  let errors = 0

  for (const order of rows) {
    const fulfillmentType = resolvePackPickFulfillmentTypeForOrder(order)
    if (
      !order.tenantId ||
      !fulfillmentType ||
      (fulfillmentType !== 'LIVRAISON_INTERNE' && fulfillmentType !== 'LIVRAISON_EXTERNE')
    ) {
      skipped += 1
      console.warn(
        `[skip] order=${order.id} tenant=${order.tenantId ?? 'null'} status=${order.status} type=${fulfillmentType ?? 'null'} modes=${JSON.stringify(order.fulfillmentActiveModesSnapshot ?? [])}`,
      )
      continue
    }

    const packStatus = packStatusForOrder(order.status)
    const backdatedAt = order.firstSeenAt ?? new Date()
    const deliveredAt = packStatus === 'DELIVERED' ? backdatedAt : null
    const packedAt = packStatus === 'DELIVERED' ? backdatedAt : null

    if (options.dryRun) {
      console.log(
        `[dry-run] Would create PackPickOrder for order ${order.id} tenant ${order.tenantId} type ${fulfillmentType} status ${packStatus}`,
      )
      created += 1
      continue
    }

    try {
      await prisma.packPickOrder.create({
        data: {
          tenantId: order.tenantId,
          universalOrderId: order.id,
          fulfillmentType: fulfillmentType as FulfillmentType,
          warehouseId: order.warehouseId,
          status: packStatus,
          createdAt: backdatedAt,
          updatedAt: backdatedAt,
          ...(deliveredAt ? { deliveredAt, packedAt } : {}),
          ...(packStatus === 'DELIVERED'
            ? {
                deliveryNotes:
                  'Rétroactif : backfill PackPickOrder pour commande déjà expédiée/livrée.',
              }
            : {}),
        },
      })
      console.log(
        `Created PackPickOrder for order ${order.id} tenant ${order.tenantId} type ${fulfillmentType}`,
      )
      created += 1
    } catch (err) {
      errors += 1
      console.error(
        `[error] order=${order.id} tenant=${order.tenantId}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      )
    }
  }

  console.log(
    `Backfill complete: ${created} created, ${skipped} skipped, ${errors} errors`,
  )
  if (options.dryRun) {
    console.log('Dry run complete. Re-run without --dry-run to persist.')
  }
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
