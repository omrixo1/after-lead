import type { Prisma, PrismaClient } from '@prisma/client'

export type InventoryLevelQuantities = {
  quantityInternal: number
  quantityReserved: number
  quantityIncoming: number
  quantityFulfillment: number
  quantityDamaged: number
}

export type InventoryLevelRow = InventoryLevelQuantities & {
  id: string
  warehouseId: string
}

/** Quantité vendable = stock ERP interne moins réservations (hors stock endommagé). */
export function levelAvailable(level: Pick<InventoryLevelQuantities, 'quantityInternal' | 'quantityReserved'>): number {
  return Math.max(0, level.quantityInternal - level.quantityReserved)
}

export type ApplyMovementOptions = {
  /**
   * Retour endommagé : les unités quittent le stock vendable (internal) pour le stock endommagé.
   * False si un OUTBOUND a déjà sorti ces unités du stock interne (retour colis expédié).
   */
  damagedQuarantineFromStock?: boolean
}

export function aggregateInventoryLevels(
  levels: InventoryLevelQuantities[],
): InventoryLevelQuantities {
  return levels.reduce(
    (acc, row) => ({
      quantityInternal: acc.quantityInternal + row.quantityInternal,
      quantityReserved: acc.quantityReserved + row.quantityReserved,
      quantityIncoming: acc.quantityIncoming + row.quantityIncoming,
      quantityFulfillment: acc.quantityFulfillment + row.quantityFulfillment,
      quantityDamaged: acc.quantityDamaged + (row.quantityDamaged ?? 0),
    }),
    { quantityInternal: 0, quantityReserved: 0, quantityIncoming: 0, quantityFulfillment: 0, quantityDamaged: 0 },
  )
}

export function applyMovementToLevelQuantities(
  level: InventoryLevelQuantities,
  movementType: string,
  quantity: number,
  deltaForAdjustment?: number,
  options?: ApplyMovementOptions,
): InventoryLevelQuantities {
  const q = Math.max(0, Math.trunc(quantity || 0))
  let nextInternal = level.quantityInternal
  let nextReserved = level.quantityReserved
  let nextIncoming = level.quantityIncoming
  let nextFulfillment = level.quantityFulfillment
  let nextDamaged = level.quantityDamaged ?? 0
  const adj = Number.isInteger(deltaForAdjustment) ? deltaForAdjustment! : 0

  switch (movementType) {
    case 'RESERVE':
      nextReserved += q
      break
    case 'PO_RESERVED':
      nextIncoming += q
      break
    case 'OUTBOUND':
    case 'TRANSFER_OUT': {
      const reservedConsume = Math.min(nextReserved, q)
      nextReserved -= reservedConsume
      nextInternal -= q
      break
    }
    case 'RELEASE':
      nextReserved = Math.max(0, nextReserved - Math.min(nextReserved, q))
      break
    case 'RETURN': {
      nextInternal += q
      const reservedRelease = Math.min(nextReserved, q)
      nextReserved -= reservedRelease
      break
    }
    case 'RETURN_DAMAGED': {
      nextDamaged += q
      if (options?.damagedQuarantineFromStock) {
        const fromReserved = Math.min(nextReserved, q)
        nextReserved -= fromReserved
        nextInternal -= q
      }
      break
    }
    case 'INBOUND':
    case 'TRANSFER_IN':
    case 'IMPORT':
      nextInternal += q
      break
    case 'PO_RECEIVED':
      nextIncoming = Math.max(0, nextIncoming - q)
      nextInternal += q
      break
    case 'SYNC_ADJUSTMENT':
    case 'ADJUSTMENT':
      nextInternal += adj
      break
    default:
      break
  }

  return {
    quantityInternal: nextInternal,
    quantityReserved: Math.max(0, nextReserved),
    quantityIncoming: Math.max(0, nextIncoming),
    quantityFulfillment: nextFulfillment,
    quantityDamaged: Math.max(0, nextDamaged),
  }
}

type Tx = Prisma.TransactionClient | PrismaClient

export async function findDefaultWarehouseId(tx: Tx, tenantId: string): Promise<string | null> {
  const row = await tx.warehouse.findFirst({
    where: { tenantId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    select: { id: true },
  })
  return row?.id ?? null
}

export async function ensureDefaultWarehouse(tx: Tx, tenantId: string): Promise<string> {
  const existing = await findDefaultWarehouseId(tx, tenantId)
  if (existing) return existing
  const created = await tx.warehouse.create({
    data: { tenantId, name: 'Entrepôt principal', isDefault: true },
    select: { id: true },
  })
  return created.id
}

export async function getOrCreateInventoryLevel(
  tx: Tx,
  tenantId: string,
  inventoryItemId: string,
  warehouseId: string,
): Promise<InventoryLevelRow> {
  const existing = await tx.inventoryLevel.findUnique({
    where: { inventoryItemId_warehouseId: { inventoryItemId, warehouseId } },
  })
  if (existing) return existing

  return tx.inventoryLevel.create({
    data: {
      tenantId,
      inventoryItemId,
      warehouseId,
      quantityInternal: 0,
      quantityReserved: 0,
      quantityIncoming: 0,
      quantityFulfillment: 0,
      quantityDamaged: 0,
    },
  })
}

export function isMissingInventoryLevelTable(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const code = (error as { code?: string }).code
  if (code === 'P2021') return true
  const msg = String((error as { message?: string }).message ?? error)
  return /InventoryLevel/i.test(msg) && /does not exist|n'existe pas|relation/i.test(msg)
}

export async function lockInventoryLevel(
  tx: Tx,
  inventoryItemId: string,
  warehouseId: string,
): Promise<InventoryLevelRow | null> {
  const rows = await tx.$queryRaw<InventoryLevelRow[]>`
    SELECT
      "id",
      "warehouseId",
      "quantityInternal",
      "quantityReserved",
      "quantityIncoming",
      "quantityFulfillment",
      "quantityDamaged"
    FROM "InventoryLevel"
    WHERE "inventoryItemId" = ${inventoryItemId}
      AND "warehouseId" = ${warehouseId}
    FOR UPDATE
  `
  return rows[0] ?? null
}
