import { BadRequestException, Injectable } from '@nestjs/common'
import { OrderStatus } from '@prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { normalizeShipperToken } from './shipper/shipper-status'

/**
 * Statuts normalisés qu’un transporteur peut produire et que le marchand peut
 * associer à ses étapes visibles (« Carrier Stages », façon eGrow).
 */
export const CARRIER_MAPPABLE_STATUSES: OrderStatus[] = [
  OrderStatus.AT_FULFILLMENT,
  OrderStatus.SHIPPED,
  OrderStatus.OUT_FOR_DELIVERY,
  OrderStatus.DELIVERY_FAILED,
  OrderStatus.DELIVERED,
  OrderStatus.PAID,
  OrderStatus.RETURN_IN_TRANSIT,
  OrderStatus.RETURNED,
  OrderStatus.CANCELLED,
]

export type CarrierStageMappingInput = {
  accountId: string | null
  globalStatus: OrderStatus
  rawStatus?: string | null
  stageId: string | null
}

/**
 * Correspondance statut transporteur → étape marchande.
 *
 * Le mapping brut → statut global reste FIXE par provider (ex. table Shipper),
 * non éditable. Ici le marchand choisit seulement, par statut normalisé (et en
 * avancé par statut brut précis), quelle étape VISIBLE de ce statut la commande
 * doit rejoindre :
 *   brut du compte > statut du compte > statut par défaut (toutes sociétés).
 * Sans mapping (ou étape supprimée/désactivée/mauvais statut), on renvoie null
 * et `OrderTransitionService` applique l’étape par défaut du statut.
 */
@Injectable()
export class CarrierStageMappingService {
  constructor(private readonly prisma: PrismaService) {}

  async listForTenant(tenantId: string) {
    const rows = await this.prisma.carrierStageMapping.findMany({
      where: { tenantId },
      select: { id: true, accountId: true, globalStatus: true, rawStatus: true, stageId: true },
      orderBy: [{ globalStatus: 'asc' }, { rawStatus: 'asc' }],
    })
    return { items: rows }
  }

  /** Définit (ou efface si stageId null) un mapping. */
  async setMapping(tenantId: string, input: CarrierStageMappingInput) {
    if (!CARRIER_MAPPABLE_STATUSES.includes(input.globalStatus)) {
      throw new BadRequestException('Statut non mappable')
    }
    const rawStatus = input.rawStatus ? normalizeShipperToken(input.rawStatus) : null
    if (input.accountId) {
      // Le compte peut être un FulfillmentAccount (Shipper…) ou un
      // CarrierAccount (Intigo…) du même tenant.
      const [fulfillmentAccount, carrierAccount] = await Promise.all([
        this.prisma.fulfillmentAccount.findFirst({
          where: { id: input.accountId, tenantId },
          select: { id: true },
        }),
        this.prisma.carrierAccount.findFirst({
          where: { id: input.accountId, tenantId },
          select: { id: true },
        }),
      ])
      if (!fulfillmentAccount && !carrierAccount) throw new BadRequestException('Compte introuvable')
    }
    if (input.stageId) {
      const stage = await this.prisma.orderStage.findFirst({
        where: { id: input.stageId, tenantId, globalStatus: input.globalStatus },
        select: { id: true },
      })
      if (!stage) throw new BadRequestException('Étape introuvable pour ce statut')
    }
    const where = {
      tenantId,
      accountId: input.accountId,
      globalStatus: input.globalStatus,
      rawStatus,
    }
    await this.prisma.carrierStageMapping.deleteMany({ where })
    if (!input.stageId) return { cleared: true }
    const row = await this.prisma.carrierStageMapping.create({
      data: { ...where, stageId: input.stageId },
      select: { id: true, accountId: true, globalStatus: true, rawStatus: true, stageId: true },
    })
    return row
  }

  /**
   * Étape cible pour un événement transporteur, ou null (= défaut du statut).
   * Une étape supprimée (mapping en cascade), désactivée ou d’un autre statut
   * est ignorée : on descend la chaîne de priorité.
   */
  async resolveStageId(
    tenantId: string,
    accountId: string | null,
    globalStatus: OrderStatus,
    rawStatus?: string | null,
  ): Promise<string | null> {
    const rawToken = rawStatus ? normalizeShipperToken(rawStatus) : null
    const scopes: Array<{ accountId: string | null; rawStatus: string | null }> = []
    if (accountId && rawToken) scopes.push({ accountId, rawStatus: rawToken })
    if (accountId) scopes.push({ accountId, rawStatus: null })
    // Portée « toutes sociétés » par statut brut : utilisée par les carriers
    // sans FulfillmentAccount (ex. Intigo via CarrierAccount).
    if (rawToken) scopes.push({ accountId: null, rawStatus: rawToken })
    scopes.push({ accountId: null, rawStatus: null })
    for (const scope of scopes) {
      const row = await this.prisma.carrierStageMapping.findFirst({
        where: { tenantId, ...scope, globalStatus },
        select: { stageId: true },
      })
      if (!row) continue
      const stage = await this.prisma.orderStage.findFirst({
        where: { id: row.stageId, tenantId, globalStatus, enabled: true },
        select: { id: true },
      })
      if (stage) return stage.id
    }
    return null
  }
}
