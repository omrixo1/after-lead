import { Injectable } from '@nestjs/common'
import type { CallMetaInput } from '@afterlead/shared'

import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class MobileCallMetaService {
  constructor(private readonly prisma: PrismaService) {}

  async attach(args: {
    tenantId: string
    userId: string
    meta: CallMetaInput
  }) {
    const row = await this.prisma.confirmationCallMeta.create({
      data: {
        tenantId: args.tenantId,
        orderId: args.meta.orderId,
        userId: args.userId,
        attemptId: args.meta.attemptId,
        startedAt: args.meta.startedAt ? new Date(args.meta.startedAt) : null,
        endedAt: args.meta.endedAt ? new Date(args.meta.endedAt) : null,
        durationMs: args.meta.durationMs,
        dialedNumberHash: args.meta.dialedNumberHash,
        outcome: args.meta.outcome,
      },
    })
    return { id: row.id, ok: true as const }
  }
}
