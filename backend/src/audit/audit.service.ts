import { ForbiddenException, Injectable, Logger } from '@nestjs/common'
import type { Prisma } from '@prisma/client'

import { requireTenantId } from '../common/require-tenant.util'
import { PrismaService } from '../prisma/prisma.service'

function parseYmdBoundary(ymd: string, endOfDay: boolean): Date | null {
  const t = ymd.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return null
  const [y, month, day] = t.split('-').map((x) => Number.parseInt(x, 10))
  if (!Number.isFinite(y) || !Number.isFinite(month) || !Number.isFinite(day)) return null
  if (endOfDay) return new Date(y, month - 1, day, 23, 59, 59, 999)
  return new Date(y, month - 1, day, 0, 0, 0, 0)
}

export type AuditLogInput = {
  tenantId?: string | null
  userId?: string | null
  userEmail?: string | null
  action: string
  description: string
  method: string
  path: string
  entityType?: string | null
  entityId?: string | null
  metadata?: unknown
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name)

  constructor(private readonly prisma: PrismaService) {}

  async log(input: AuditLogInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          tenantId: input.tenantId?.trim() || null,
          userId: input.userId ?? null,
          userEmail: input.userEmail ?? null,
          action: input.action,
          description: input.description.slice(0, 500),
          method: input.method,
          path: input.path.slice(0, 300),
          entityType: input.entityType ?? null,
          entityId: input.entityId ?? null,
          metadata:
            input.metadata === undefined ? undefined : (input.metadata as any),
        },
      })
    } catch (error) {
      this.logger.error(
        `Failed to persist audit log (${input.action})`,
        error instanceof Error ? error.stack : String(error),
      )
    }
  }

  async listLogs(params: {
    tenantId: string
    limit: number
    offset: number
    userId?: string
    q?: string
    method?: string
    entityType?: string
    dateFrom?: string
    dateTo?: string
  }) {
    const tenantId = requireTenantId(params.tenantId)

    const scopeParts: Prisma.AuditLogWhereInput[] = [{ tenantId }]
    if (params.userId?.trim()) {
      const uid = params.userId.trim()
      const inTenant = await this.prisma.user.findFirst({
        where: { id: uid, tenantId },
        select: { id: true },
      })
      if (!inTenant) {
        throw new ForbiddenException('Utilisateur hors de votre organisation.')
      }
      scopeParts.push({ userId: uid })
    }

    const filterParts: Prisma.AuditLogWhereInput[] = []

    const methodUpper = params.method?.trim().toUpperCase()
    if (
      methodUpper &&
      (methodUpper === 'POST' ||
        methodUpper === 'PATCH' ||
        methodUpper === 'PUT' ||
        methodUpper === 'DELETE')
    ) {
      filterParts.push({ method: methodUpper })
    }

    const et = params.entityType?.trim()
    if (et === '__null__') {
      filterParts.push({ entityType: null })
    } else if (et && et !== '' && et !== 'all') {
      filterParts.push({ entityType: et })
    }

    const q = params.q?.trim()
    if (q) {
      filterParts.push({
        OR: [
          { description: { contains: q, mode: 'insensitive' } },
          { path: { contains: q, mode: 'insensitive' } },
          { userEmail: { contains: q, mode: 'insensitive' } },
          { action: { contains: q, mode: 'insensitive' } },
        ],
      })
    }

    const fromD = params.dateFrom?.trim()
      ? parseYmdBoundary(params.dateFrom.trim(), false)
      : null
    const toD = params.dateTo?.trim() ? parseYmdBoundary(params.dateTo.trim(), true) : null
    if (fromD || toD) {
      filterParts.push({
        createdAt: {
          ...(fromD ? { gte: fromD } : {}),
          ...(toD ? { lte: toD } : {}),
        },
      })
    }

    const parts = [...scopeParts, ...filterParts]
    const where: Prisma.AuditLogWhereInput = parts.length > 0 ? { AND: parts } : {}

    const select = {
      id: true,
      userId: true,
      userEmail: true,
      action: true,
      description: true,
      method: true,
      path: true,
      entityType: true,
      entityId: true,
      metadata: true,
      createdAt: true,
    } as const

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: params.limit,
        skip: params.offset,
        select,
      }),
    ])

    const userIds = [...new Set(rows.map((r) => r.userId).filter((id): id is string => Boolean(id)))]
    const users =
      userIds.length === 0
        ? []
        : await this.prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, fullName: true },
          })
    const fullNameByUserId = new Map(users.map((u) => [u.id, u.fullName]))

    return {
      total,
      items: rows.map((r) => ({
        ...r,
        userFullName: r.userId ? fullNameByUserId.get(r.userId) ?? null : null,
        createdAt: r.createdAt.toISOString(),
      })),
    }
  }
}
