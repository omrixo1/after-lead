import { Injectable } from '@nestjs/common'
import { DEFAULT_DELIVERY_FEE_TND, canonicalGovernorate } from '@afterlead/shared'

import { PrismaService } from '../prisma/prisma.service'
import { CarrierAccountsService } from '../shipping/carrier-accounts.service'
import { pickVersionAt, resolveDeliveryFee, round3, type TariffVersionInput } from '../shipping/shipping-cost.logic'
import type { GeoPlace } from './geo-search'

export type CarrierCoverageRef = { id: string; name: string; carrierKey: string }

/** Does the order's carrier deliver this place, and for how much (its tariff, read only). */
export type PlaceCoverage = { covered: boolean | null; fee: number }

/** Serializable carrier zones + tariff so the client can score coverage without a request per place. */
export type CarrierCoverageSnapshot = {
  carrier: CarrierCoverageRef
  /** Gouvernorats the carrier delivers; null = no list known (treated as delivered). */
  coveredGovernorates: string[] | null
  baseFee: number
  tariff: { baseDeliveryFee: number; zones: Array<{ governorate: string; delegation: string | null; deliveryFee: number }> } | null
}

type CarrierContext = {
  carrier: CarrierCoverageRef
  /** Gouvernorats the carrier delivers; null = no list known (treated as delivered). */
  governorates: Set<string> | null
  version: TariffVersionInput | null
  baseFee: number
}

const TTL_MS = 60_000

/**
 * Carrier coverage + delivery fee for the address search. Reads only (never creates a tariff) and keeps the carrier,
 * its zones and its tariff in memory for a minute so a search stays one in-memory pass.
 */
@Injectable()
export class GeoCoverageService {
  private readonly cache = new Map<string, { at: number; ctx: CarrierContext | null }>()

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: CarrierAccountsService,
  ) {}

  async carrierContext(tenantId: string, carrierAccountId: string | null | undefined): Promise<CarrierContext | null> {
    const id = carrierAccountId?.trim()
    if (!id) return null
    const key = `${tenantId}:${id}`
    const hit = this.cache.get(key)
    if (hit && Date.now() - hit.at < TTL_MS) return hit.ctx
    const ctx = await this.load(tenantId, id)
    this.cache.set(key, { at: Date.now(), ctx })
    return ctx
  }

  private async load(tenantId: string, id: string): Promise<CarrierContext | null> {
    const account = await this.prisma.carrierAccount.findFirst({
      where: { id, tenantId },
      select: { id: true, name: true, carrierKey: true, defaultDeliveryFee: true },
    })
    if (!account) return null
    const [coverage, tariff] = await Promise.all([
      this.accounts.coverageByKey([account.carrierKey]),
      this.prisma.shippingTariff.findFirst({
        where: { tenantId, carrierAccountId: account.id },
        include: { versions: { include: { zones: true }, orderBy: { validFrom: 'desc' } } },
      }),
    ])
    const govs = coverage.get(account.carrierKey)
    const versions: TariffVersionInput[] = (tariff?.versions ?? []).map((v) => ({
      id: v.id,
      validFrom: v.validFrom,
      baseDeliveryFee: Number(v.baseDeliveryFee),
      returnFeeSameAsDelivery: v.returnFeeSameAsDelivery,
      returnFee: v.returnFee != null ? Number(v.returnFee) : null,
      relanceFreeCount: v.relanceFreeCount,
      relanceFee: Number(v.relanceFee),
      zones: v.zones.map((z) => ({ governorate: z.governorate, delegation: z.delegation, deliveryFee: Number(z.deliveryFee) })),
    }))
    return {
      carrier: { id: account.id, name: account.name, carrierKey: account.carrierKey },
      governorates: govs && govs.length ? new Set(govs.map((g) => canonicalGovernorate(g) ?? g)) : null,
      version: pickVersionAt(versions, new Date()),
      baseFee: account.defaultDeliveryFee != null ? Number(account.defaultDeliveryFee) : DEFAULT_DELIVERY_FEE_TND,
    }
  }

  coverageOf(ctx: CarrierContext, place: Pick<GeoPlace, 'governorate' | 'delegation'>): PlaceCoverage {
    const fee = ctx.version ? resolveDeliveryFee(ctx.version, place.governorate, place.delegation).fee : ctx.baseFee
    const gov = canonicalGovernorate(place.governorate) ?? place.governorate
    return { covered: ctx.governorates ? ctx.governorates.has(gov) : null, fee: round3(fee) }
  }

  snapshotOf(ctx: CarrierContext): CarrierCoverageSnapshot {
    return {
      carrier: ctx.carrier,
      coveredGovernorates: ctx.governorates ? [...ctx.governorates] : null,
      baseFee: round3(ctx.baseFee),
      tariff: ctx.version
        ? {
            baseDeliveryFee: ctx.version.baseDeliveryFee,
            zones: ctx.version.zones.map((z) => ({
              governorate: z.governorate,
              delegation: z.delegation ?? null,
              deliveryFee: z.deliveryFee,
            })),
          }
        : null,
    }
  }
}
