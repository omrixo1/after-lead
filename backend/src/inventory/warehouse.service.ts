import { Injectable } from '@nestjs/common'
import type { Prisma } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class WarehouseService {
  constructor(private readonly prisma: PrismaService) {}

  async ensureDefaultWarehouse(
    tenantId: string,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    const existing = await db.warehouse.findFirst({
      where: { tenantId, isDefault: true },
    })
    if (existing) return existing
    return db.warehouse.create({
      data: { tenantId, name: 'Entrepôt principal', isDefault: true },
    })
  }
}
