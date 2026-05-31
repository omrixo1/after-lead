import { Injectable, NotFoundException } from '@nestjs/common'
import type { CrmCustomer, CrmCustomerStatus, Prisma } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'

export type CrmCustomerListItem = {
  id: string
  phone: string
  name: string | null
  email: string | null
  status: CrmCustomerStatus
  returnCount: number
  cancelCount: number
  tags: string[]
  notes: string | null
  firstOrderAt: string | null
  lastOrderAt: string | null
  totalOrders: number
  totalSpent: number
  isRisky: boolean
}

export type CrmCustomerDetail = CrmCustomerListItem & {
  orders: Array<{
    id: string
    sourceOrderId: string
    sourceOrderNumber: string | null
    status: string
    totalPrice: number
    currency: string
    firstSeenAt: string
    isCod: boolean
  }>
}

export type CrmCustomerStats = {
  total: number
  active: number
  blacklisted: number
  risky: number
  totalReturns: number
  totalCancellations: number
  clientsWithReturns: number
  activeLast30Days: number
  newThisMonth: number
  totalLinkedOrders: number
  totalRevenueTnd: number
  avgOrdersPerClient: number
  clientReturnRatePct: number
}

@Injectable()
export class CrmService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Normalise les numéros pour dédoublonner le CRM (Tunisie par défaut : indicatif 216).
   * TODO AppSettings : rendre l’indicatif configurable par tenant.
   */
  normalizePhone(raw: string, defaultCountryCode = '216'): string {
    const digits = raw.replace(/\D/g, '')
    if (!digits) return ''

    let d = digits
    if (d.startsWith('00')) {
      d = d.slice(2)
      if (d.length === 8) {
        return `+${defaultCountryCode}${d}`
      }
      return `+${d}`
    }
    if (d.startsWith(defaultCountryCode) && d.length > defaultCountryCode.length) {
      return `+${d}`
    }
    if (d.length === 8) {
      return `+${defaultCountryCode}${d}`
    }
    return `+${d}`
  }

  async upsertCustomerByPhone(input: {
    tenantId: string
    phone: string | null
    name?: string | null
    email?: string | null
    orderDate?: Date | null
  }): Promise<CrmCustomer | null> {
    if (!input.phone?.trim()) return null
    const phone = this.normalizePhone(input.phone)
    if (!phone) return null

    const when = input.orderDate ?? new Date()
    return this.prisma.crmCustomer.upsert({
      where: {
        tenantId_phone: {
          tenantId: input.tenantId,
          phone,
        },
      },
      create: {
        tenantId: input.tenantId,
        phone,
        name: input.name ?? null,
        email: input.email ?? null,
        firstOrderAt: when,
        lastOrderAt: when,
        status: 'ACTIVE',
      },
      update: {
        name: input.name ?? undefined,
        email: input.email ?? undefined,
        lastOrderAt: when,
      },
    })
  }

  private async applyRiskyTagIfNeeded(
    tenantId: string,
    phone: string,
    returnCount: number,
    cancelCount: number,
  ): Promise<void> {
    if (returnCount < 2 && cancelCount < 3) return
    const row = await this.prisma.crmCustomer.findUnique({
      where: { tenantId_phone: { tenantId, phone } },
      select: { tags: true },
    })
    if (!row) return
    const tags = row.tags ?? []
    if (tags.includes('risky')) return
    await this.prisma.crmCustomer.update({
      where: { tenantId_phone: { tenantId, phone } },
      data: { tags: [...tags, 'risky'] },
    })
  }

  async recordReturnForPhone(
    tenantId: string,
    rawPhone: string,
    name?: string | null,
  ): Promise<void> {
    const phone = this.normalizePhone(rawPhone)
    if (!phone) return
    const existing = await this.prisma.crmCustomer.findUnique({
      where: { tenantId_phone: { tenantId, phone } },
      select: { returnCount: true, cancelCount: true },
    })
    if (!existing) {
      await this.upsertCustomerByPhone({ tenantId, phone, name })
    }
    const updated = await this.prisma.crmCustomer.update({
      where: { tenantId_phone: { tenantId, phone } },
      data: { returnCount: { increment: 1 }, name: name ?? undefined },
      select: { returnCount: true, cancelCount: true },
    })
    await this.applyRiskyTagIfNeeded(
      tenantId,
      phone,
      updated.returnCount,
      updated.cancelCount,
    )
  }

  async recordCancelForPhone(
    tenantId: string,
    rawPhone: string,
    name?: string | null,
  ): Promise<void> {
    const phone = this.normalizePhone(rawPhone)
    if (!phone) return
    const existing = await this.prisma.crmCustomer.findUnique({
      where: { tenantId_phone: { tenantId, phone } },
      select: { id: true },
    })
    if (!existing) {
      await this.upsertCustomerByPhone({ tenantId, phone, name })
    }
    const updated = await this.prisma.crmCustomer.update({
      where: { tenantId_phone: { tenantId, phone } },
      data: { cancelCount: { increment: 1 }, name: name ?? undefined },
      select: { returnCount: true, cancelCount: true },
    })
    await this.applyRiskyTagIfNeeded(
      tenantId,
      phone,
      updated.returnCount,
      updated.cancelCount,
    )
  }

  async isCustomerRisky(
    tenantId: string,
    rawPhone: string | null | undefined,
  ): Promise<boolean> {
    if (!rawPhone?.trim()) return false
    const phone = this.normalizePhone(rawPhone)
    if (!phone) return false
    const row = await this.prisma.crmCustomer.findUnique({
      where: { tenantId_phone: { tenantId, phone } },
      select: { tags: true, returnCount: true, cancelCount: true },
    })
    if (!row) return false
    if (row.tags?.includes('risky')) return true
    return row.returnCount >= 2 || row.cancelCount >= 3
  }

  async isPhoneBlacklisted(
    tenantId: string,
    rawPhone: string | null | undefined,
  ): Promise<boolean> {
    if (!rawPhone?.trim()) return false
    const phone = this.normalizePhone(rawPhone)
    if (!phone) return false
    const row = await this.prisma.crmCustomer.findUnique({
      where: { tenantId_phone: { tenantId, phone } },
      select: { status: true },
    })
    return row?.status === 'BLACKLISTED'
  }

  isRiskyCustomer(row: {
    tags: string[]
    returnCount: number
    cancelCount: number
  }): boolean {
    if (row.tags?.includes('risky')) return true
    return row.returnCount >= 2 || row.cancelCount >= 3
  }

  /** Variantes du même numéro pour `UniversalOrder.customerPhone` et JSON livraison. */
  phoneMatchVariants(rawPhone: string, normalized?: string): string[] {
    const norm = normalized ?? this.normalizePhone(rawPhone)
    const out = new Set<string>()
    const add = (s: string | null | undefined) => {
      const t = s?.trim()
      if (t) out.add(t)
    }
    add(rawPhone)
    add(norm)
    add(norm.replace(/^\+/, ''))
    const digits = rawPhone.replace(/\D/g, '')
    if (digits.startsWith('216') && digits.length >= 11) {
      add(digits)
      add(`+${digits}`)
      add(digits.slice(3))
    } else if (digits.length === 8) {
      add(digits)
      add(`216${digits}`)
      add(`+216${digits}`)
    }
    return [...out]
  }

  async setBlacklistByPhone(
    tenantId: string,
    rawPhone: string,
    blacklisted: boolean,
  ): Promise<void> {
    const phone = this.normalizePhone(rawPhone)
    if (!phone) return
    const variants = this.phoneMatchVariants(rawPhone, phone)
    const next: CrmCustomerStatus = blacklisted ? 'BLACKLISTED' : 'ACTIVE'
    await this.prisma.$transaction(async (tx) => {
      await tx.crmCustomer.upsert({
        where: { tenantId_phone: { tenantId, phone } },
        create: {
          tenantId,
          phone,
          status: next,
        },
        update: { status: next },
      })
      await tx.universalOrder.updateMany({
        where: {
          tenantId,
          customerPhone: { in: variants },
        },
        data: { blacklistedCustomer: blacklisted },
      })
      for (const variant of variants) {
        await tx.universalOrder.updateMany({
          where: {
            tenantId,
            shippingAddress: {
              path: ['phone'],
              equals: variant,
            },
          },
          data: { blacklistedCustomer: blacklisted },
        })
      }
    })
  }

  async getCustomerStats(tenantId: string): Promise<CrmCustomerStats> {
    const now = new Date()
    const thirtyDaysAgo = new Date(now)
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)

    const riskyWhere: Prisma.CrmCustomerWhereInput = {
      tenantId,
      OR: [
        { tags: { has: 'risky' } },
        { returnCount: { gte: 2 } },
        { cancelCount: { gte: 3 } },
      ],
    }

    const [
      total,
      active,
      blacklisted,
      risky,
      returnCancelAgg,
      clientsWithReturns,
      activeLast30Days,
      newThisMonth,
      orderAgg,
    ] = await Promise.all([
      this.prisma.crmCustomer.count({ where: { tenantId } }),
      this.prisma.crmCustomer.count({ where: { tenantId, status: 'ACTIVE' } }),
      this.prisma.crmCustomer.count({ where: { tenantId, status: 'BLACKLISTED' } }),
      this.prisma.crmCustomer.count({ where: riskyWhere }),
      this.prisma.crmCustomer.aggregate({
        where: { tenantId },
        _sum: { returnCount: true, cancelCount: true },
      }),
      this.prisma.crmCustomer.count({ where: { tenantId, returnCount: { gt: 0 } } }),
      this.prisma.crmCustomer.count({
        where: { tenantId, lastOrderAt: { gte: thirtyDaysAgo } },
      }),
      this.prisma.crmCustomer.count({
        where: { tenantId, firstOrderAt: { gte: monthStart } },
      }),
      this.prisma.universalOrder.aggregate({
        where: { tenantId, customerPhone: { not: null } },
        _count: { _all: true },
        _sum: { totalPrice: true },
      }),
    ])

    const totalLinkedOrders = orderAgg._count._all ?? 0
    const totalRevenueTnd = Number(orderAgg._sum.totalPrice ?? 0)
    const totalReturns = returnCancelAgg._sum.returnCount ?? 0
    const totalCancellations = returnCancelAgg._sum.cancelCount ?? 0

    return {
      total,
      active,
      blacklisted,
      risky,
      totalReturns,
      totalCancellations,
      clientsWithReturns,
      activeLast30Days,
      newThisMonth,
      totalLinkedOrders,
      totalRevenueTnd,
      avgOrdersPerClient: total > 0 ? totalLinkedOrders / total : 0,
      clientReturnRatePct: total > 0 ? (clientsWithReturns / total) * 100 : 0,
    }
  }

  private decodeListCursor(raw: string | undefined): { updatedAt: Date; id: string } | null {
    if (!raw?.trim()) return null
    try {
      const parsed = JSON.parse(
        Buffer.from(raw.trim(), 'base64url').toString('utf8'),
      ) as { updatedAt?: string; id?: string }
      if (!parsed?.updatedAt || !parsed?.id) return null
      const d = new Date(parsed.updatedAt)
      if (Number.isNaN(d.getTime())) return null
      return { updatedAt: d, id: parsed.id }
    } catch {
      return null
    }
  }

  private encodeListCursor(row: { updatedAt: Date; id: string }): string {
    return Buffer.from(
      JSON.stringify({ updatedAt: row.updatedAt.toISOString(), id: row.id }),
      'utf8',
    ).toString('base64url')
  }

  private buildListWhere(
    tenantId: string,
    filters: {
      search?: string
      status?: 'all' | 'ACTIVE' | 'BLACKLISTED'
      risky?: boolean
      notRisky?: boolean
      blacklisted?: boolean
    },
  ): Prisma.CrmCustomerWhereInput {
    const and: Prisma.CrmCustomerWhereInput[] = [{ tenantId }]
    const q = filters.search?.trim()
    if (q) {
      and.push({
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { phone: { contains: q, mode: 'insensitive' } },
          { email: { contains: q, mode: 'insensitive' } },
        ],
      })
    }
    if (filters.status && filters.status !== 'all') {
      and.push({ status: filters.status })
    }
    if (filters.blacklisted) {
      and.push({ status: 'BLACKLISTED' })
    }
    if (filters.risky) {
      and.push({
        OR: [
          { tags: { has: 'risky' } },
          { returnCount: { gte: 2 } },
          { cancelCount: { gte: 3 } },
        ],
      })
    }
    if (filters.notRisky) {
      and.push({
        NOT: {
          OR: [
            { tags: { has: 'risky' } },
            { returnCount: { gte: 2 } },
            { cancelCount: { gte: 3 } },
          ],
        },
      })
    }
    return and.length === 1 ? and[0]! : { AND: and }
  }

  private async enrichOrderStats(
    tenantId: string,
    rows: Array<{ id: string; phone: string }>,
  ): Promise<Map<string, { totalOrders: number; totalSpent: number }>> {
    const out = new Map<string, { totalOrders: number; totalSpent: number }>()
    if (rows.length === 0) return out

    const variantToCustomerIds = new Map<string, Set<string>>()
    const allVariants = new Set<string>()
    for (const row of rows) {
      for (const v of this.phoneMatchVariants(row.phone)) {
        allVariants.add(v)
        let set = variantToCustomerIds.get(v)
        if (!set) {
          set = new Set()
          variantToCustomerIds.set(v, set)
        }
        set.add(row.id)
      }
      out.set(row.id, { totalOrders: 0, totalSpent: 0 })
    }

    const orders = await this.prisma.universalOrder.findMany({
      where: {
        tenantId,
        customerPhone: { in: [...allVariants] },
      },
      select: { customerPhone: true, totalPrice: true },
    })

    for (const o of orders) {
      const phone = o.customerPhone?.trim()
      if (!phone) continue
      const customerIds = variantToCustomerIds.get(phone)
      if (!customerIds?.size) continue
      const price = Number(o.totalPrice ?? 0)
      for (const cid of customerIds) {
        const cur = out.get(cid)!
        cur.totalOrders += 1
        cur.totalSpent += Number.isFinite(price) ? price : 0
      }
    }
    return out
  }

  private toListItem(
    row: CrmCustomer,
    stats: { totalOrders: number; totalSpent: number },
  ): CrmCustomerListItem {
    return {
      id: row.id,
      phone: row.phone,
      name: row.name,
      email: row.email,
      status: row.status,
      returnCount: row.returnCount,
      cancelCount: row.cancelCount,
      tags: row.tags ?? [],
      notes: row.notes ?? null,
      firstOrderAt: row.firstOrderAt?.toISOString() ?? null,
      lastOrderAt: row.lastOrderAt?.toISOString() ?? null,
      totalOrders: stats.totalOrders,
      totalSpent: stats.totalSpent,
      isRisky: this.isRiskyCustomer(row),
    }
  }

  async listCustomers(
    tenantId: string,
    filters: {
      search?: string
      status?: 'all' | 'ACTIVE' | 'BLACKLISTED'
      risky?: boolean
      notRisky?: boolean
      blacklisted?: boolean
      cursor?: string
      limit?: number
    },
  ): Promise<{
    data: CrmCustomerListItem[]
    total: number
    nextCursor: string | null
    hasMore: boolean
  }> {
    const limit = Math.min(200, Math.max(1, filters.limit ?? 50))
    const where = this.buildListWhere(tenantId, filters)
    const cursor = this.decodeListCursor(filters.cursor)

    const [total, rows] = await Promise.all([
      this.prisma.crmCustomer.count({ where }),
      this.prisma.crmCustomer.findMany({
        where: {
          ...where,
          ...(cursor
            ? {
                OR: [
                  { updatedAt: { lt: cursor.updatedAt } },
                  { updatedAt: cursor.updatedAt, id: { lt: cursor.id } },
                ],
              }
            : {}),
        },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
      }),
    ])

    const hasMore = rows.length > limit
    const page = hasMore ? rows.slice(0, limit) : rows
    const statsMap = await this.enrichOrderStats(
      tenantId,
      page.map((r) => ({ id: r.id, phone: r.phone })),
    )
    const data = page.map((r) =>
      this.toListItem(r, statsMap.get(r.id) ?? { totalOrders: 0, totalSpent: 0 }),
    )
    const last = page[page.length - 1]
    return {
      data,
      total,
      nextCursor: hasMore && last ? this.encodeListCursor(last) : null,
      hasMore,
    }
  }

  async getCustomerById(tenantId: string, id: string): Promise<CrmCustomerDetail> {
    const row = await this.prisma.crmCustomer.findFirst({
      where: { id, tenantId },
    })
    if (!row) throw new NotFoundException('Client introuvable.')
    const variants = this.phoneMatchVariants(row.phone)
    const [statsMap, orders] = await Promise.all([
      this.enrichOrderStats(tenantId, [{ id: row.id, phone: row.phone }]),
      this.prisma.universalOrder.findMany({
        where: { tenantId, customerPhone: { in: variants } },
        orderBy: [{ firstSeenAt: 'desc' }, { id: 'desc' }],
        take: 10,
        select: {
          id: true,
          sourceOrderId: true,
          sourceOrderNumber: true,
          status: true,
          totalPrice: true,
          currency: true,
          firstSeenAt: true,
          isCod: true,
        },
      }),
    ])
    const base = this.toListItem(row, statsMap.get(row.id) ?? { totalOrders: 0, totalSpent: 0 })
    return {
      ...base,
      orders: orders.map((o) => ({
        id: o.id,
        sourceOrderId: o.sourceOrderId,
        sourceOrderNumber: o.sourceOrderNumber,
        status: o.status,
        totalPrice: Number(o.totalPrice ?? 0),
        currency: o.currency || 'TND',
        firstSeenAt: o.firstSeenAt.toISOString(),
        isCod: o.isCod,
      })),
    }
  }

  async updateCustomerById(
    tenantId: string,
    id: string,
    data: { name?: string | null; email?: string | null; notes?: string | null },
  ): Promise<CrmCustomerDetail> {
    const existing = await this.prisma.crmCustomer.findFirst({
      where: { id, tenantId },
      select: { id: true },
    })
    if (!existing) throw new NotFoundException('Client introuvable.')
    await this.prisma.crmCustomer.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.email !== undefined ? { email: data.email } : {}),
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
      },
    })
    return this.getCustomerById(tenantId, id)
  }

  async setBlacklistById(
    tenantId: string,
    id: string,
    blacklisted: boolean,
  ): Promise<CrmCustomerDetail> {
    const row = await this.prisma.crmCustomer.findFirst({
      where: { id, tenantId },
      select: { phone: true },
    })
    if (!row) throw new NotFoundException('Client introuvable.')
    await this.setBlacklistByPhone(tenantId, row.phone, blacklisted)
    return this.getCustomerById(tenantId, id)
  }
}
