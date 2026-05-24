import type { FulfillmentType } from '@prisma/client'

import type { PrismaService } from '../prisma/prisma.service'
import type { FulfillmentConfigWarning } from './analytics-fulfillment.util'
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

const DELIVERY_COST_FIELD: Record<FulfillmentType, keyof {
  internalDeliveryCostTnd: unknown
  externalDeliveryCostTnd: unknown
  fcDeliveryFeeTnd: unknown
}> = {
  LIVRAISON_INTERNE: 'internalDeliveryCostTnd',
  LIVRAISON_EXTERNE: 'externalDeliveryCostTnd',
  FULFILLMENT_CENTER: 'fcDeliveryFeeTnd',
}

function costConfigured(value: unknown): boolean {
  const n = Number(value)
  return Number.isFinite(n) && n > 0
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

  const [normalizationGaps, inventoryCostCount, fulfillmentConfigs, appSettings] =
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
          fulfillmentActiveModes: true,
          internalDeliveryCostTnd: true,
          externalDeliveryCostTnd: true,
          fcDeliveryFeeTnd: true,
        },
      }),
      prisma.appSettings.findUnique({
        where: { tenantId: args.tenantId },
        select: { fulfillmentActiveModes: true },
      }),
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
    const cfg =
      fulfillmentConfigs.find((c) => c.type === mode) ??
      fulfillmentConfigs.find((c) => c.fulfillmentActiveModes?.includes(mode))
    const field = DELIVERY_COST_FIELD[mode]
    if (cfg && costConfigured(cfg[field])) {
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
