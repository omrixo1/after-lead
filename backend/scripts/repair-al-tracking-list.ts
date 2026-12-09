/**
 * Read-only: list orders on a manifest whose carrier is an API carrier
 * but tracking is empty or an After Lead AL… number (vea + wms-demo-test).
 *
 *   npx ts-node --transpile-only scripts/repair-al-tracking-list.ts
 */
process.env.DISABLE_BACKGROUND_JOBS = 'true'
process.env.SCHEMA_DRIFT_CHECK = '0'
import 'dotenv/config'
import { PrismaClient } from '@prisma/client'

const p = new PrismaClient()
const SLUGS = ['vea', 'wms-demo-test'] as const

async function main() {
  const tenants = await p.tenant.findMany({
    where: { slug: { in: [...SLUGS] } },
    select: { id: true, slug: true },
  })
  const rows: Array<{
    tenant: string
    orderId: string
    externalNumber: string | null
    status: string
    carrier: string | null
    carrierKey: string | null
    trackingNumber: string | null
    carrierRef: string | null
    manifestCode: string | null
    manifestStatus: string | null
    validatedAt: Date | null
    shipmentLastError: string | null
  }> = []

  for (const t of tenants) {
    const items = await p.shippingManifestItem.findMany({
      where: { manifest: { tenantId: t.id } },
      select: {
        order: {
          select: {
            id: true,
            externalNumber: true,
            status: true,
            carrier: true,
            trackingNumber: true,
            carrierRef: true,
            shipmentLastError: true,
            carrierAccountId: true,
            assignedCarrierAccountId: true,
            carrierAccount: { select: { carrierKey: true, name: true } },
          },
        },
        manifest: {
          select: {
            code: true,
            status: true,
            validatedAt: true,
            carrierAccount: { select: { carrierKey: true, name: true } },
          },
        },
      },
    })
    const assignedIds = [
      ...new Set(
        items
          .map((it) => it.order?.assignedCarrierAccountId)
          .filter((id): id is string => Boolean(id)),
      ),
    ]
    const assignedById = new Map(
      (
        await p.carrierAccount.findMany({
          where: { id: { in: assignedIds } },
          select: { id: true, carrierKey: true, name: true },
        })
      ).map((a) => [a.id, a]),
    )
    for (const it of items) {
      const o = it.order
      if (!o) continue
      const assigned = o.assignedCarrierAccountId ? assignedById.get(o.assignedCarrierAccountId) : undefined
      const carrierKey =
        o.carrierAccount?.carrierKey ??
        it.manifest.carrierAccount?.carrierKey ??
        assigned?.carrierKey ??
        o.carrier
      if (!carrierKey || carrierKey === 'none' || carrierKey === 'internal' || carrierKey === 'own') continue
      // API carriers only (intigo, shipper, sandbox "test", …)
      const tracking = o.trackingNumber?.trim() ?? ''
      const isAl = /^AL/i.test(tracking)
      const empty = !tracking
      if (!isAl && !empty) continue
      rows.push({
        tenant: t.slug,
        orderId: o.id,
        externalNumber: o.externalNumber,
        status: o.status,
        carrier: o.carrier,
        carrierKey,
        trackingNumber: o.trackingNumber,
        carrierRef: o.carrierRef,
        manifestCode: it.manifest.code,
        manifestStatus: it.manifest.status,
        validatedAt: it.manifest.validatedAt,
        shipmentLastError: o.shipmentLastError,
      })
    }
  }

  console.log(JSON.stringify({ count: rows.length, rows }, null, 2))
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => p.$disconnect())
