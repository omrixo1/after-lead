import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { MembershipRole, Prisma } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import {
  DEFAULT_BASE_DELIVERY_FEE,
  DEFAULT_RELANCE_FREE_COUNT,
  type TariffVersionInput,
  estimateFromVersion,
  pickVersionAt,
} from './shipping-cost.logic'

const MANAGERS = new Set<MembershipRole>([MembershipRole.OWNER, MembershipRole.TENANT_ADMIN])

export type TariffScope = {
  carrierAccountId?: string | null
  fulfillmentAccountId?: string | null
  /** « internal » pour Sans transporteur. */
  scopeKey?: string | null
}

export type TariffZoneView = {
  id: string
  governorate: string
  delegation: string | null
  deliveryFee: number
}

export type TariffVersionView = {
  id: string
  validFrom: string
  baseDeliveryFee: number
  returnFeeSameAsDelivery: boolean
  returnFee: number | null
  relanceFreeCount: number
  relanceFee: number
  zones: TariffZoneView[]
}

export type TariffView = {
  id: string
  carrierAccountId: string | null
  fulfillmentAccountId: string | null
  scopeKey: string | null
  current: TariffVersionView | null
  versions: TariffVersionView[]
}

@Injectable()
export class ShippingTariffService {
  constructor(private readonly prisma: PrismaService) {}

  /** Garantit une grille + version initiale (base 7.000) pour le scope. */
  async ensureTariff(tenantId: string, scope: TariffScope) {
    const existing = await this.findTariffRow(tenantId, scope)
    if (existing) return existing
    return this.prisma.shippingTariff.create({
      data: {
        tenantId,
        carrierAccountId: scope.carrierAccountId ?? null,
        fulfillmentAccountId: scope.fulfillmentAccountId ?? null,
        scopeKey: scope.scopeKey ?? null,
        updatedAt: new Date(),
        versions: {
          create: {
            validFrom: new Date(0),
            baseDeliveryFee: DEFAULT_BASE_DELIVERY_FEE,
            returnFeeSameAsDelivery: true,
            returnFee: null,
            relanceFreeCount: DEFAULT_RELANCE_FREE_COUNT,
            relanceFee: 0,
          },
        },
      },
      include: { versions: { include: { zones: true }, orderBy: { validFrom: 'desc' } } },
    })
  }

  async getOrCreateView(tenantId: string, scope: TariffScope): Promise<TariffView> {
    const row = await this.ensureTariff(tenantId, scope)
    return this.toView(row)
  }

  async listForTenant(tenantId: string): Promise<TariffView[]> {
    const rows = await this.prisma.shippingTariff.findMany({
      where: { tenantId },
      include: { versions: { include: { zones: true }, orderBy: { validFrom: 'desc' } } },
      orderBy: { updatedAt: 'desc' },
    })
    return rows.map((r) => this.toView(r))
  }

  /**
   * Publie une nouvelle version (validFrom = now ou date fournie).
   * Pas de % — montants fixes uniquement.
   */
  async publishVersion(
    tenantId: string,
    scope: TariffScope,
    input: {
      validFrom?: string | Date
      baseDeliveryFee: number
      returnFeeSameAsDelivery: boolean
      returnFee?: number | null
      relanceFreeCount: number
      relanceFee: number
      zones?: Array<{ governorate: string; delegation?: string | null; deliveryFee: number }>
    },
    role: MembershipRole,
  ): Promise<TariffView> {
    if (!MANAGERS.has(role)) throw new ForbiddenException(apiMessage('shipping.adminOnly'))
    this.assertFees(input)
    const tariff = await this.ensureTariff(tenantId, scope)
    const validFrom = input.validFrom ? new Date(input.validFrom) : new Date()
    if (Number.isNaN(validFrom.getTime())) {
      throw new BadRequestException(apiMessage('common.invalid', { field: 'validFrom' }))
    }
    await this.prisma.shippingTariffVersion.create({
      data: {
        tariffId: tariff.id,
        validFrom,
        baseDeliveryFee: input.baseDeliveryFee,
        returnFeeSameAsDelivery: input.returnFeeSameAsDelivery,
        returnFee: input.returnFeeSameAsDelivery ? null : (input.returnFee ?? null),
        relanceFreeCount: Math.max(0, Math.floor(input.relanceFreeCount)),
        relanceFee: input.relanceFee,
        zones: {
          create: (input.zones ?? []).map((z) => ({
            governorate: z.governorate.trim(),
            delegation: z.delegation?.trim() || null,
            deliveryFee: z.deliveryFee,
          })),
        },
      },
    })
    // Miroir sur CarrierAccount.defaultDeliveryFee (compat legacy).
    if (scope.carrierAccountId) {
      await this.prisma.carrierAccount.updateMany({
        where: { id: scope.carrierAccountId, tenantId },
        data: { defaultDeliveryFee: input.baseDeliveryFee },
      })
    }
    await this.prisma.shippingTariff.update({
      where: { id: tariff.id },
      data: { updatedAt: new Date() },
    })
    return this.getOrCreateView(tenantId, scope)
  }

  /** Version applicable à une date (création shipment). */
  async versionAt(
    tenantId: string,
    scope: TariffScope,
    at: Date,
  ): Promise<TariffVersionInput | null> {
    const tariff = await this.findTariffRow(tenantId, scope)
    if (!tariff) {
      const created = await this.ensureTariff(tenantId, scope)
      return this.toVersionInput(created.versions[0]!)
    }
    const versions = tariff.versions.map((v) => this.toVersionInput(v))
    return pickVersionAt(versions, at)
  }

  async estimateForOrder(
    tenantId: string,
    scope: TariffScope,
    governorate: string | null | undefined,
    delegation: string | null | undefined,
    at: Date = new Date(),
  ) {
    const version = await this.versionAt(tenantId, scope, at)
    if (!version) return null
    return estimateFromVersion(version, governorate, delegation)
  }

  /** Estimés par compte transporteur pour le helper de préparation. */
  async estimatesForCarriers(
    tenantId: string,
    carrierAccountIds: string[],
    governorate: string | null | undefined,
    delegation?: string | null,
  ): Promise<Array<{ carrierAccountId: string; deliveryFee: number; tariffVersionId: string }>> {
    const out: Array<{ carrierAccountId: string; deliveryFee: number; tariffVersionId: string }> = []
    for (const id of carrierAccountIds) {
      const est = await this.estimateForOrder(tenantId, { carrierAccountId: id }, governorate, delegation)
      if (est) {
        out.push({
          carrierAccountId: id,
          deliveryFee: est.deliveryFee,
          tariffVersionId: est.tariffVersionId,
        })
      }
    }
    const internal = await this.estimateForOrder(
      tenantId,
      { scopeKey: 'internal' },
      governorate,
      delegation,
    )
    if (internal) {
      out.push({
        carrierAccountId: 'none',
        deliveryFee: internal.deliveryFee,
        tariffVersionId: internal.tariffVersionId,
      })
    }
    return out
  }

  private assertFees(input: {
    baseDeliveryFee: number
    returnFeeSameAsDelivery: boolean
    returnFee?: number | null
    relanceFee: number
  }) {
    if (!Number.isFinite(input.baseDeliveryFee) || input.baseDeliveryFee < 0) {
      throw new BadRequestException(apiMessage('shipping.invalidBaseDeliveryFee'))
    }
    if (!Number.isFinite(input.relanceFee) || input.relanceFee < 0) {
      throw new BadRequestException(apiMessage('shipping.invalidRetryFee'))
    }
    if (
      !input.returnFeeSameAsDelivery &&
      input.returnFee != null &&
      (!Number.isFinite(input.returnFee) || input.returnFee < 0)
    ) {
      throw new BadRequestException(apiMessage('shipping.invalidReturnFee'))
    }
  }

  private async findTariffRow(tenantId: string, scope: TariffScope) {
    const where: Prisma.ShippingTariffWhereInput = { tenantId }
    if (scope.carrierAccountId) {
      where.carrierAccountId = scope.carrierAccountId
    } else if (scope.fulfillmentAccountId) {
      where.fulfillmentAccountId = scope.fulfillmentAccountId
    } else if (scope.scopeKey) {
      where.scopeKey = scope.scopeKey
      where.carrierAccountId = null
      where.fulfillmentAccountId = null
    } else {
      throw new BadRequestException(apiMessage('shipping.tariffScopeRequired'))
    }
    return this.prisma.shippingTariff.findFirst({
      where,
      include: { versions: { include: { zones: true }, orderBy: { validFrom: 'desc' } } },
    })
  }

  private toVersionInput(v: {
    id: string
    validFrom: Date
    baseDeliveryFee: Prisma.Decimal | number
    returnFeeSameAsDelivery: boolean
    returnFee: Prisma.Decimal | number | null
    relanceFreeCount: number
    relanceFee: Prisma.Decimal | number
    zones: Array<{
      governorate: string
      delegation: string | null
      deliveryFee: Prisma.Decimal | number
    }>
  }): TariffVersionInput {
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

  private toView(row: {
    id: string
    carrierAccountId: string | null
    fulfillmentAccountId: string | null
    scopeKey: string | null
    versions: Array<{
      id: string
      validFrom: Date
      baseDeliveryFee: Prisma.Decimal | number
      returnFeeSameAsDelivery: boolean
      returnFee: Prisma.Decimal | number | null
      relanceFreeCount: number
      relanceFee: Prisma.Decimal | number
      zones: Array<{
        id: string
        governorate: string
        delegation: string | null
        deliveryFee: Prisma.Decimal | number
      }>
    }>
  }): TariffView {
    const versions = row.versions.map((v) => ({
      id: v.id,
      validFrom: v.validFrom.toISOString(),
      baseDeliveryFee: Number(v.baseDeliveryFee),
      returnFeeSameAsDelivery: v.returnFeeSameAsDelivery,
      returnFee: v.returnFee != null ? Number(v.returnFee) : null,
      relanceFreeCount: v.relanceFreeCount,
      relanceFee: Number(v.relanceFee),
      zones: v.zones.map((z) => ({
        id: z.id,
        governorate: z.governorate,
        delegation: z.delegation,
        deliveryFee: Number(z.deliveryFee),
      })),
    }))
    const current =
      pickVersionAt(
        versions.map((v) => ({
          ...v,
          validFrom: new Date(v.validFrom),
          zones: v.zones,
        })),
        new Date(),
      ) != null
        ? versions.find(
            (v) =>
              v.id ===
              pickVersionAt(
                versions.map((x) => ({ ...x, validFrom: new Date(x.validFrom), zones: x.zones })),
                new Date(),
              )?.id,
          ) ?? versions[0] ?? null
        : versions[0] ?? null
    return {
      id: row.id,
      carrierAccountId: row.carrierAccountId,
      fulfillmentAccountId: row.fulfillmentAccountId,
      scopeKey: row.scopeKey,
      current,
      versions,
    }
  }

  async requireVersion(versionId: string) {
    const v = await this.prisma.shippingTariffVersion.findUnique({
      where: { id: versionId },
      include: { zones: true, tariff: true },
    })
    if (!v) throw new NotFoundException(apiMessage('shipping.tariffVersionNotFound'))
    return v
  }
}
