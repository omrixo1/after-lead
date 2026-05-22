import { Injectable, NotFoundException } from '@nestjs/common'

import { PrismaService } from '../prisma/prisma.service'

import type { CreateHrTaskDto } from './dto/create-hr-task.dto'
import type { UpdateHrTaskDto } from './dto/update-hr-task.dto'

@Injectable()
export class HrTasksService {
  constructor(private readonly prisma: PrismaService) {}

  list(tenantId: string) {
    return this.prisma.hrTask
      .findMany({
        where: { tenantId },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, priceTnd: true },
      })
      .then((rows) => rows.map((r) => this.serialize(r)))
  }

  async create(tenantId: string, dto: CreateHrTaskDto) {
    const row = await this.prisma.hrTask.create({
      data: {
        tenantId,
        name: dto.name.trim(),
        priceTnd: dto.priceTnd,
      },
      select: { id: true, name: true, priceTnd: true },
    })
    return this.serialize(row)
  }

  async update(tenantId: string, id: string, dto: UpdateHrTaskDto) {
    const exists = await this.prisma.hrTask.findFirst({ where: { id, tenantId } })
    if (!exists) throw new NotFoundException('Tâche introuvable.')

    const row = await this.prisma.hrTask.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.priceTnd !== undefined ? { priceTnd: dto.priceTnd } : {}),
      },
      select: { id: true, name: true, priceTnd: true },
    })
    return this.serialize(row)
  }

  async remove(tenantId: string, id: string) {
    const exists = await this.prisma.hrTask.findFirst({ where: { id, tenantId } })
    if (!exists) throw new NotFoundException('Tâche introuvable.')
    await this.prisma.hrTask.delete({ where: { id } })
  }

  private serialize(row: { id: string; name: string; priceTnd: unknown }) {
    const n = Number(row.priceTnd)
    return {
      id: row.id,
      name: row.name,
      priceTnd: Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0,
    }
  }
}
