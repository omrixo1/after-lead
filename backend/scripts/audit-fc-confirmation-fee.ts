import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  const all = await prisma.fulfillmentConfig.findMany({
    select: {
      id: true,
      tenantId: true,
      fulfillmentCenterConfirmationMode: true,
      fcConfirmationFeeTnd: true,
    },
  })

  const modeCounts: Record<string, number> = {}
  for (const row of all) {
    const key = row.fulfillmentCenterConfirmationMode?.trim() || '(null)'
    modeCounts[key] = (modeCounts[key] ?? 0) + 1
  }

  const affected = all.filter(
    (row) =>
      row.fulfillmentCenterConfirmationMode === 'INTERNAL_TEAM' &&
      row.fcConfirmationFeeTnd != null &&
      Number(row.fcConfirmationFeeTnd) > 0,
  )

  console.log(
    JSON.stringify(
      {
        fulfillmentConfig: {
          totalRows: all.length,
          distinctModes: modeCounts,
          affectedCount: affected.length,
          affectedSample: affected.slice(0, 10).map((row) => ({
            id: row.id,
            tenantId: row.tenantId,
            mode: row.fulfillmentCenterConfirmationMode,
            fcConfirmationFeeTnd: row.fcConfirmationFeeTnd?.toString() ?? null,
          })),
        },
      },
      null,
      2,
    ),
  )

  const appRows = await prisma.appSettings.findMany({
    select: { fulfillmentCenterConfirmationMode: true },
  })
  const appModeCounts: Record<string, number> = {}
  for (const row of appRows) {
    const key = row.fulfillmentCenterConfirmationMode?.trim() || '(null)'
    appModeCounts[key] = (appModeCounts[key] ?? 0) + 1
  }
  console.log(
    JSON.stringify(
      {
        appSettings: {
          totalRows: appRows.length,
          distinctModes: appModeCounts,
        },
      },
      null,
      2,
    ),
  )
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
