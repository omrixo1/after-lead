import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'

type Db = PrismaService | Prisma.TransactionClient

export const CHANNEL_INTEGRATIONS = ['shopify', 'woocommerce', 'manual', 'custom', 'pos'] as const
export type ChannelIntegration = (typeof CHANNEL_INTEGRATIONS)[number]

export type ChannelConnectionState =
  | 'connected'
  | 'action_required'
  | 'pending'
  | 'soon'
  | 'none'

const CONNECTED_INTEGRATIONS = new Set(['shopify', 'woocommerce'])

function clean(v: unknown): string | null {
  if (v === undefined) return undefined as unknown as string | null
  if (v === null) return null
  const s = String(v).trim()
  return s ? s : null
}

/**
 * Boutiques (marques / unités commerciales) et canaux de vente.
 * Une boutique par défaut + un canal « Manuel » par défaut sont semés
 * paresseusement (la migration fait la même chose pour l’existant).
 */
@Injectable()
export class SalesChannelsService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Semis paresseux ──────────────────────────────────────────────────────

  async ensureDefaults(db: Db, tenantId: string) {
    let boutique = await db.boutique.findFirst({
      where: { tenantId, isDefault: true },
      orderBy: { createdAt: 'asc' },
    })
    if (!boutique) {
      const any = await db.boutique.findFirst({
        where: { tenantId },
        orderBy: { createdAt: 'asc' },
      })
      if (any) {
        boutique = await db.boutique.update({
          where: { id: any.id },
          data: { isDefault: true },
        })
      } else {
        const [company, tenant] = await Promise.all([
          db.tenantCompany.findUnique({ where: { tenantId } }),
          db.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }),
        ])
        const name =
          company?.tradeName?.trim() || company?.legalName?.trim() || tenant?.name || 'Boutique'
        boutique = await db.boutique.create({
          data: { tenantId, name, logo: company?.logo ?? null, isDefault: true },
        })
      }
    }

    let manual = await db.salesChannel.findFirst({
      where: { tenantId, integration: 'manual' },
      orderBy: { createdAt: 'asc' },
    })
    if (!manual) {
      manual = await db.salesChannel.create({
        data: {
          tenantId,
          boutiqueId: boutique.id,
          name: 'Manuel',
          integration: 'manual',
          isDefault: true,
          active: true,
        },
      })
    }
    const defaultChannel = await db.salesChannel.findFirst({
      where: { tenantId, isDefault: true },
      orderBy: { createdAt: 'asc' },
    })
    if (!defaultChannel) {
      await db.salesChannel.update({ where: { id: manual.id }, data: { isDefault: true } })
    }
    return { boutique, manualChannel: manual }
  }

  /** Canal lié à une connexion ; créé paresseusement depuis la connexion. */
  async resolveForConnection(
    db: Db,
    tenantId: string,
    connectionId: string,
  ): Promise<{ salesChannelId: string; boutiqueId: string } | null> {
    const existing = await db.salesChannel.findUnique({
      where: { connectionId },
      select: { id: true, boutiqueId: true, tenantId: true },
    })
    if (existing) {
      return existing.tenantId === tenantId
        ? { salesChannelId: existing.id, boutiqueId: existing.boutiqueId }
        : null
    }
    const connection = await db.appConnection.findFirst({
      where: { id: connectionId, tenantId },
      select: { id: true, name: true, provider: true },
    })
    if (!connection) return null
    const { boutique } = await this.ensureDefaults(db, tenantId)
    const channel = await db.salesChannel.create({
      data: {
        tenantId,
        boutiqueId: boutique.id,
        name: connection.name,
        integration: connection.provider,
        connectionId: connection.id,
        active: true,
      },
      select: { id: true, boutiqueId: true },
    })
    return { salesChannelId: channel.id, boutiqueId: channel.boutiqueId }
  }

  /** Canal d’une commande manuelle : explicite, sinon canal par défaut. */
  async resolveForManualOrder(
    db: Db,
    tenantId: string,
    salesChannelId?: string | null,
  ): Promise<{ salesChannelId: string; boutiqueId: string }> {
    if (salesChannelId) {
      const channel = await db.salesChannel.findFirst({
        where: { id: salesChannelId, tenantId },
        select: { id: true, boutiqueId: true, active: true },
      })
      if (!channel) throw new BadRequestException('Canal de vente introuvable')
      if (!channel.active) throw new BadRequestException('Ce canal de vente est désactivé')
      return { salesChannelId: channel.id, boutiqueId: channel.boutiqueId }
    }
    await this.ensureDefaults(db, tenantId)
    const channel = await db.salesChannel.findFirst({
      where: { tenantId, isDefault: true },
      orderBy: { createdAt: 'asc' },
      select: { id: true, boutiqueId: true },
    })
    if (!channel) throw new BadRequestException('Aucun canal de vente par défaut')
    return { salesChannelId: channel.id, boutiqueId: channel.boutiqueId }
  }

  // ── Boutiques ────────────────────────────────────────────────────────────

  async listBoutiques(tenantId: string) {
    await this.ensureDefaults(this.prisma, tenantId)
    const rows = await this.prisma.boutique.findMany({
      where: { tenantId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      include: { _count: { select: { channels: true, orders: true } } },
    })
    const company = await this.prisma.tenantCompany.findUnique({ where: { tenantId } })
    return {
      companySender: {
        labelName: company?.tradeName?.trim() || company?.legalName?.trim() || null,
        phone: company?.phone ?? null,
        address: company?.address ?? null,
      },
      items: rows.map((b) => ({
        id: b.id,
        name: b.name,
        logo: b.logo,
        labelName: b.labelName,
        senderPhone: b.senderPhone,
        senderAddress: b.senderAddress,
        isDefault: b.isDefault,
        channelsCount: b._count.channels,
        ordersCount: b._count.orders,
        createdAt: b.createdAt.toISOString(),
      })),
    }
  }

  async createBoutique(
    tenantId: string,
    body: { name?: string; logo?: string | null; labelName?: string | null; senderPhone?: string | null; senderAddress?: string | null },
  ) {
    const name = clean(body.name)
    if (!name) throw new BadRequestException('Le nom de la boutique est requis')
    await this.ensureDefaults(this.prisma, tenantId)
    const created = await this.prisma.boutique.create({
      data: {
        tenantId,
        name,
        logo: clean(body.logo),
        labelName: clean(body.labelName),
        senderPhone: clean(body.senderPhone),
        senderAddress: clean(body.senderAddress),
      },
    })
    return { id: created.id }
  }

  async updateBoutique(
    tenantId: string,
    id: string,
    body: { name?: string; logo?: string | null; labelName?: string | null; senderPhone?: string | null; senderAddress?: string | null },
  ) {
    const boutique = await this.prisma.boutique.findFirst({ where: { id, tenantId } })
    if (!boutique) throw new NotFoundException('Boutique introuvable')
    const data: Prisma.BoutiqueUpdateInput = {}
    if (body.name !== undefined) {
      const name = clean(body.name)
      if (!name) throw new BadRequestException('Le nom de la boutique est requis')
      data.name = name
    }
    if (body.logo !== undefined) data.logo = clean(body.logo)
    if (body.labelName !== undefined) data.labelName = clean(body.labelName)
    if (body.senderPhone !== undefined) data.senderPhone = clean(body.senderPhone)
    if (body.senderAddress !== undefined) data.senderAddress = clean(body.senderAddress)
    await this.prisma.boutique.update({ where: { id }, data })
    return { ok: true }
  }

  async setDefaultBoutique(tenantId: string, id: string) {
    const boutique = await this.prisma.boutique.findFirst({ where: { id, tenantId } })
    if (!boutique) throw new NotFoundException('Boutique introuvable')
    await this.prisma.$transaction([
      this.prisma.boutique.updateMany({ where: { tenantId }, data: { isDefault: false } }),
      this.prisma.boutique.update({ where: { id }, data: { isDefault: true } }),
    ])
    return { ok: true }
  }

  async deleteBoutique(tenantId: string, id: string) {
    const boutique = await this.prisma.boutique.findFirst({
      where: { id, tenantId },
      include: { _count: { select: { channels: true, orders: true } } },
    })
    if (!boutique) throw new NotFoundException('Boutique introuvable')
    if (boutique._count.channels > 0) {
      throw new BadRequestException(
        `Suppression impossible : cette boutique a encore ${boutique._count.channels} canal(aux) de vente. Déplacez ou supprimez d’abord ses canaux.`,
      )
    }
    if (boutique._count.orders > 0) {
      throw new BadRequestException(
        `Suppression impossible : ${boutique._count.orders} commande(s) sont rattachées à cette boutique.`,
      )
    }
    if (boutique.isDefault) {
      throw new BadRequestException(
        'Suppression impossible : c’est la boutique par défaut. Définissez d’abord une autre boutique par défaut.',
      )
    }
    await this.prisma.boutique.delete({ where: { id } })
    return { ok: true }
  }

  // ── Canaux de vente ──────────────────────────────────────────────────────

  async listChannels(tenantId: string) {
    await this.ensureDefaults(this.prisma, tenantId)
    const rows = await this.prisma.salesChannel.findMany({
      where: { tenantId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      include: {
        boutique: { select: { id: true, name: true } },
        connection: {
          select: { id: true, status: true, provider: true, externalAccountId: true, lastSyncAt: true, lastError: true },
        },
        _count: { select: { orders: true } },
      },
    })
    const lastOrders = await this.prisma.order.groupBy({
      by: ['salesChannelId'],
      where: { tenantId, salesChannelId: { in: rows.map((r) => r.id) } },
      _max: { createdAt: true },
    })
    const lastByChannel = new Map(lastOrders.map((r) => [r.salesChannelId, r._max.createdAt]))
    const defaultChannel = rows.find((r) => r.isDefault) ?? null
    return {
      defaultChannelId: defaultChannel?.id ?? null,
      items: rows.map((c) => ({
        id: c.id,
        name: c.name,
        integration: c.integration,
        logo: c.logo,
        boutique: c.boutique,
        connection: c.connection
          ? {
              id: c.connection.id,
              status: c.connection.status,
              provider: c.connection.provider,
              externalAccountId: c.connection.externalAccountId,
              lastSyncAt: c.connection.lastSyncAt?.toISOString() ?? null,
              lastError: c.connection.lastError,
            }
          : null,
        connectionState: this.connectionState(c),
        isDefault: c.isDefault,
        active: c.active,
        ordersCount: c._count.orders,
        lastOrderAt: lastByChannel.get(c.id)?.toISOString() ?? null,
        createdAt: c.createdAt.toISOString(),
      })),
    }
  }

  private connectionState(c: {
    integration: string
    connection: { status: string } | null
  }): ChannelConnectionState {
    if (c.integration === 'manual') return 'connected'
    if (!CONNECTED_INTEGRATIONS.has(c.integration)) return 'soon'
    if (!c.connection) return 'action_required'
    if (c.connection.status === 'CONNECTED') return 'connected'
    if (c.connection.status === 'PENDING') return 'pending'
    return 'action_required'
  }

  async createChannel(
    tenantId: string,
    body: { name?: string; boutiqueId?: string; integration?: string; connectionId?: string | null; logo?: string | null },
  ) {
    const name = clean(body.name)
    if (!name) throw new BadRequestException('Le nom du canal est requis')
    const integration = String(body.integration ?? '')
    if (!CHANNEL_INTEGRATIONS.includes(integration as ChannelIntegration)) {
      throw new BadRequestException('Intégration inconnue')
    }
    if (integration === 'custom' || integration === 'pos') {
      throw new BadRequestException('Cette intégration arrive bientôt')
    }
    await this.ensureDefaults(this.prisma, tenantId)
    const boutique = await this.prisma.boutique.findFirst({
      where: { id: String(body.boutiqueId ?? ''), tenantId },
    })
    if (!boutique) throw new BadRequestException('Boutique introuvable')

    let connectionId: string | null = null
    if (body.connectionId) {
      const connection = await this.prisma.appConnection.findFirst({
        where: { id: body.connectionId, tenantId },
        select: { id: true, provider: true },
      })
      if (!connection) throw new BadRequestException('Connexion introuvable')
      if (connection.provider !== integration) {
        throw new BadRequestException('Cette connexion ne correspond pas à l’intégration choisie')
      }
      const taken = await this.prisma.salesChannel.findUnique({
        where: { connectionId: connection.id },
        select: { id: true },
      })
      if (taken) throw new BadRequestException('Cette connexion est déjà liée à un autre canal')
      connectionId = connection.id
    }

    const created = await this.prisma.salesChannel.create({
      data: {
        tenantId,
        boutiqueId: boutique.id,
        name,
        integration,
        connectionId,
        logo: clean(body.logo),
      },
    })
    return { id: created.id }
  }

  async updateChannel(
    tenantId: string,
    id: string,
    body: {
      name?: string
      boutiqueId?: string
      logo?: string | null
      active?: boolean
      connectionId?: string | null
    },
  ) {
    const channel = await this.prisma.salesChannel.findFirst({ where: { id, tenantId } })
    if (!channel) throw new NotFoundException('Canal introuvable')
    const data: Prisma.SalesChannelUpdateInput = {}
    if (body.name !== undefined) {
      const name = clean(body.name)
      if (!name) throw new BadRequestException('Le nom du canal est requis')
      data.name = name
    }
    if (body.logo !== undefined) data.logo = clean(body.logo)
    if (body.active !== undefined) data.active = Boolean(body.active)
    if (body.boutiqueId !== undefined) {
      const boutique = await this.prisma.boutique.findFirst({
        where: { id: body.boutiqueId, tenantId },
      })
      if (!boutique) throw new BadRequestException('Boutique introuvable')
      data.boutique = { connect: { id: boutique.id } }
    }
    if (body.connectionId !== undefined) {
      if (body.connectionId === null) {
        data.connection = { disconnect: true }
      } else {
        const connection = await this.prisma.appConnection.findFirst({
          where: { id: body.connectionId, tenantId },
          select: { id: true, provider: true },
        })
        if (!connection) throw new BadRequestException('Connexion introuvable')
        if (connection.provider !== channel.integration) {
          throw new BadRequestException('Cette connexion ne correspond pas à l’intégration du canal')
        }
        const taken = await this.prisma.salesChannel.findUnique({
          where: { connectionId: connection.id },
          select: { id: true },
        })
        if (taken && taken.id !== id) {
          throw new BadRequestException('Cette connexion est déjà liée à un autre canal')
        }
        data.connection = { connect: { id: connection.id } }
      }
    }
    await this.prisma.salesChannel.update({ where: { id }, data })
    return { ok: true }
  }

  async setDefaultChannel(tenantId: string, id: string) {
    const channel = await this.prisma.salesChannel.findFirst({ where: { id, tenantId } })
    if (!channel) throw new NotFoundException('Canal introuvable')
    if (!channel.active) throw new BadRequestException('Un canal désactivé ne peut pas être le canal par défaut')
    await this.prisma.$transaction([
      this.prisma.salesChannel.updateMany({ where: { tenantId }, data: { isDefault: false } }),
      this.prisma.salesChannel.update({ where: { id }, data: { isDefault: true } }),
    ])
    return { ok: true }
  }

  // ── Options légères (filtres commandes, formulaire manuel) ───────────────

  async listOptions(tenantId: string) {
    await this.ensureDefaults(this.prisma, tenantId)
    const [boutiques, channels] = await Promise.all([
      this.prisma.boutique.findMany({
        where: { tenantId },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        select: { id: true, name: true, isDefault: true },
      }),
      this.prisma.salesChannel.findMany({
        where: { tenantId },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        select: { id: true, name: true, integration: true, boutiqueId: true, isDefault: true, active: true },
      }),
    ])
    return { boutiques, channels }
  }
}
