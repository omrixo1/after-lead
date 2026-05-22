import type { Prisma } from '@prisma/client'

/** Champs FulfillmentConfig suffisants pour COD / inventaire (évite P2022 si migrations en retard). */
export const FULFILLMENT_CONFIG_LIFECYCLE_SELECT = {
  id: true,
  type: true,
  fulfillmentActiveModes: true,
} satisfies Prisma.FulfillmentConfigSelect

/** Include UniversalOrder pour confirmation COD et hooks inventaire. */
export const UNIVERSAL_ORDER_COD_LIFECYCLE_INCLUDE = {
  channelIntegration: true,
  fulfillmentConfig: { select: FULFILLMENT_CONFIG_LIFECYCLE_SELECT },
} as const

/** Colonne / table absente en base alors que le schéma Prisma local est en avance (migrations non appliquées). */
export function isPrismaMissingColumn(error: unknown, columnFragment?: string): boolean {
  if (!error || typeof error !== 'object') return false
  const code = (error as { code?: string }).code
  if (code !== 'P2022') return false
  if (!columnFragment) return true
  const column = String((error as { meta?: { column?: string } }).meta?.column ?? '')
  return column.includes(columnFragment)
}
