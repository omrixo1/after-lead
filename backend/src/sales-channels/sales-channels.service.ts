import {
  BadRequestException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common'
import { rewriteShopifyProtectedCustomerDataError, sanitizeStageNameI18n, usableLogoUrl } from '@afterlead/shared'
import { requireStoredLogoUrl } from '../tenant/logo-url'
import { ConnectionRequestStatus, Prisma, StockSourceMode } from '@prisma/client'

import { AppRegistry } from '../apps/core/app-registry'
import { buildMerchantConnectionCard } from '../apps/core/merchant-connection.view'
import { PrismaService } from '../prisma/prisma.service'
import { ensureCommerceDefaults } from '../tenant/tenant-seed'

export type ChannelActor = { userId: string; email?: string | null }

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
 * Une boutique par défaut + le canal système « Manuel » sont semés au
 * provisioning du tenant (et par la migration pour l’existant) — jamais
 * sur une lecture : les GET ci-dessous ne créent rien. `ensureDefaults`
 * reste l’upsert idempotent des chemins d’écriture qui doivent résoudre
 * le canal (commande manuelle, connexion) ; la contrainte unique
 * partielle rend tout doublon impossible, même en concurrence.
 */
@Injectable()
export class SalesChannelsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(forwardRef(() => AppRegistry))
    private readonly registry?: AppRegistry,
  ) {}

  // ── Semis (provisioning + résolutions d’écriture, jamais les GET) ───────

  async ensureDefaults(db: Db, tenantId: string) {
    return ensureCommerceDefaults(db, tenantId)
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
    // Shopify: each store is its own custom app → its own Boutique by default (sender info, carrier,
    // fees and call script are then per store). Other providers keep the workspace default boutique.
    // Orders already stored are never re-attributed here.
    let boutiqueId: string
    if (connection.provider === 'shopify') {
      await this.ensureDefaults(db, tenantId)
      const own = await db.boutique.create({
        data: { tenantId, name: connection.name.trim() || connection.provider },
        select: { id: true },
      })
      boutiqueId = own.id
    } else {
      boutiqueId = (await this.ensureDefaults(db, tenantId)).boutique.id
    }
    const channel = await db.salesChannel.create({
      data: {
        tenantId,
        boutiqueId,
        name: connection.name,
        integration: connection.provider,
        connectionId: connection.id,
        active: true,
      },
      select: { id: true, boutiqueId: true },
    })
    return { salesChannelId: channel.id, boutiqueId: channel.boutiqueId }
  }

  /**
   * Étape d’arrivée choisie pour ce canal : étape « En attente » visible
   * et active configurée sur le canal, sinon null (défaut du statut).
   */
  async resolveIncomingStageId(
    db: Db,
    tenantId: string,
    salesChannelId: string,
  ): Promise<string | null> {
    const channel = await db.salesChannel.findFirst({
      where: { id: salesChannelId, tenantId },
      select: { incomingStageId: true },
    })
    if (!channel?.incomingStageId) return null
    const stage = await db.orderStage.findFirst({
      where: {
        id: channel.incomingStageId,
        tenantId,
        globalStatus: 'PENDING',
        enabled: true,
        hidden: false,
      },
      select: { id: true },
    })
    return stage?.id ?? null
  }

  /** Canal d’une commande manuelle : explicite, sinon canal par défaut. */
  async resolveForManualOrder(
    db: Db,
    tenantId: string,
    salesChannelId?: string | null,
    boutiqueId?: string | null,
  ): Promise<{ salesChannelId: string; boutiqueId: string }> {
    if (!salesChannelId && boutiqueId) {
      // Store chosen (switcher / restricted member): its default active channel.
      const channel = await db.salesChannel.findFirst({
        where: { tenantId, boutiqueId, active: true, archivedAt: null },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        select: { id: true, boutiqueId: true },
      })
      if (!channel) throw new BadRequestException('Aucun canal de vente actif pour cette boutique')
      return { salesChannelId: channel.id, boutiqueId: channel.boutiqueId }
    }
    if (salesChannelId) {
      const channel = await db.salesChannel.findFirst({
        where: { id: salesChannelId, tenantId },
        select: { id: true, boutiqueId: true, active: true, archivedAt: true },
      })
      if (!channel) throw new BadRequestException('Canal de vente introuvable')
      if (channel.archivedAt) throw new BadRequestException('Ce canal de vente est archivé')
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
        mf: company?.taxId ?? null,
      },
      items: rows.map((b) => ({
        id: b.id,
        name: b.name,
        logo: usableLogoUrl(b.logo),
        labelName: b.labelName,
        senderPhone: b.senderPhone,
        senderAddress: b.senderAddress,
        senderMf: b.senderMf,
        confirmationBy: b.confirmationBy,
        color: b.color,
        defaultCarrierAccountId: b.defaultCarrierAccountId,
        shippingFeeOverride: b.shippingFeeOverride == null ? null : Number(b.shippingFeeOverride),
        packageOpenDefault: b.packageOpenDefault,
        confirmationScript: b.confirmationScript,
        isDefault: b.isDefault,
        channelsCount: b._count.channels,
        ordersCount: b._count.orders,
        createdAt: b.createdAt.toISOString(),
      })),
    }
  }

  async createBoutique(
    tenantId: string,
    body: {
      name?: string
      logo?: string | null
      labelName?: string | null
      senderPhone?: string | null
      senderAddress?: string | null
      senderMf?: string | null
      confirmationBy?: 'AFTER_LEAD' | 'PROVIDER'
      color?: string | null
      defaultCarrierAccountId?: string | null
      shippingFeeOverride?: number | string | null
      packageOpenDefault?: boolean | null
      confirmationScript?: string | null
    },
  ) {
    const name = clean(body.name)
    if (!name) throw new BadRequestException('Le nom de la marque est requis')
    await this.ensureDefaults(this.prisma, tenantId)
    const confirmationBy =
      body.confirmationBy === 'PROVIDER' || body.confirmationBy === 'AFTER_LEAD'
        ? body.confirmationBy
        : undefined
    const created = await this.prisma.boutique.create({
      data: {
        tenantId,
        name,
        logo: await requireStoredLogoUrl(body.logo),
        labelName: clean(body.labelName),
        senderPhone: clean(body.senderPhone),
        senderAddress: clean(body.senderAddress),
        senderMf: clean(body.senderMf),
        ...(confirmationBy ? { confirmationBy } : {}),
        ...(await this.storeSettingsData(tenantId, body)),
      },
    })
    return { id: created.id }
  }

  async updateBoutique(
    tenantId: string,
    id: string,
    body: {
      name?: string
      logo?: string | null
      labelName?: string | null
      senderPhone?: string | null
      senderAddress?: string | null
      senderMf?: string | null
      confirmationBy?: 'AFTER_LEAD' | 'PROVIDER'
      color?: string | null
      defaultCarrierAccountId?: string | null
      shippingFeeOverride?: number | string | null
      packageOpenDefault?: boolean | null
      confirmationScript?: string | null
    },
  ) {
    const boutique = await this.prisma.boutique.findFirst({ where: { id, tenantId } })
    if (!boutique) throw new NotFoundException('Marque introuvable')
    const data: Prisma.BoutiqueUpdateInput = {}
    if (body.name !== undefined) {
      const name = clean(body.name)
      if (!name) throw new BadRequestException('Le nom de la marque est requis')
      data.name = name
    }
    if (body.logo !== undefined) data.logo = await requireStoredLogoUrl(body.logo)
    if (body.labelName !== undefined) data.labelName = clean(body.labelName)
    if (body.senderPhone !== undefined) data.senderPhone = clean(body.senderPhone)
    if (body.senderAddress !== undefined) data.senderAddress = clean(body.senderAddress)
    if (body.senderMf !== undefined) data.senderMf = clean(body.senderMf)
    if (body.confirmationBy === 'PROVIDER' || body.confirmationBy === 'AFTER_LEAD') {
      data.confirmationBy = body.confirmationBy
    }
    Object.assign(data, await this.storeSettingsData(tenantId, body))
    await this.prisma.boutique.update({ where: { id }, data })
    return { ok: true }
  }


  /** Validated per-store settings (colour, carrier default, fee override, package open, script). */
  private async storeSettingsData(
    tenantId: string,
    body: {
      color?: string | null
      defaultCarrierAccountId?: string | null
      shippingFeeOverride?: number | string | null
      packageOpenDefault?: boolean | null
      confirmationScript?: string | null
    },
  ) {
    const data: {
      color?: string | null
      defaultCarrierAccountId?: string | null
      shippingFeeOverride?: Prisma.Decimal | null
      packageOpenDefault?: boolean | null
      confirmationScript?: string | null
    } = {}
    if (body.color !== undefined) {
      const color = clean(body.color)
      if (color && !/^#[0-9a-fA-F]{6}$/.test(color)) {
        throw new BadRequestException('Couleur invalide (format #RRGGBB)')
      }
      data.color = color ? color.toLowerCase() : null
    }
    if (body.defaultCarrierAccountId !== undefined) {
      const accountId = clean(body.defaultCarrierAccountId)
      if (accountId) {
        const account = await this.prisma.carrierAccount.findFirst({
          where: { id: accountId, tenantId },
          select: { id: true },
        })
        if (!account) throw new BadRequestException('Livreur introuvable')
      }
      data.defaultCarrierAccountId = accountId
    }
    if (body.shippingFeeOverride !== undefined) {
      if (body.shippingFeeOverride === null || body.shippingFeeOverride === '') {
        data.shippingFeeOverride = null
      } else {
        const fee = Number(body.shippingFeeOverride)
        if (!Number.isFinite(fee) || fee < 0 || fee > 1000) {
          throw new BadRequestException('Frais de livraison invalides')
        }
        data.shippingFeeOverride = new Prisma.Decimal(fee.toFixed(3))
      }
    }
    if (body.packageOpenDefault !== undefined) {
      data.packageOpenDefault = body.packageOpenDefault === null ? null : Boolean(body.packageOpenDefault)
    }
    if (body.confirmationScript !== undefined) {
      const script = typeof body.confirmationScript === 'string' ? body.confirmationScript.trim() : ''
      if (script.length > 4000) throw new BadRequestException('Script trop long (4000 caractères max)')
      data.confirmationScript = script || null
    }
    return data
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

  async listChannels(tenantId: string, opts?: { archivedOnly?: boolean }) {
    const rows = await this.prisma.salesChannel.findMany({
      where: { tenantId, archivedAt: opts?.archivedOnly ? { not: null } : null },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      include: {
        boutique: { select: { id: true, name: true } },
        connection: {
          select: {
            id: true,
            status: true,
            provider: true,
            externalAccountId: true,
            lastSyncAt: true,
            lastError: true,
            updatedAt: true,
          },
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
        logo: usableLogoUrl(c.logo),
        boutique: c.boutique,
        incomingStageId: c.incomingStageId,
        connection: c.connection
          ? {
              id: c.connection.id,
              status: c.connection.status,
              provider: c.connection.provider,
              externalAccountId: c.connection.externalAccountId,
              lastSyncAt: c.connection.lastSyncAt?.toISOString() ?? null,
              lastError: c.connection.lastError,
              // updatedAt moves when lastError is noted — used as last-error time in Canaux.
              updatedAt: c.connection.updatedAt.toISOString(),
            }
          : null,
        connectionState: this.connectionState(c),
        isDefault: c.isDefault,
        // Canaux système : Manuel / Point de vente — uniques, non supprimables.
        isSystem: c.integration === 'manual' || c.integration === 'pos',
        hiddenFromFilters: c.hiddenFromFilters,
        active: c.active,
        archivedAt: c.archivedAt?.toISOString() ?? null,
        ordersCount: c._count.orders,
        lastOrderAt: lastByChannel.get(c.id)?.toISOString() ?? null,
        createdAt: c.createdAt.toISOString(),
      })),
    }
  }

  private connectionState(c: {
    integration: string
    connection: { status: string; lastError?: string | null } | null
  }): ChannelConnectionState {
    if (c.integration === 'manual' || c.integration === 'pos') return 'connected'
    if (!CONNECTED_INTEGRATIONS.has(c.integration)) return 'soon'
    if (!c.connection) return 'action_required'
    if (c.connection.status === 'PENDING') return 'pending'
    if (c.connection.status === 'CONNECTED') {
      // Network / sync failure stored without flipping status — still Action requise.
      if (c.connection.lastError?.trim()) return 'action_required'
      return 'connected'
    }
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
    if (integration === 'custom') {
      throw new BadRequestException('Cette intégration arrive bientôt')
    }
    if (integration === 'manual') {
      throw new BadRequestException(
        'Le canal Manuel est le canal système de ce tenant : il existe déjà et ne peut pas être dupliqué',
      )
    }
    if (integration === 'pos') {
      throw new BadRequestException(
        'Le canal Point de vente est le canal système de ce tenant : il existe déjà et ne peut pas être dupliqué',
      )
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
        logo: await requireStoredLogoUrl(body.logo),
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
      incomingStageId?: string | null
      hiddenFromFilters?: boolean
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
    if (body.logo !== undefined) data.logo = await requireStoredLogoUrl(body.logo)
    if (body.active !== undefined) data.active = Boolean(body.active)
    if (body.hiddenFromFilters !== undefined) {
      if (body.hiddenFromFilters) {
        // Masquer un canal utilisé rendrait ses commandes introuvables
        // par les filtres : réservé aux canaux sans commandes.
        const used = await this.prisma.order.count({
          where: { tenantId, ...this.attributedWhere(channel) },
        })
        if (used > 0) {
          throw new BadRequestException(
            'Ce canal a des commandes : il ne peut pas être masqué des filtres',
          )
        }
      }
      data.hiddenFromFilters = Boolean(body.hiddenFromFilters)
    }
    if (body.boutiqueId !== undefined) {
      const boutique = await this.prisma.boutique.findFirst({
        where: { id: body.boutiqueId, tenantId },
      })
      if (!boutique) throw new BadRequestException('Boutique introuvable')
      data.boutique = { connect: { id: boutique.id } }
    }
    if (body.incomingStageId !== undefined) {
      if (body.incomingStageId === null || body.incomingStageId === '') {
        data.incomingStage = { disconnect: true }
      } else {
        const stage = await this.prisma.orderStage.findFirst({
          where: {
            id: body.incomingStageId,
            tenantId,
            globalStatus: 'PENDING',
            enabled: true,
            hidden: false,
          },
          select: { id: true },
        })
        if (!stage) {
          throw new BadRequestException(
            'Étape d’arrivée invalide : choisissez une étape visible du statut En attente',
          )
        }
        data.incomingStage = { connect: { id: stage.id } }
      }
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

  /**
   * « Séparer en boutique dédiée » — read-only preview, or the explicit action. Moves the CHANNEL (and
   * so every future order of its connection) to a new Boutique. Orders already stored keep their
   * `boutiqueId` unless `moveHistory` is explicitly requested; nothing is rewritten silently.
   */
  async separateChannel(
    tenantId: string,
    id: string,
    body: { name?: string; moveHistory?: boolean; dryRun?: boolean } = {},
    actor?: ChannelActor,
  ) {
    const channel = await this.prisma.salesChannel.findFirst({
      where: { id, tenantId },
      include: { boutique: { select: { id: true, name: true } } },
    })
    if (!channel) throw new NotFoundException('Canal introuvable')
    if (channel.archivedAt) throw new BadRequestException('Ce canal est archivé')
    if (channel.integration === 'manual' || channel.integration === 'pos') {
      throw new BadRequestException('Les canaux système Manuel et Point de vente restent dans leur boutique')
    }
    const siblings = await this.prisma.salesChannel.count({
      where: { tenantId, boutiqueId: channel.boutiqueId, archivedAt: null },
    })
    if (siblings < 2) {
      throw new BadRequestException('Ce canal est déjà seul dans sa boutique : rien à séparer')
    }
    const attributed = this.attributedWhere(channel)
    const historyOrders = await this.prisma.order.count({
      where: { tenantId, boutiqueId: channel.boutiqueId, ...attributed },
    })
    const suggestedName = clean(body.name) ?? channel.name
    if (body.dryRun) {
      return {
        dryRun: true as const,
        from: channel.boutique,
        suggestedName,
        channelsInSource: siblings,
        historyOrders,
      }
    }
    const result = await this.prisma.$transaction(async (tx) => {
      const created = await tx.boutique.create({
        data: { tenantId, name: suggestedName, logo: usableLogoUrl(channel.logo) },
        select: { id: true },
      })
      await tx.salesChannel.update({ where: { id: channel.id }, data: { boutiqueId: created.id } })
      let moved = 0
      if (body.moveHistory === true) {
        const res = await tx.order.updateMany({
          where: { tenantId, boutiqueId: channel.boutiqueId, ...attributed },
          data: { boutiqueId: created.id },
        })
        moved = res.count
      }
      await this.auditChannel(
        tx,
        actor,
        tenantId,
        channel,
        'SALES_CHANNEL_SEPARATED',
        `Canal « ${channel.name} » séparé dans la boutique « ${suggestedName} »`,
        {
          fromBoutiqueId: channel.boutiqueId,
          toBoutiqueId: created.id,
          moveHistory: body.moveHistory === true,
          movedOrders: moved,
        },
      )
      return { boutiqueId: created.id, movedOrders: moved }
    })
    return { dryRun: false as const, ...result, historyOrders }
  }

  async setDefaultChannel(tenantId: string, id: string) {
    const channel = await this.prisma.salesChannel.findFirst({ where: { id, tenantId } })
    if (!channel) throw new NotFoundException('Canal introuvable')
    if (channel.archivedAt) throw new BadRequestException('Un canal archivé ne peut pas être le canal par défaut')
    if (!channel.active) throw new BadRequestException('Un canal désactivé ne peut pas être le canal par défaut')
    await this.prisma.$transaction([
      this.prisma.salesChannel.updateMany({ where: { tenantId }, data: { isDefault: false } }),
      this.prisma.salesChannel.update({ where: { id }, data: { isDefault: true } }),
    ])
    return { ok: true }
  }

  // ── Suppression / archivage / transfert ──────────────────────────────────
  //
  // Règles métier :
  // - le canal par défaut ne se supprime ni ne s’archive (changer d’abord
  //   le défaut) ;
  // - sans commandes : suppression définitive ; avec connexion, la boutique
  //   est déconnectée (jeton révoqué, webhooks supprimés côté fournisseur)
  //   après confirmation explicite ;
  // - avec commandes : pas de suppression dure — archivage (attribution
  //   conservée, connexion déconnectée) ou transfert des commandes vers un
  //   autre canal puis suppression ;
  // - les demandes de connexion en attente liées au canal sont annulées ;
  // - chaque opération écrit une entrée d’audit.

  /** Commandes attribuées au canal (rattachement direct ou via sa connexion). */
  private attributedWhere(channel: { id: string; connectionId: string | null }): Prisma.OrderWhereInput {
    return {
      OR: [
        { salesChannelId: channel.id },
        ...(channel.connectionId ? [{ connectionId: channel.connectionId }] : []),
      ],
    }
  }

  private async auditChannel(
    db: Db,
    actor: ChannelActor | undefined,
    tenantId: string,
    channel: { id: string; name: string },
    action: string,
    description: string,
    metadata: Prisma.InputJsonValue,
  ) {
    await db.auditLog.create({
      data: {
        tenantId,
        userId: actor?.userId ?? null,
        actorUserId: actor?.userId ?? null,
        userEmail: actor?.email ?? undefined,
        action,
        description,
        entityType: 'SalesChannel',
        entityId: channel.id,
        targetType: 'SalesChannel',
        targetId: channel.id,
        metadata,
      },
    })
  }

  /**
   * Déconnecte la boutique du canal côté fournisseur (révocation du jeton,
   * suppression des webhooks via l’adaptateur) puis en base. Best-effort
   * côté fournisseur : le statut local finit toujours DISCONNECTED.
   */
  private async disconnectChannelConnection(connectionId: string): Promise<void> {
    const row = await this.prisma.appConnection.findUnique({ where: { id: connectionId } })
    if (!row || row.status === 'DISCONNECTED') return
    try {
      const adapter = this.registry?.tryGet(row.provider)
      await adapter?.disconnect(row)
    } catch {
      /* best-effort : on force le statut local ci-dessous */
    }
    const after = await this.prisma.appConnection.findUnique({
      where: { id: connectionId },
      select: { status: true },
    })
    if (after && after.status !== 'DISCONNECTED') {
      await this.prisma.appConnection.update({
        where: { id: connectionId },
        data: { status: 'DISCONNECTED', lastError: null },
      })
    }
  }

  /** Annule les demandes de connexion en attente liées au canal. */
  private async cancelPendingRequests(
    db: Db,
    tenantId: string,
    channel: { integration: string; name: string; connectionId: string | null },
    connection: { provider: string; externalAccountId: string } | null,
  ) {
    const pending = [
      ConnectionRequestStatus.REQUESTED,
      ConnectionRequestStatus.IN_PROGRESS,
      ConnectionRequestStatus.READY_TO_INSTALL,
    ]
    const match: Prisma.ConnectionRequestWhereInput[] = connection
      ? [
          { connectionId: channel.connectionId! },
          { provider: connection.provider, externalAccountId: connection.externalAccountId },
        ]
      : [{ provider: channel.integration, externalAccountId: channel.name.trim().toLowerCase() }]
    await db.connectionRequest.updateMany({
      where: { tenantId, status: { in: pending }, OR: match },
      data: { status: ConnectionRequestStatus.CANCELLED, cancelledAt: new Date() },
    })
  }

  async deleteChannel(
    tenantId: string,
    id: string,
    body: {
      mode?: 'delete' | 'archive' | 'transfer'
      targetChannelId?: string
      acknowledgeDisconnect?: boolean
    },
    actor?: ChannelActor,
  ) {
    const channel = await this.prisma.salesChannel.findFirst({
      where: { id, tenantId },
      include: {
        connection: { select: { id: true, provider: true, externalAccountId: true } },
      },
    })
    if (!channel) throw new NotFoundException('Canal introuvable')
    if (channel.integration === 'manual') {
      // Canal système : requis par les commandes créées à la main, il ne
      // se supprime ni ne s’archive (quel que soit le mode demandé).
      throw new BadRequestException(
        'Le canal Manuel est requis pour les commandes créées à la main',
      )
    }
    if (channel.integration === 'pos') {
      throw new BadRequestException(
        'Le canal Point de vente est requis pour la caisse et ne peut pas être supprimé',
      )
    }
    if (channel.isDefault) {
      throw new BadRequestException(
        'Définissez un autre canal par défaut d’abord, puis réessayez.',
      )
    }

    const ordersCount = await this.prisma.order.count({
      where: { tenantId, ...this.attributedWhere(channel) },
    })
    const mode = body.mode ?? 'delete'

    if (ordersCount > 0 && mode === 'delete') {
      throw new BadRequestException(
        `Ce canal a ${ordersCount} commande(s) : l’historique doit rester attribué. Archivez le canal ou transférez ses commandes vers un autre canal.`,
      )
    }
    if (mode === 'archive' && channel.archivedAt) {
      return { ok: true, action: 'archived' as const }
    }

    let target: { id: string; name: string; boutiqueId: string } | null = null
    if (mode === 'transfer') {
      if (ordersCount === 0) {
        throw new BadRequestException('Aucune commande à transférer : supprimez simplement le canal.')
      }
      if (!body.targetChannelId) {
        throw new BadRequestException('Choisissez le canal qui recevra les commandes')
      }
      if (body.targetChannelId === id) {
        throw new BadRequestException('Le canal cible doit être un autre canal')
      }
      target = await this.prisma.salesChannel.findFirst({
        where: { id: body.targetChannelId, tenantId, archivedAt: null },
        select: { id: true, name: true, boutiqueId: true },
      })
      if (!target) throw new BadRequestException('Canal cible introuvable ou archivé')
    }

    const hasConnection = Boolean(channel.connectionId)
    if (hasConnection && body.acknowledgeDisconnect !== true) {
      throw new BadRequestException(
        'Confirmez d’abord la déconnexion de la boutique (jeton révoqué, webhooks supprimés).',
      )
    }
    if (channel.connectionId) {
      await this.disconnectChannelConnection(channel.connectionId)
    }

    const auditMeta = {
      channelName: channel.name,
      integration: channel.integration,
      ordersCount,
      disconnected: hasConnection,
      connectionId: channel.connectionId,
    }

    if (mode === 'archive') {
      await this.prisma.$transaction(async (tx) => {
        await this.cancelPendingRequests(tx, tenantId, channel, channel.connection)
        await tx.salesChannel.update({
          where: { id },
          data: { archivedAt: new Date(), active: false },
        })
        await this.auditChannel(
          tx, actor, tenantId, channel,
          'sales_channel.archived',
          `Canal « ${channel.name} » archivé (${ordersCount} commande(s) conservée(s))`,
          auditMeta,
        )
      })
      return { ok: true, action: 'archived' as const }
    }

    if (mode === 'transfer' && target) {
      const moved = await this.prisma.$transaction(async (tx) => {
        await this.cancelPendingRequests(tx, tenantId, channel, channel.connection)
        const res = await tx.order.updateMany({
          where: { tenantId, ...this.attributedWhere(channel) },
          data: { salesChannelId: target.id, boutiqueId: target.boutiqueId },
        })
        await tx.salesChannel.delete({ where: { id } })
        await this.auditChannel(
          tx, actor, tenantId, channel,
          'sales_channel.orders_transferred',
          `${res.count} commande(s) transférée(s) de « ${channel.name} » vers « ${target.name} »`,
          { ...auditMeta, targetChannelId: target.id, targetChannelName: target.name, movedCount: res.count },
        )
        await this.auditChannel(
          tx, actor, tenantId, channel,
          'sales_channel.deleted',
          `Canal « ${channel.name} » supprimé après transfert`,
          { ...auditMeta, afterTransferTo: target.id },
        )
        return res.count
      })
      return { ok: true, action: 'transferred' as const, movedCount: moved }
    }

    await this.prisma.$transaction(async (tx) => {
      await this.cancelPendingRequests(tx, tenantId, channel, channel.connection)
      await tx.salesChannel.delete({ where: { id } })
      await this.auditChannel(
        tx, actor, tenantId, channel,
        'sales_channel.deleted',
        `Canal « ${channel.name} » supprimé`,
        auditMeta,
      )
    })
    return { ok: true, action: 'deleted' as const }
  }

  async restoreChannel(tenantId: string, id: string, actor?: ChannelActor) {
    const channel = await this.prisma.salesChannel.findFirst({ where: { id, tenantId } })
    if (!channel) throw new NotFoundException('Canal introuvable')
    if (!channel.archivedAt) return { ok: true }
    await this.prisma.$transaction(async (tx) => {
      await tx.salesChannel.update({
        where: { id },
        data: { archivedAt: null, active: true },
      })
      await this.auditChannel(
        tx, actor, tenantId, channel,
        'sales_channel.restored',
        `Canal « ${channel.name} » restauré`,
        { channelName: channel.name, integration: channel.integration },
      )
    })
    return { ok: true }
  }

  // ── Vue détaillée d’une connexion de canal (page « Gérer la connexion ») ──

  async channelOverview(tenantId: string, channelId: string) {
    const channel = await this.prisma.salesChannel.findFirst({
      where: { id: channelId, tenantId },
      include: {
        boutique: { select: { id: true, name: true } },
        connection: true,
      },
    })
    if (!channel) throw new NotFoundException('Canal introuvable')

    const connection = channel.connection
    // Commandes du canal : via salesChannelId, ou via la connexion pour
    // les commandes anciennes pas encore rattachées au canal.
    const orderWhere: Prisma.OrderWhereInput = connection
      ? {
          tenantId,
          OR: [{ salesChannelId: channel.id }, { connectionId: connection.id }],
        }
      : { tenantId, salesChannelId: channel.id }

    const now = new Date()
    const startToday = new Date(now)
    startToday.setHours(0, 0, 0, 0)
    const start7 = new Date(now.getTime() - 7 * 86_400_000)
    const start14 = new Date(now.getTime() - 14 * 86_400_000)

    const [
      ordersToday,
      ordersTotal,
      orders7d,
      ordersPrev7d,
      lastOrder,
      productsSynced,
      unmappedCount,
      invSettings,
    ] = await Promise.all([
      this.prisma.order.count({ where: { ...orderWhere, createdAt: { gte: startToday } } }),
      this.prisma.order.count({ where: orderWhere }),
      this.prisma.order.count({ where: { ...orderWhere, createdAt: { gte: start7 } } }),
      this.prisma.order.count({
        where: { ...orderWhere, createdAt: { gte: start14, lt: start7 } },
      }),
      this.prisma.order.findFirst({
        where: orderWhere,
        orderBy: { createdAt: 'desc' },
        select: { id: true, externalNumber: true, createdAt: true },
      }),
      connection
        ? this.prisma.channelProduct.count({ where: { connectionId: connection.id } })
        : Promise.resolve(0),
      connection
        ? this.prisma.productMapping.count({
            where: { connectionId: connection.id, variantId: null, active: true },
          })
        : Promise.resolve(0),
      this.prisma.tenantInventorySettings.findUnique({
        where: { tenantId },
        select: { stockSourceMode: true },
      }),
    ])

    // Série 14 jours (jours vides à 0).
    const dayStart = new Date(now)
    dayStart.setHours(0, 0, 0, 0)
    dayStart.setDate(dayStart.getDate() - 13)
    const dailyRows = await this.prisma.$queryRaw<Array<{ day: Date; count: bigint }>>`
      SELECT date_trunc('day', "createdAt") AS day, COUNT(*)::bigint AS count
      FROM "Order"
      WHERE "tenantId" = ${tenantId}
        AND "createdAt" >= ${dayStart}
        AND (
          "salesChannelId" = ${channel.id}
          ${connection ? Prisma.sql`OR "connectionId" = ${connection.id}` : Prisma.empty}
        )
      GROUP BY 1
      ORDER BY 1
    `
    const byDay = new Map(
      dailyRows.map((r) => [new Date(r.day).toDateString(), Number(r.count)]),
    )
    const daily = Array.from({ length: 14 }, (_, i) => {
      const d = new Date(dayStart)
      d.setDate(d.getDate() + i)
      return { date: d.toISOString(), count: byDay.get(d.toDateString()) ?? 0 }
    })

    // Activité récente, en français simple.
    type Activity = {
      kind: 'order' | 'catalog' | 'stock'
      label: string
      at: Date
      orderId?: string
    }
    const activity: Activity[] = []
    const recentOrders = await this.prisma.order.findMany({
      where: orderWhere,
      orderBy: { createdAt: 'desc' },
      take: 8,
      select: { id: true, externalNumber: true, createdAt: true },
    })
    for (const o of recentOrders) {
      activity.push({
        kind: 'order',
        label: `Commande ${o.externalNumber ? `#${o.externalNumber}` : ''} reçue`.replace('  ', ' '),
        at: o.createdAt,
        orderId: o.id,
      })
    }
    if (connection && productsSynced > 0) {
      const latestProduct = await this.prisma.channelProduct.findFirst({
        where: { connectionId: connection.id },
        orderBy: { updatedAt: 'desc' },
        select: { updatedAt: true },
      })
      if (latestProduct) {
        activity.push({
          kind: 'catalog',
          label: `Catalogue synchronisé — ${productsSynced} produit${productsSynced > 1 ? 's' : ''}`,
          at: latestProduct.updatedAt,
        })
      }
    }
    const lastMovement = await this.prisma.inventoryMovement.findFirst({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    })
    if (lastMovement) {
      activity.push({ kind: 'stock', label: 'Stock mis à jour', at: lastMovement.createdAt })
    }
    activity.sort((a, b) => b.at.getTime() - a.at.getTime())

    // Étapes « En attente » visibles proposées pour les commandes entrantes.
    const incomingStages = await this.prisma.orderStage.findMany({
      where: { tenantId, globalStatus: 'PENDING', enabled: true, hidden: false },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, nameI18n: true, globalStatus: true, isDefault: true },
    })

    // Carte santé marchande (mêmes règles que la page Apps).
    const card = connection
      ? buildMerchantConnectionCard(connection, { ordersToday, ordersTotal, productsSynced })
      : null

    const lastSyncMs = Math.max(
      connection?.lastSyncAt?.getTime() ?? 0,
      connection?.lastReconciledAt?.getTime() ?? 0,
    )
    const webhookMs = connection?.lastWebhookAt?.getTime() ?? 0
    const stockFromChannel = invSettings?.stockSourceMode === StockSourceMode.CHANNEL
    type HealthState = 'ok' | 'warn' | 'error'
    const healthFor = (ok: boolean, warn: boolean): HealthState => (ok ? 'ok' : warn ? 'warn' : 'error')
    const health = connection
      ? {
          ordersReception: healthFor(
            connection.status === 'CONNECTED' &&
              (ordersToday > 0 || webhookMs > 0 || lastSyncMs > Date.now() - 24 * 3_600_000),
            connection.status === 'CONNECTED' || connection.status === 'PENDING',
          ),
          catalogSync: healthFor(
            productsSynced > 0 && lastSyncMs > Date.now() - 24 * 3_600_000,
            productsSynced > 0 || connection.status === 'PENDING',
          ),
          stock: stockFromChannel
            ? {
                visible: true,
                state: healthFor(
                  lastSyncMs > Date.now() - 24 * 3_600_000 && connection.status === 'CONNECTED',
                  connection.status === 'CONNECTED' || connection.status === 'PENDING',
                ),
              }
            : { visible: false, state: 'ok' as HealthState },
          permissions: healthFor(
            connection.status === 'CONNECTED' && (connection.authFailureCount ?? 0) === 0,
            connection.status === 'PENDING',
          ),
        }
      : null

    return {
      channel: {
        id: channel.id,
        name: channel.name,
        integration: channel.integration,
        logo: usableLogoUrl(channel.logo),
        isDefault: channel.isDefault,
        isSystem: channel.integration === 'manual' || channel.integration === 'pos',
        hiddenFromFilters: channel.hiddenFromFilters,
        active: channel.active,
        incomingStageId: channel.incomingStageId,
        boutique: channel.boutique,
        ordersCount: ordersTotal,
        createdAt: channel.createdAt.toISOString(),
      },
      incomingStages: incomingStages.map((s) => ({
        id: s.id,
        name: s.name,
        nameI18n: sanitizeStageNameI18n(s.nameI18n),
        globalStatus: s.globalStatus,
        isDefault: s.isDefault,
      })),
      connection: connection
        ? {
            id: connection.id,
            provider: connection.provider,
            status: connection.status,
            externalAccountId: connection.externalAccountId,
            name: connection.name,
            createdAt: connection.createdAt.toISOString(),
            lastSyncAt: connection.lastSyncAt?.toISOString() ?? null,
            lastWebhookAt: connection.lastWebhookAt?.toISOString() ?? null,
            lastError: rewriteShopifyProtectedCustomerDataError(connection.lastError),
            displayStatus: card?.displayStatus ?? 'disconnected',
            health: card?.health ?? 'disconnected',
            healthMessage: card?.healthMessage ?? '',
            needsReconnect: card?.needsReconnect ?? false,
            lastUpdatedAt: card?.lastUpdatedAt ?? null,
            missedByWebhook: card?.missedByWebhook ?? 0,
          }
        : null,
      kpis: {
        ordersToday,
        orders7d,
        ordersPrev7d,
        deltaPct:
          ordersPrev7d > 0 ? Math.round(((orders7d - ordersPrev7d) / ordersPrev7d) * 100) : null,
        productsSynced,
        lastOrderAt: lastOrder?.createdAt.toISOString() ?? null,
        lastOrderNumber: lastOrder?.externalNumber ?? null,
      },
      daily,
      activity: activity.slice(0, 10).map((a) => ({
        kind: a.kind,
        label: a.label,
        at: a.at.toISOString(),
        orderId: a.orderId ?? null,
      })),
      health,
      unmappedCount,
    }
  }

  // ── Options légères (filtres commandes, formulaire manuel) ───────────────

  /** `boutiqueIds` (StoreAccessService scope) narrows stores and channels for store-restricted members. */
  async listOptions(tenantId: string, scope?: { boutiqueIds?: string[] }) {
    const [boutiquesRaw, channelsRaw] = await Promise.all([
      this.prisma.boutique.findMany({
        where: { tenantId, ...(scope?.boutiqueIds ? { id: { in: scope.boutiqueIds } } : {}) },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        select: { id: true, name: true, isDefault: true, logo: true, color: true },
      }),
      this.prisma.salesChannel.findMany({
        where: { tenantId, archivedAt: null, ...(scope?.boutiqueIds ? { boutiqueId: { in: scope.boutiqueIds } } : {}) },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          name: true,
          integration: true,
          boutiqueId: true,
          isDefault: true,
          active: true,
          hiddenFromFilters: true,
          logo: true,
          connection: {
            select: {
              externalAccountId: true,
              provider: true,
              status: true,
            },
          },
        },
      }),
    ])
    const boutiques = boutiquesRaw.map((b) => {
      const shopifyChannel =
        channelsRaw.find(
          (c) =>
            c.boutiqueId === b.id &&
            c.integration === 'shopify' &&
            c.connection?.status === 'CONNECTED' &&
            Boolean(c.connection.externalAccountId),
        ) ??
        channelsRaw.find(
          (c) =>
            c.boutiqueId === b.id &&
            c.integration === 'shopify' &&
            Boolean(c.connection?.externalAccountId),
        )
      return {
        id: b.id,
        name: b.name,
        isDefault: b.isDefault,
        logo: usableLogoUrl(b.logo) ?? usableLogoUrl(shopifyChannel?.logo) ?? null,
        color: b.color,
        shopDomain: shopifyChannel?.connection?.externalAccountId ?? null,
      }
    })
    const channels = channelsRaw.map(({ logo: _logo, connection: _connection, ...rest }) => rest)
    const pendingStores = scope?.boutiqueIds ? [] : await this.listPendingStores(tenantId, channelsRaw)
    return { boutiques, channels, pendingStores, restricted: Boolean(scope?.boutiqueIds) }
  }

  /**
   * Shopify stores requested in this workspace but not connected yet (each store = its own custom app,
   * credentials registered by our team). Shown in the store menu as « En attente de connexion ».
   */
  private async listPendingStores(
    tenantId: string,
    channels: Array<{ integration: string; connection: { externalAccountId: string; status: string } | null }>,
  ): Promise<Array<{ requestId: string; shopDomain: string; status: ConnectionRequestStatus }>> {
    const requests = await this.prisma.connectionRequest.findMany({
      where: {
        tenantId,
        provider: 'shopify',
        status: {
          in: [
            ConnectionRequestStatus.REQUESTED,
            ConnectionRequestStatus.IN_PROGRESS,
            ConnectionRequestStatus.READY_TO_INSTALL,
          ],
        },
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true, externalAccountId: true, status: true },
    })
    const connected = new Set(
      channels
        .filter((c) => c.integration === 'shopify' && c.connection?.status === 'CONNECTED')
        .map((c) => c.connection!.externalAccountId.toLowerCase()),
    )
    const seen = new Set<string>()
    return requests
      .filter((r) => {
        const shop = r.externalAccountId.toLowerCase()
        if (connected.has(shop) || seen.has(shop)) return false
        seen.add(shop)
        return true
      })
      .map((r) => ({ requestId: r.id, shopDomain: r.externalAccountId, status: r.status }))
  }
}
