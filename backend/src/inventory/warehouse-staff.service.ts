import { Injectable, NotFoundException } from '@nestjs/common'

import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class WarehouseStaffService {
  constructor(private readonly prisma: PrismaService) {}

  async listForUser(tenantId: string, userId: string) {
    return this.prisma.warehouseStaff.findMany({
      where: { tenantId, userId },
      include: { warehouse: { select: { id: true, name: true, code: true } } },
      orderBy: { createdAt: 'asc' },
    })
  }

  async listWarehouseIdsForUser(tenantId: string, userId: string) {
    const rows = await this.prisma.warehouseStaff.findMany({
      where: { tenantId, userId },
      select: { warehouseId: true },
    })
    return rows.map((r) => r.warehouseId)
  }

  async setForUser(tenantId: string, userId: string, warehouseIds: string[]) {
    const member = await this.prisma.membership.findFirst({
      where: { tenantId, userId },
    })
    if (!member) throw new NotFoundException(apiMessage('inventory.userNotInWorkspace'))

    const unique = [...new Set(warehouseIds)]
    if (unique.length) {
      const whs = await this.prisma.warehouse.findMany({
        where: { tenantId, id: { in: unique }, archivedAt: null },
        select: { id: true },
      })
      if (whs.length !== unique.length) {
        throw new NotFoundException(apiMessage('inventory.warehouseNotFound'))
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.warehouseStaff.deleteMany({ where: { tenantId, userId } })
      if (unique.length) {
        await tx.warehouseStaff.createMany({
          data: unique.map((warehouseId) => ({ tenantId, userId, warehouseId })),
          skipDuplicates: true,
        })
      }
    })
    return this.listForUser(tenantId, userId)
  }
}
