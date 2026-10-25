import { Injectable, Logger } from '@nestjs/common'

import { PrismaService } from '../prisma/prisma.service'
import type { SafeErrorCode } from '../common/safe-error-messages'

@Injectable()
export class AiErrorLogService {
  private readonly logger = new Logger(AiErrorLogService.name)

  constructor(private readonly prisma: PrismaService) {}

  async record(args: {
    requestId: string
    tenantId?: string | null
    userId?: string | null
    feature?: string
    code: SafeErrorCode | string
    message: string
    details?: string | null
  }) {
    try {
      await this.prisma.aiErrorEvent.create({
        data: {
          requestId: args.requestId,
          tenantId: args.tenantId ?? null,
          userId: args.userId ?? null,
          feature: args.feature ?? 'assistant',
          code: args.code,
          message: args.message.slice(0, 500),
          details: args.details?.slice(0, 4000) ?? null,
        },
      })
    } catch (err) {
      this.logger.warn(
        `Failed to persist AI error event: ${err instanceof Error ? err.message : String(err)}`,
      )
    }
  }

  async list(args: {
    limit?: number
    code?: string
    tenantId?: string
    sinceHours?: number
  }) {
    const take = Math.min(Math.max(args.limit ?? 50, 1), 200)
    const since = new Date(
      Date.now() - (args.sinceHours ?? 72) * 60 * 60 * 1000,
    )
    const rows = await this.prisma.aiErrorEvent.findMany({
      where: {
        createdAt: { gte: since },
        ...(args.code ? { code: args.code } : {}),
        ...(args.tenantId ? { tenantId: args.tenantId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take,
    })
    return rows
  }
}
