import { Prisma } from '@prisma/client'

import type { ReportingCurrency } from '../currency/money.util'
import type { PrismaService } from '../prisma/prisma.service'

function moneySqlExpr(reporting: ReportingCurrency): Prisma.Sql {
  if (reporting === 'USD') {
    return Prisma.sql`COALESCE("amountUsd", CASE WHEN UPPER("currency") = 'USD' THEN "totalPrice" END)`
  }
  return Prisma.sql`COALESCE("amountTnd", CASE WHEN UPPER("currency") = 'TND' THEN "totalPrice" END)`
}

export async function sumOrderMoney(
  prisma: PrismaService,
  args: {
    tenantId: string
    from: Date
    to: Date
    channelIntegrationId?: string
    status?: string | string[]
    reporting: ReportingCurrency
  },
): Promise<number> {
  const cid = args.channelIntegrationId?.trim() || null
  const expr = moneySqlExpr(args.reporting)
  const statuses = args.status
    ? Array.isArray(args.status)
      ? args.status
      : [args.status]
    : null

  const rows = await prisma.$queryRaw<Array<{ total: unknown }>>(
    Prisma.sql`
      SELECT COALESCE(SUM(${expr}), 0)::float AS total
      FROM "UniversalOrder"
      WHERE "tenantId" = ${args.tenantId}
        AND "firstSeenAt" >= ${args.from}
        AND "firstSeenAt" <= ${args.to}
        AND (${cid}::text IS NULL OR "channelIntegrationId" = ${cid})
        AND (
          ${statuses === null ? Prisma.sql`TRUE` : Prisma.sql`status::text = ANY(${statuses})`}
        )
    `,
  )
  const n = Number(rows[0]?.total ?? 0)
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0
}

export async function countUnconvertedOrders(
  prisma: PrismaService,
  args: {
    tenantId: string
    from: Date
    to: Date
    channelIntegrationId?: string
    reporting: ReportingCurrency
  },
): Promise<number> {
  const cid = args.channelIntegrationId?.trim() || null
  const missingField = args.reporting === 'USD' ? Prisma.sql`"amountUsd" IS NULL` : Prisma.sql`"amountTnd" IS NULL`
  const foreignCur = args.reporting === 'USD' ? Prisma.sql`UPPER("currency") <> 'USD'` : Prisma.sql`UPPER("currency") <> 'TND'`

  const rows = await prisma.$queryRaw<Array<{ cnt: unknown }>>(
    Prisma.sql`
      SELECT COUNT(*)::int AS cnt
      FROM "UniversalOrder"
      WHERE "tenantId" = ${args.tenantId}
        AND "firstSeenAt" >= ${args.from}
        AND "firstSeenAt" <= ${args.to}
        AND (${cid}::text IS NULL OR "channelIntegrationId" = ${cid})
        AND ${missingField}
        AND ${foreignCur}
    `,
  )
  return Number(rows[0]?.cnt ?? 0)
}

export async function sumMetaSpend(
  prisma: PrismaService,
  args: {
    tenantId: string
    from: Date
    to: Date
    reporting: ReportingCurrency
    /** Fenêtre cohorte commandes (firstSeenAt) — les dates Meta sont bornées identiquement. */
    cohortFrom: Date
    cohortTo: Date
  },
): Promise<number> {
  const field = args.reporting === 'USD' ? 'spendUsd' : 'spendTnd'
  const rows = await prisma.$queryRaw<Array<{ total: unknown }>>(
    Prisma.sql`
      SELECT COALESCE(SUM(
        CASE
          WHEN ${field === 'spendUsd' ? Prisma.sql`"spendUsd"` : Prisma.sql`"spendTnd"`} > 0
            THEN ${field === 'spendUsd' ? Prisma.sql`"spendUsd"` : Prisma.sql`"spendTnd"`}
          WHEN UPPER("currency") = ${args.reporting} THEN "spend"
          ELSE 0
        END
      ), 0)::float AS total
      FROM "MetaDailyMetric"
      WHERE "tenantId" = ${args.tenantId}
        AND "level" = 'ACCOUNT'
        AND "date" >= ${args.cohortFrom}::date
        AND "date" <= ${args.cohortTo}::date
    `,
  )
  const n = Number(rows[0]?.total ?? 0)
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0
}

export function cogsInReporting(cogsTnd: number, reporting: ReportingCurrency, fxRate: number): number {
  if (reporting === 'TND') return cogsTnd
  if (fxRate <= 0) return 0
  return Math.round((cogsTnd / fxRate) * 1000) / 1000
}
