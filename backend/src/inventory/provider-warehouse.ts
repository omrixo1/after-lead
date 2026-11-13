import type {
  FulfillmentAccountStatus,
  FulfillmentServiceMode,
  Prisma,
  WarehouseKind,
} from '@prisma/client'

/**
 * Role of a warehouse with respect to an external fulfillment provider (Shipper, …):
 * - `own`: ours, prepared through our WMS;
 * - `managed`: the provider stores and ships (FULFILLMENT mode) — a stock source, never offered
 *   for our own operations;
 * - `hidden`: no account, account disconnected, or the provider is a carrier only (DELIVERY_ONLY).
 */
export type ProviderWarehouseRole = 'own' | 'managed' | 'hidden'

export type ProviderWarehouseAccount = {
  status: FulfillmentAccountStatus
  serviceMode: FulfillmentServiceMode
} | null

export function providerWarehouseRole(
  warehouse: { kind: WarehouseKind },
  account: ProviderWarehouseAccount | undefined,
): ProviderWarehouseRole {
  if (warehouse.kind !== 'EXTERNAL_FULFILLMENT') return 'own'
  if (!account || account.status === 'DISCONNECTED') return 'hidden'
  return account.serviceMode === 'FULFILLMENT' ? 'managed' : 'hidden'
}

/** Prisma filter: own warehouses + provider warehouses in FULFILLMENT mode (stock sources). */
export const STOCK_SOURCE_WAREHOUSE_WHERE: Prisma.WarehouseWhereInput = {
  OR: [
    { kind: { not: 'EXTERNAL_FULFILLMENT' } },
    { fulfillmentAccount: { is: { status: { not: 'DISCONNECTED' }, serviceMode: 'FULFILLMENT' } } },
  ],
}
