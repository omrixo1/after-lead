import type { FulfillmentType } from '@prisma/client'

import type { PrismaService } from '../prisma/prisma.service'
import type { FulfillmentConfigWarning } from './analytics-fulfillment.util'
import {
  loadFulfillmentPartnerRateCardMap,
  platformFulfillmentCostsAvailable,
} from './analytics-fulfillment.util'
import { countCohortCurrencyNormalizationGaps } from '../currency/fx-order-backfill.util'

export type AnalyticsReadiness = {
  hasOrders: boolean
  hasCurrencyNormalized: boolean
  hasFulfillmentCostsConfigured: boolean
  hasInventoryCosts: boolean
  hasMetaConnected: boolean
  hasUtmCoverage: boolean
  fulfillmentModesConfigured: FulfillmentType[]
  confirmationWorkflowActive: boolean
}

type FulfillmentConfigReadinessRow = {
  type: FulfillmentType
  isDefault: boolean
  fulfillmentActiveModes: string[]
  fulfillmentCenterPartner: string | null
  deliveryCompanyPartner: string | null
  fcName: string | null
  carrierName: string | null
  fulfillmentCenterConfirmationMode: string | null
}

function pickFulfillmentConfigForMode(
  mode: FulfillmentType,
  configs: FulfillmentConfigReadinessRow[],
) {
  return (
    configs.find((c) => c.type === mode) ??
    configs.find((c) => c.fulfillmentActiveModes?.includes(mode)) ??
    configs.find((c) => c.isDefault) ??
    configs[0]
  )
}

export async function computeAnalyticsReadiness(
  prisma: PrismaService,
  args: {
    tenantId: string
    from: Date
    to: Date
    channelIntegrationId?: string
    ordersInPeriod: number
    utmCoverageRate: number
    metaConnected: boolean
    fulfillmentConfigWarnings: FulfillmentConfigWarning[]
    confirmationWorkflowActive?: boolean
  },
): Promise<AnalyticsReadiness> {
  const cid = args.channelIntegrationId?.trim()

  const [normalizationGaps, inventoryCostCount, fulfillmentConfigs, appSettings, rateCards] =
    await Promise.all([
      args.ordersInPeriod > 0
        ? countCohortCurrencyNormalizationGaps(prisma, {
            tenantId: args.tenantId,
            from: args.from,
            to: args.to,
            channelIntegrationId: cid,
          })
        : Promise.resolve(0),
      prisma.inventoryItem.count({
        where: { tenantId: args.tenantId, costPrice: { gt: 0 } },
      }),
      prisma.fulfillmentConfig.findMany({
        where: {
          tenantId: args.tenantId,
          ...(cid ? { OR: [{ channelIntegrationId: cid }, { isDefault: true }] } : {}),
        },
        select: {
          type: true,
          isDefault: true,
          fulfillmentActiveModes: true,
          fulfillmentCenterPartner: true,
          deliveryCompanyPartner: true,
          fcName: true,
          carrierName: true,
          fulfillmentCenterConfirmationMode: true,
        },
      }),
      prisma.appSettings.findUnique({
        where: { tenantId: args.tenantId },
        select: { fulfillmentActiveModes: true },
      }),
      loadFulfillmentPartnerRateCardMap(prisma),
    ])

  const activeModesRaw = appSettings?.fulfillmentActiveModes
  const activeModes = (
    Array.isArray(activeModesRaw) ? activeModesRaw : []
  ).filter((m): m is FulfillmentType =>
    ['LIVRAISON_INTERNE', 'LIVRAISON_EXTERNE', 'FULFILLMENT_CENTER'].includes(String(m)),
  )

  const modesToCheck =
    activeModes.length > 0
      ? activeModes
      : ([...new Set(fulfillmentConfigs.map((c) => c.type))] as FulfillmentType[])

  const fulfillmentModesConfigured: FulfillmentType[] = []
  for (const mode of modesToCheck) {
    const cfg = pickFulfillmentConfigForMode(mode, fulfillmentConfigs)
    if (platformFulfillmentCostsAvailable(mode, cfg ?? null, rateCards)) {
      fulfillmentModesConfigured.push(mode)
    }
  }

  const hasFulfillmentCostsConfigured =
    modesToCheck.length === 0 ||
    modesToCheck.every((mode) => fulfillmentModesConfigured.includes(mode)) ||
    !args.fulfillmentConfigWarnings.some((w) => w.hasOrders && !w.costsConfigured)

  return {
    hasOrders: args.ordersInPeriod > 0,
    hasCurrencyNormalized: args.ordersInPeriod === 0 || normalizationGaps === 0,
    hasFulfillmentCostsConfigured,
    hasInventoryCosts: inventoryCostCount > 0,
    hasMetaConnected: args.metaConnected,
    hasUtmCoverage: args.utmCoverageRate > 0.3,
    fulfillmentModesConfigured,
    confirmationWorkflowActive: args.confirmationWorkflowActive ?? false,
  }
}
