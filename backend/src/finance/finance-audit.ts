import type { Prisma } from '@prisma/client'

import type { PrismaService } from '../prisma/prisma.service'

/** Écriture audit append-only pour toute mutation Finance. */
export async function auditFinanceWrite(
  prisma: PrismaService | Prisma.TransactionClient,
  args: {
    tenantId: string
    actorUserId?: string | null
    action: string
    entityType: string
    entityId: string
    metadata?: Prisma.InputJsonValue
  },
) {
  await prisma.auditLog.create({
    data: {
      tenantId: args.tenantId,
      actorUserId: args.actorUserId ?? undefined,
      action: args.action,
      entityType: args.entityType,
      entityId: args.entityId,
      description: args.action,
      metadata: args.metadata ?? undefined,
    },
  })
}
