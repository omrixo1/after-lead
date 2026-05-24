import { Prisma } from '@prisma/client'

import { normalizeMoneyAmount } from './money.util'
import type { PrismaService } from '../prisma/prisma.service'

/** Re-normalise les montants dual-devise pour les commandes d'un tenant (post-sync / rattrapage). */
export async function backfillTenantOrderCurrencies(
  prisma: PrismaService,
  tenantId: string,
  usdToTndRate: number,
): Promise<number> {
  if (usdToTndRate <= 0) return 0

  const rows = await prisma.universalOrder.findMany({
    where: {
      tenantId,
      OR: [{ amountUsd: null }, { amountTnd: null }],
    },
    select: { id: true, totalPrice: true, currency: true },
    take: 10_000,
  })

  if (rows.length === 0) return 0

  let updated = 0
  for (const row of rows) {
    const normalized = normalizeMoneyAmount(row.totalPrice, row.currency, usdToTndRate)
    await prisma.universalOrder.update({
      where: { id: row.id },
      data: {
        amountUsd: normalized.amountUsd,
        amountTnd: normalized.amountTnd,
        fxRateUsed: normalized.fxRateUsed,
      },
    })
    updated += 1
  }

  return updated
}

/** Commandes cohorte sans montants normalisés pour leur devise source. */
export async function countCohortCurrencyNormalizationGaps(
  prisma: PrismaService,
  args: { tenantId: string; from: Date; to: Date; channelIntegrationId?: string },
): Promise<number> {
  const cid = args.channelIntegrationId?.trim() || null
  const rows = await prisma.$queryRaw<Array<{ cnt: unknown }>>(
    Prisma.sql`
      SELECT COUNT(*)::int AS cnt
      FROM "UniversalOrder"
      WHERE "tenantId" = ${args.tenantId}
        AND "firstSeenAt" >= ${args.from}
        AND "firstSeenAt" <= ${args.to}
        AND (${cid}::text IS NULL OR "channelIntegrationId" = ${cid})
        AND (
          (UPPER("currency") = 'TND' AND "amountTnd" IS NULL)
          OR (UPPER("currency") = 'USD' AND "amountUsd" IS NULL)
          OR (
            UPPER("currency") NOT IN ('TND', 'USD')
            AND ("amountUsd" IS NULL OR "amountTnd" IS NULL)
          )
        )
    `,
  )
  return Number(rows[0]?.cnt ?? 0)
}
