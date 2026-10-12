import { Injectable } from '@nestjs/common'

import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class PlatformDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async summary() {
    const startOfDay = new Date()
    startOfDay.setHours(0, 0, 0, 0)

    const [
      tenantsCount,
      connectionsGrouped,
      ordersToday,
      deadWebhooks,
      recentErrors,
    ] = await Promise.all([
      this.prisma.tenant.count(),
      this.prisma.appConnection.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.order.count({
        where: { createdAt: { gte: startOfDay } },
      }),
      this.prisma.webhookReceipt.count({
        where: { status: 'DEAD' },
      }),
      this.prisma.appConnection.findMany({
        where: { lastError: { not: null } },
        orderBy: { updatedAt: 'desc' },
        take: 10,
        select: {
          id: true,
          name: true,
          provider: true,
          status: true,
          lastError: true,
          externalAccountId: true,
          updatedAt: true,
          tenant: { select: { id: true, name: true, slug: true } },
        },
      }),
    ])

    const connectionsByStatus: Record<string, number> = {}
    for (const row of connectionsGrouped) {
      connectionsByStatus[row.status] = row._count._all
    }

    return {
      tenantsCount,
      connectionsByStatus,
      ordersToday,
      deadWebhooks,
      recentErrors,
    }
  }
}
