import { Injectable } from '@nestjs/common'

import { PrismaService } from '../prisma/prisma.service'

import { tenantErpUserWhere } from './admin-user-scope'

@Injectable()
export class AdminOverviewService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview() {
    const [tenants, userCount, superAdminCount, recentUsers] = await Promise.all([
      this.prisma.tenant.findMany({
        select: { id: true, name: true, slug: true, createdAt: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.user.count({ where: tenantErpUserWhere }),
      this.prisma.user.count({
        where: { isSuperAdmin: true, tenantId: null },
      }),
      this.prisma.user.findMany({
        where: tenantErpUserWhere,
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: {
          id: true,
          email: true,
          fullName: true,
          isSuperAdmin: true,
          createdAt: true,
          tenant: { select: { id: true, name: true, slug: true } },
        },
      }),
    ])

    return {
      tenantCount: tenants.length,
      userCount,
      superAdminCount,
      tenants: tenants.map((t) => ({
        id: t.id,
        name: t.name,
        slug: t.slug,
        createdAt: t.createdAt.toISOString(),
      })),
      recentUsers: recentUsers.map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        isSuperAdmin: u.isSuperAdmin,
        tenant: u.tenant,
        createdAt: u.createdAt.toISOString(),
      })),
    }
  }
}
