import type { Prisma, PrismaClient } from '@prisma/client'

/**
 * Nettoyage tests : contourne le trigger append-only (DELETE interdit en prod).
 * Uniquement pour afterAll e2e / specs.
 */
export async function forceDeleteAuditLogs(
  prisma: PrismaClient,
  where: Prisma.AuditLogWhereInput,
) {
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "AuditLog" DISABLE TRIGGER audit_log_no_delete`,
  )
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "AuditLog" DISABLE TRIGGER audit_log_no_update`,
  )
  try {
    await prisma.auditLog.deleteMany({ where })
  } finally {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "AuditLog" ENABLE TRIGGER audit_log_no_update`,
    )
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "AuditLog" ENABLE TRIGGER audit_log_no_delete`,
    )
  }
}
