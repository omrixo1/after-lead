import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { MembershipRole, OrderStatus, ShippingCostSource } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import {
  DEFAULT_DISCREPANCY_THRESHOLD_TND,
  estimateFromVersion,
  hasCostDiscrepancy,
  relanceChargeForAttempt,
  round3,
  sumShippingTotal,
  type TariffVersionInput,
} from './shipping-cost.logic'
import { ShippingTariffService, type TariffScope } from './shipping-tariff.service'
import { moneyText } from '../common/money-text'

const MANAGERS = new Set<MembershipRole>([MembershipRole.OWNER, MembershipRole.TENANT_ADMIN])

const FINAL_STATUSES: OrderStatus[] = [
  OrderStatus.DELIVERED,
  OrderStatus.RETURNED,
  OrderStatus.CANCELLED,
]

@Injectable()
export class ShippingCostService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tariffs: ShippingTariffService,
  ) {}

  scopeForOrder(order: {
    carrierAccountId?: string | null
    fulfillmentAccountId?: string | null
    carrier?: string | null
  }): TariffScope {
    if (order.carrierAccountId) return { carrierAccountId: order.carrierAccountId }
    if (order.fulfillmentAccountId) return { fulfillmentAccountId: order.fulfillmentAccountId }
    return { scopeKey: 'internal' }
  }

  /**
   * Remplit les coûts depuis la grille (ESTIMATE) à la création d’expédition.
   * N’écrase pas une source MANUAL.
   */
  async applyEstimateFromTariff(
    orderId: string,
    opts?: { carrierAccountId?: string | null; at?: Date },
  ): Promise<void> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } })
    if (!order) return
    if (order.deliveryFeeSource === ShippingCostSource.MANUAL) return

    const scope: TariffScope = opts?.carrierAccountId
      ? { carrierAccountId: opts.carrierAccountId }
      : this.scopeForOrder({
          carrierAccountId: opts?.carrierAccountId ?? order.carrierAccountId,
          fulfillmentAccountId: order.fulfillmentAccountId,
          carrier: order.carrier,
        })

    const at = opts?.at ?? order.shipmentSyncedAt ?? order.createdAt ?? new Date()
    const estimate = await this.tariffs.estimateForOrder(
      order.tenantId,
      scope,
      order.shippingGov,
      order.shippingCity,
      at,
    )
    if (!estimate) return

    const deliveryFee = estimate.deliveryFee
    const returnFee =
      order.returnFeeSource === ShippingCostSource.MANUAL && order.returnFee != null
        ? Number(order.returnFee)
        : estimate.returnFee
    const relanceFees =
      order.relanceFeesSource === ShippingCostSource.MANUAL && order.relanceFees != null
        ? Number(order.relanceFees)
        : 0
    const otherFees =
      order.otherFeesSource === ShippingCostSource.MANUAL && order.otherFees != null
        ? Number(order.otherFees)
        : Number(order.otherFees ?? 0)

    await this.prisma.order.update({
      where: { id: orderId },
      data: {
        deliveryFee,
        deliveryFeeSource: ShippingCostSource.ESTIMATE,
        returnFee,
        returnFeeSource:
          order.returnFeeSource === ShippingCostSource.MANUAL
            ? ShippingCostSource.MANUAL
            : ShippingCostSource.ESTIMATE,
        relanceFees,
        relanceFeesSource:
          order.relanceFeesSource === ShippingCostSource.MANUAL
            ? ShippingCostSource.MANUAL
            : ShippingCostSource.ESTIMATE,
        otherFees,
        shippingTotalCost: sumShippingTotal({
          deliveryFee,
          returnFee,
          relanceFees,
          otherFees,
        }),
        tariffVersionId: estimate.tariffVersionId,
      },
    })
  }

  /**
   * Override API du frais de livraison (Intigo delivery_fee).
   * Conserve MANUAL ; calcule l’écart vs estimé (grille ou valeur ESTIMATE).
   */
  async applyApiDeliveryFee(
    orderId: string,
    apiFeeRaw: number | string | null | undefined,
  ): Promise<void> {
    const apiFee = Number(apiFeeRaw)
    if (!Number.isFinite(apiFee) || apiFee < 0) return

    const order = await this.prisma.order.findUnique({ where: { id: orderId } })
    if (!order) return
    if (order.deliveryFeeSource === ShippingCostSource.MANUAL) return

    const fee = round3(apiFee)
    let estimate: number | null = null
    if (order.deliveryFeeSource === ShippingCostSource.ESTIMATE && order.deliveryFee != null) {
      estimate = Number(order.deliveryFee)
    } else if (order.tariffVersionId) {
      const version = await this.loadVersionInput(order.tariffVersionId)
      if (version) {
        estimate = estimateFromVersion(version, order.shippingGov, order.shippingCity).deliveryFee
      }
    }

    const threshold = await this.discrepancyThreshold(order.tenantId)
    const disc = hasCostDiscrepancy(estimate, fee, threshold)

    let returnFee = order.returnFee != null ? Number(order.returnFee) : null
    let returnFeeSource = order.returnFeeSource
    if (
      order.tariffVersionId &&
      (order.returnFeeSource === ShippingCostSource.ESTIMATE || order.returnFeeSource == null)
    ) {
      const version = await this.loadVersionInput(order.tariffVersionId)
      if (version?.returnFeeSameAsDelivery) {
        returnFee = fee
        returnFeeSource = ShippingCostSource.API
      }
    }

    const relanceFees = order.relanceFees != null ? Number(order.relanceFees) : 0
    const otherFees = order.otherFees != null ? Number(order.otherFees) : 0

    await this.prisma.order.update({
      where: { id: orderId },
      data: {
        deliveryFee: fee,
        deliveryFeeSource: ShippingCostSource.API,
        ...(returnFee != null
          ? { returnFee, returnFeeSource: returnFeeSource ?? ShippingCostSource.API }
          : {}),
        shippingTotalCost: sumShippingTotal({
          deliveryFee: fee,
          returnFee,
          relanceFees,
          otherFees,
        }),
        apiFetchedAt: new Date(),
        costDiscrepancy: disc.flag,
        costDiscrepancyAmount: disc.amount,
      },
    })
  }

  /** Statuts finaux → rafraîchir le coût API si fourni. */
  isFinalStatus(status: OrderStatus): boolean {
    return FINAL_STATUSES.includes(status)
  }

  /**
   * Enregistre une relance acceptée : frais API si connu, sinon grille
   * (N gratuites puis montant fixe). Cumul dans relanceFees.
   */
  async recordRelanceFee(
    orderId: string,
    opts: { apiFee?: number | null; attemptNumber?: number },
  ): Promise<void> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } })
    if (!order) return
    if (order.relanceFeesSource === ShippingCostSource.MANUAL) return

    let charge = 0
    let source: ShippingCostSource = ShippingCostSource.ESTIMATE
    if (opts.apiFee != null && Number.isFinite(opts.apiFee) && opts.apiFee >= 0) {
      charge = round3(opts.apiFee)
      source = ShippingCostSource.API
    } else {
      const attempt =
        opts.attemptNumber ??
        Math.max(1, (order.deliveryAttempts ?? 0) + 1)
      let free = 2
      let fee = 0
      if (order.tariffVersionId) {
        const version = await this.loadVersionInput(order.tariffVersionId)
        if (version) {
          free = version.relanceFreeCount
          fee = version.relanceFee
        }
      }
      charge = relanceChargeForAttempt(attempt, free, fee)
      source = ShippingCostSource.ESTIMATE
    }

    const prev = order.relanceFees != null ? Number(order.relanceFees) : 0
    const relanceFees = round3(prev + charge)
    const deliveryFee = order.deliveryFee != null ? Number(order.deliveryFee) : 0
    const returnFee = order.returnFee != null ? Number(order.returnFee) : 0
    const otherFees = order.otherFees != null ? Number(order.otherFees) : 0

    await this.prisma.order.update({
      where: { id: orderId },
      data: {
        relanceFees,
        relanceFeesSource: source,
        shippingTotalCost: sumShippingTotal({
          deliveryFee,
          returnFee,
          relanceFees,
          otherFees,
        }),
        ...(source === ShippingCostSource.API ? { apiFetchedAt: new Date() } : {}),
      },
    })
  }

  /** Correction manuelle OWNER / TENANT_ADMIN + audit. */
  async manualOverride(
    tenantId: string,
    orderId: string,
    role: MembershipRole,
    actor: { userId: string; email?: string | null },
    patch: {
      deliveryFee?: number | null
      returnFee?: number | null
      relanceFees?: number | null
      otherFees?: number | null
    },
  ) {
    if (!MANAGERS.has(role)) throw new ForbiddenException(apiMessage('shipping.adminOnly'))
    const order = await this.prisma.order.findFirst({ where: { id: orderId, tenantId } })
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))

    for (const [key, val] of Object.entries(patch)) {
      if (val != null && (!Number.isFinite(val) || val < 0)) {
        throw new BadRequestException(apiMessage('common.invalid', { field: key }))
      }
    }

    const deliveryFee =
      patch.deliveryFee !== undefined
        ? patch.deliveryFee
        : order.deliveryFee != null
          ? Number(order.deliveryFee)
          : null
    const returnFee =
      patch.returnFee !== undefined
        ? patch.returnFee
        : order.returnFee != null
          ? Number(order.returnFee)
          : null
    const relanceFees =
      patch.relanceFees !== undefined
        ? patch.relanceFees
        : order.relanceFees != null
          ? Number(order.relanceFees)
          : null
    const otherFees =
      patch.otherFees !== undefined
        ? patch.otherFees
        : order.otherFees != null
          ? Number(order.otherFees)
          : null

    const data: Record<string, unknown> = {
      shippingTotalCost: sumShippingTotal({
        deliveryFee,
        returnFee,
        relanceFees,
        otherFees,
      }),
      costDiscrepancy: false,
      costDiscrepancyAmount: null,
    }
    if (patch.deliveryFee !== undefined) {
      data.deliveryFee = patch.deliveryFee
      data.deliveryFeeSource = ShippingCostSource.MANUAL
    }
    if (patch.returnFee !== undefined) {
      data.returnFee = patch.returnFee
      data.returnFeeSource = ShippingCostSource.MANUAL
    }
    if (patch.relanceFees !== undefined) {
      data.relanceFees = patch.relanceFees
      data.relanceFeesSource = ShippingCostSource.MANUAL
    }
    if (patch.otherFees !== undefined) {
      data.otherFees = patch.otherFees
      data.otherFeesSource = ShippingCostSource.MANUAL
    }

    await this.prisma.order.update({ where: { id: orderId }, data })
    await this.prisma.auditLog
      .create({
        data: {
          tenantId,
          userId: actor.userId,
          actorUserId: actor.userId,
          userEmail: actor.email ?? undefined,
          action: 'shipping.cost_manual',
          description: 'Correction manuelle des frais d’expédition',
          entityType: 'Order',
          entityId: orderId,
          metadata: {
            before: {
              deliveryFee: order.deliveryFee != null ? Number(order.deliveryFee) : null,
              returnFee: order.returnFee != null ? Number(order.returnFee) : null,
              relanceFees: order.relanceFees != null ? Number(order.relanceFees) : null,
              otherFees: order.otherFees != null ? Number(order.otherFees) : null,
            },
            after: patch,
          } as object,
        },
      })
      .catch(() => undefined)

    return this.costSnapshot(orderId)
  }

  async costSnapshot(orderId: string) {
    const o = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        deliveryFee: true,
        returnFee: true,
        relanceFees: true,
        otherFees: true,
        shippingTotalCost: true,
        deliveryFeeSource: true,
        returnFeeSource: true,
        relanceFeesSource: true,
        otherFeesSource: true,
        tariffVersionId: true,
        apiFetchedAt: true,
        costDiscrepancy: true,
        costDiscrepancyAmount: true,
      },
    })
    if (!o) return null
    return {
      deliveryFee: o.deliveryFee != null ? Number(o.deliveryFee) : null,
      returnFee: o.returnFee != null ? Number(o.returnFee) : null,
      relanceFees: o.relanceFees != null ? Number(o.relanceFees) : null,
      otherFees: o.otherFees != null ? Number(o.otherFees) : null,
      totalCost: o.shippingTotalCost != null ? Number(o.shippingTotalCost) : null,
      deliveryFeeSource: o.deliveryFeeSource,
      returnFeeSource: o.returnFeeSource,
      relanceFeesSource: o.relanceFeesSource,
      otherFeesSource: o.otherFeesSource,
      tariffVersionId: o.tariffVersionId,
      apiFetchedAt: o.apiFetchedAt?.toISOString() ?? null,
      costDiscrepancy: o.costDiscrepancy,
      costDiscrepancyAmount:
        o.costDiscrepancyAmount != null ? Number(o.costDiscrepancyAmount) : null,
    }
  }

  async listDiscrepancies(tenantId: string, take = 50) {
    const rows = await this.prisma.order.findMany({
      where: { tenantId, costDiscrepancy: true },
      orderBy: { updatedAt: 'desc' },
      take,
      select: {
        id: true,
        externalNumber: true,
        shippingGov: true,
        shippingCity: true,
        carrier: true,
        deliveryFee: true,
        deliveryFeeSource: true,
        costDiscrepancyAmount: true,
        tariffVersionId: true,
        updatedAt: true,
      },
    })
    return rows.map((r) => ({
      orderId: r.id,
      externalNumber: r.externalNumber,
      governorate: r.shippingGov,
      delegation: r.shippingCity,
      carrier: r.carrier,
      deliveryFee: r.deliveryFee != null ? Number(r.deliveryFee) : null,
      deliveryFeeSource: r.deliveryFeeSource,
      discrepancyAmount: r.costDiscrepancyAmount != null ? Number(r.costDiscrepancyAmount) : null,
      updatedAt: r.updatedAt.toISOString(),
    }))
  }

  /** Suggestions : même écart répété sur un gouvernorat. */
  async repeatedGapSuggestions(tenantId: string, minCount = 3) {
    const rows = await this.prisma.order.findMany({
      where: { tenantId, costDiscrepancy: true, shippingGov: { not: null } },
      select: {
        shippingGov: true,
        costDiscrepancyAmount: true,
        carrierAccountId: true,
      },
      take: 500,
    })
    const map = new Map<
      string,
      { governorate: string; carrierAccountId: string | null; count: number; avgGap: number }
    >()
    for (const r of rows) {
      const gov = (r.shippingGov ?? '').trim()
      if (!gov) continue
      const key = `${r.carrierAccountId ?? 'none'}|${gov}`
      const prev = map.get(key)
      const gap = r.costDiscrepancyAmount != null ? Number(r.costDiscrepancyAmount) : 0
      if (prev) {
        prev.count += 1
        prev.avgGap = round3((prev.avgGap * (prev.count - 1) + gap) / prev.count)
      } else {
        map.set(key, {
          governorate: gov,
          carrierAccountId: r.carrierAccountId,
          count: 1,
          avgGap: gap,
        })
      }
    }
    return [...map.values()]
      .filter((x) => x.count >= minCount)
      .sort((a, b) => b.count - a.count)
      .map((x) => ({
        ...x,
        suggestion: `Mettre à jour la grille pour ${x.governorate} (écart moyen ${moneyText(x.avgGap)} sur ${x.count} colis)`,
      }))
  }

  async discrepancyThreshold(tenantId: string): Promise<number> {
    const row = await this.prisma.tenantShippingSettings.findUnique({
      where: { tenantId },
      select: { costDiscrepancyThresholdTnd: true },
    })
    if (row?.costDiscrepancyThresholdTnd != null) {
      return Number(row.costDiscrepancyThresholdTnd)
    }
    return DEFAULT_DISCREPANCY_THRESHOLD_TND
  }

  private async loadVersionInput(versionId: string): Promise<TariffVersionInput | null> {
    const v = await this.prisma.shippingTariffVersion.findUnique({
      where: { id: versionId },
      include: { zones: true },
    })
    if (!v) return null
    return {
      id: v.id,
      validFrom: v.validFrom,
      baseDeliveryFee: Number(v.baseDeliveryFee),
      returnFeeSameAsDelivery: v.returnFeeSameAsDelivery,
      returnFee: v.returnFee != null ? Number(v.returnFee) : null,
      relanceFreeCount: v.relanceFreeCount,
      relanceFee: Number(v.relanceFee),
      zones: v.zones.map((z) => ({
        governorate: z.governorate,
        delegation: z.delegation,
        deliveryFee: Number(z.deliveryFee),
      })),
    }
  }
}
