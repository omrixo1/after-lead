/**
 * Migration des règles de résultats d’appel stockées : remplit les valeurs
 * vides héritées (« étape si échec » manquante, relance incohérente avec la
 * classe de l’issue) par les défauts de `normalizeCallOutcomeRules`, puis
 * persiste le JSON normalisé. Idempotent.
 *
 * Usage : npm run outcomes:backfill
 */
import { PrismaClient } from '@prisma/client'

import { normalizeCallOutcomeRules } from '../src/confirmation/call-outcome-rules'

const prisma = new PrismaClient()

async function main() {
  const rows = await prisma.tenantConfirmationSettings.findMany({
    select: { tenantId: true, callOutcomeRules: true },
  })
  let fixed = 0
  for (const row of rows) {
    if (!Array.isArray(row.callOutcomeRules) || row.callOutcomeRules.length === 0) continue
    const normalized = normalizeCallOutcomeRules(row.callOutcomeRules)
    if (JSON.stringify(normalized) !== JSON.stringify(row.callOutcomeRules)) {
      await prisma.tenantConfirmationSettings.update({
        where: { tenantId: row.tenantId },
        data: { callOutcomeRules: normalized as never },
      })
      fixed += 1
      console.log(`tenant ${row.tenantId} : règles migrées`)
    }
  }
  console.log(`Terminé : ${fixed}/${rows.length} tenant(s) corrigé(s).`)
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => void prisma.$disconnect())
