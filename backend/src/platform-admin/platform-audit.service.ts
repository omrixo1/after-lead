import { Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import type { Request } from 'express'

import { getClientIp } from '../common/http/client-ip.util'
import { PrismaService } from '../prisma/prisma.service'

export type AuditWrite = {
  actorUserId: string | null
  action: string
  tenantId?: string | null
  targetType?: string | null
  targetId?: string | null
  metadata?: Prisma.InputJsonValue
  ip?: string | null
  userAgent?: string | null
  description?: string
}

export function auditMetaFromRequest(req: Request): { ip: string | null; userAgent: string | null } {
  const ip = getClientIp(req)?.slice(0, 128) ?? null
  const raw = req.headers['user-agent']
  const userAgent = typeof raw === 'string' ? raw.slice(0, 512) : null
  return { ip, userAgent }
}

/** Écritures uniquement. Le journal n’est jamais modifié ni supprimé. */
@Injectable()
export class PlatformAuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: AuditWrite): Promise<void> {
    const occurredAt = new Date()
    await this.prisma.auditLog.create({
      data: {
        actorUserId: input.actorUserId,
        userId: input.actorUserId,
        tenantId: input.tenantId ?? null,
        action: input.action,
        description: input.description ?? input.action,
        targetType: input.targetType ?? null,
        targetId: input.targetId ?? null,
        entityType: input.targetType ?? null,
        entityId: input.targetId ?? null,
        metadata: input.metadata ?? {},
        ip: input.ip ?? null,
        userAgent: input.userAgent ?? null,
        actorType: input.tenantId ? 'PLATFORM_STAFF' : 'USER',
        occurredAt,
        createdAt: occurredAt,
        category: input.action.startsWith('auth') ? 'auth' : 'users',
        result: 'SUCCESS',
        summaryKey: `activity.action.${input.action}`,
      },
    })
  }

  async list(query: {
    actorUserId?: string
    action?: string
    from?: string
    to?: string
    page?: number
    pageSize?: number
  }) {
    const page = query.page ?? 1
    const pageSize = query.pageSize ?? 25
    const createdAt: Prisma.DateTimeFilter = {}
    if (query.from) createdAt.gte = new Date(query.from)
    if (query.to) createdAt.lte = new Date(query.to)

    const where: Prisma.AuditLogWhereInput = {
      ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.from || query.to ? { createdAt } : {}),
    }

    const [total, rows] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          actorUserId: true,
          action: true,
          targetType: true,
          targetId: true,
          metadata: true,
          ip: true,
          userAgent: true,
          createdAt: true,
          actor: { select: { email: true, fullName: true } },
        },
      }),
    ])

    return { items: rows, page, pageSize, total }
  }
}
