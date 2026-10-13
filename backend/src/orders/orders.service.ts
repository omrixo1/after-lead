import { Injectable } from '@nestjs/common'
import { OrderStatus, Prisma } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(args: {
    tenantId: string
    status?: OrderStatus
    connectionId?: string
    source?: string
    q?: string
    take?: number
    skip?: number
  }) {
    const take = Math.min(Math.max(args.take ?? 50, 1), 200)
    const skip = Math.max(args.skip ?? 0, 0)
    const where: Prisma.OrderWhereInput = {
      tenantId: args.tenantId,
      ...(args.status ? { status: args.status } : {}),
      ...(args.connectionId ? { connectionId: args.connectionId } : {}),
      ...(args.source ? { source: args.source } : {}),
      ...(args.q?.trim()
        ? {
            OR: [
              { customerName: { contains: args.q.trim(), mode: 'insensitive' } },
              { customerPhone: { contains: args.q.trim() } },
              { externalNumber: { contains: args.q.trim(), mode: 'insensitive' } },
              { id: { contains: args.q.trim() } },
            ],
          }
        : {}),
    }

    const [items, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
        skip,
        select: {
          id: true,
          tenantId: true,
          connectionId: true,
          source: true,
          externalId: true,
          externalNumber: true,
          status: true,
          currency: true,
          total: true,
          shippingFee: true,
          isCod: true,
          paymentMethod: true,
          customerName: true,
          customerPhone: true,
          customerEmail: true,
          shippingCity: true,
          shippingAddress: true,
          shippingGov: true,
          shippingNotes: true,
          lines: true,
          externalStatus: true,
          cancelled: true,
          cancelFlagged: true,
          externalChangedAt: true,
          externalChangeSummary: true,
          createdAtExternal: true,
          createdAt: true,
          updatedAt: true,
          // raw volontairement omis — jamais exposé aux APIs marchandes
          connection: {
            select: { id: true, name: true, provider: true },
          },
        },
      }),
      this.prisma.order.count({ where }),
    ])

    return {
      items: items.map((row) => ({
        ...row,
        total: Number(row.total),
        shippingFee: Number(row.shippingFee),
      })),
      total,
      take,
      skip,
    }
  }

  async listSources(tenantId: string) {
    const connections = await this.prisma.appConnection.findMany({
      where: { tenantId },
      select: { id: true, name: true, provider: true, status: true },
      orderBy: { name: 'asc' },
    })
    return {
      connections,
      sources: ['manual', ...new Set(connections.map((c) => c.provider))],
    }
  }
}
