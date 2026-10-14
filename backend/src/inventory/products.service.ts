import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
import { MembershipRole, Prisma, ProductStatus } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import { WarehouseService } from './warehouse.service'

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly warehouses: WarehouseService,
  ) {}

  async list(args: {
    tenantId: string
    q?: string
    lowStock?: boolean
    outOfStock?: boolean
    unmapped?: boolean
    connectionId?: string
    status?: ProductStatus
    page?: number
    pageSize?: number
  }) {
    const page = Math.max(1, args.page ?? 1)
    const pageSize = Math.min(100, Math.max(1, args.pageSize ?? 25))
    const wh = await this.warehouses.ensureDefaultWarehouse(args.tenantId)

    const where: Prisma.ProductWhereInput = {
      tenantId: args.tenantId,
      status: args.status ?? ProductStatus.ACTIVE,
      ...(args.q?.trim()
        ? {
            OR: [
              { title: { contains: args.q.trim(), mode: 'insensitive' } },
              { variants: { some: { sku: { contains: args.q.trim(), mode: 'insensitive' } } } },
            ],
          }
        : {}),
      ...(args.connectionId
        ? {
            variants: {
              some: { mappings: { some: { connectionId: args.connectionId, active: true } } },
            },
          }
        : {}),
      ...(args.unmapped
        ? {
            variants: {
              some: {
                mappings: { some: { active: true, variantId: null } },
              },
            },
          }
        : {}),
    }

    const [total, rows] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          variants: {
            include: {
              levels: { where: { warehouseId: wh.id } },
              mappings: {
                where: { active: true },
                include: {
                  connection: { select: { id: true, name: true, provider: true } },
                },
              },
            },
          },
        },
      }),
    ])

    let items = rows.map((p) => {
      let onHand = 0
      let reserved = 0
      const skus: string[] = []
      const channels: Array<{ id: string; name: string; provider: string }> = []
      const seenConn = new Set<string>()
      for (const v of p.variants) {
        if (v.sku) skus.push(v.sku)
        const level = v.levels[0]
        onHand += level?.onHand ?? 0
        reserved += level?.reserved ?? 0
        for (const m of v.mappings) {
          if (m.connection && !seenConn.has(m.connection.id)) {
            seenConn.add(m.connection.id)
            channels.push(m.connection)
          }
        }
      }
      const available = onHand - reserved
      const low = p.variants.some((v) => {
        const level = v.levels[0]
        if (!level) return false
        return level.onHand - level.reserved <= level.reorderPoint
      })
      return {
        id: p.id,
        title: p.title,
        imageUrl: p.imageUrl,
        status: p.status,
        variantsCount: p.variants.length,
        skus,
        onHand,
        reserved,
        available,
        lowStock: low,
        channels,
        updatedAt: p.updatedAt.toISOString(),
      }
    })

    if (args.lowStock) items = items.filter((i) => i.lowStock)
    if (args.outOfStock) items = items.filter((i) => i.available <= 0)

    return {
      items,
      total: args.lowStock || args.outOfStock ? items.length : total,
      page,
      pageSize,
      pageCount: Math.max(1, Math.ceil((args.lowStock || args.outOfStock ? items.length : total) / pageSize)),
    }
  }

  async getOne(tenantId: string, id: string) {
    const wh = await this.warehouses.ensureDefaultWarehouse(tenantId)
    const product = await this.prisma.product.findFirst({
      where: { id, tenantId },
      include: {
        variants: {
          include: {
            levels: { where: { warehouseId: wh.id } },
            mappings: {
              include: {
                connection: { select: { id: true, name: true, provider: true, status: true } },
              },
            },
            bundleComponents: {
              include: {
                componentVariant: { select: { id: true, title: true, sku: true } },
              },
            },
          },
        },
      },
    })
    if (!product) throw new NotFoundException('Produit introuvable')
    return product
  }

  async listMovements(tenantId: string, variantId: string, type?: string) {
    const variant = await this.prisma.variant.findFirst({ where: { id: variantId, tenantId } })
    if (!variant) throw new NotFoundException('Variante introuvable')
    return this.prisma.inventoryMovement.findMany({
      where: {
        tenantId,
        variantId,
        ...(type ? { type: type as never } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    })
  }

  async setReorderPoint(tenantId: string, variantId: string, reorderPoint: number) {
    const variant = await this.prisma.variant.findFirst({ where: { id: variantId, tenantId } })
    if (!variant) throw new NotFoundException('Variante introuvable')
    const wh = await this.warehouses.ensureDefaultWarehouse(tenantId)
    return this.prisma.inventoryLevel.upsert({
      where: { variantId_warehouseId: { variantId, warehouseId: wh.id } },
      create: { variantId, warehouseId: wh.id, reorderPoint },
      update: { reorderPoint },
    })
  }

  async listUnmapped(tenantId: string) {
    return this.prisma.productMapping.findMany({
      where: {
        connection: { tenantId },
        OR: [{ variantId: null }, { active: true, variantId: null }],
        active: true,
        variantId: null,
      },
      include: {
        connection: { select: { id: true, name: true, provider: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 200,
    })
  }

  async mapToVariant(args: {
    tenantId: string
    mappingId: string
    variantId: string
    role?: MembershipRole
  }) {
    if (args.role === MembershipRole.AGENT) {
      throw new ForbiddenException('Les agents ne peuvent pas lier les produits')
    }
    const mapping = await this.prisma.productMapping.findFirst({
      where: { id: args.mappingId, connection: { tenantId: args.tenantId } },
    })
    if (!mapping) throw new NotFoundException('Mapping introuvable')
    const variant = await this.prisma.variant.findFirst({
      where: { id: args.variantId, tenantId: args.tenantId },
    })
    if (!variant) throw new NotFoundException('Variante introuvable')
    return this.prisma.productMapping.update({
      where: { id: mapping.id },
      data: { variantId: variant.id, active: true },
    })
  }

  async searchVariants(tenantId: string, q: string) {
    return this.prisma.variant.findMany({
      where: {
        tenantId,
        OR: [
          { sku: { contains: q, mode: 'insensitive' } },
          { title: { contains: q, mode: 'insensitive' } },
          { product: { title: { contains: q, mode: 'insensitive' } } },
        ],
      },
      take: 30,
      include: { product: { select: { id: true, title: true, imageUrl: true } } },
    })
  }
}
