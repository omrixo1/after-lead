import { Inject, Injectable, forwardRef } from '@nestjs/common'
import {
  WarehouseSelectionMode,
  type InventoryLevel,
  type Prisma,
  type Warehouse,
} from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import { availableOf, type StockShortage } from './inventory.types'
import { InventorySettingsService } from './inventory-settings.service'
import { WarehouseService } from './warehouse.service'

type Tx = Prisma.TransactionClient

export type DemandMap = Map<
  string,
  { qty: number; title: string; sku: string | null; sellWithoutStock: boolean }
>

export type WarehousePickOk = {
  ok: true
  warehouseId: string
  warehouse: Warehouse
}

export type WarehousePickFail = {
  ok: false
  shortages: StockShortage[]
  perWarehouse: Array<{
    warehouseId: string
    warehouseName: string
    shortages: StockShortage[]
  }>
}

@Injectable()
export class WarehouseSelectionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly warehouses: WarehouseService,
    @Inject(forwardRef(() => InventorySettingsService))
    private readonly inventorySettings: InventorySettingsService,
  ) {}

  /**
   * Choisit un entrepôt capable de servir TOUTES les lignes (pas de split).
   * `demand` déjà expansé (bundles → composants).
   */
  async pickForDemand(args: {
    tenantId: string
    demand: DemandMap
    shippingGov?: string | null
    preferredWarehouseId?: string | null
    /** Uniquement cet entrepôt (changement manuel). */
    forceWarehouseId?: string | null
    channelMode?: boolean
    /**
     * true = ignorer `sellWithoutStock` (réserve / promo / Confirmées).
     * false/omit = gate ingest : Vente sans stock ON passe même à 0 dispo.
     */
    requirePhysicalStock?: boolean
    tx?: Tx
    /** Quand fourni (dans une tx), lock FOR UPDATE des niveaux. */
    lockLevel?: (tx: Tx, variantId: string, warehouseId: string) => Promise<InventoryLevel>
  }): Promise<WarehousePickOk | WarehousePickFail> {
    const db = args.tx ?? this.prisma
    const settings = await this.inventorySettings.getSettings(args.tenantId)
    const channelMode =
      args.channelMode ?? settings.stockSourceMode === 'CHANNEL'
    const mode = settings.warehouseSelectionMode ?? WarehouseSelectionMode.DEFAULT

    if (args.demand.size === 0) {
      const def = await this.warehouses.ensureDefaultWarehouse(args.tenantId, db)
      return { ok: true, warehouseId: def.id, warehouse: def }
    }

    let candidates = await this.warehouses.listActiveOrdered(args.tenantId, db)
    if (!args.forceWarehouseId && typeof db.fulfillmentAccount?.findFirst === 'function') {
      const shipper = await db.fulfillmentAccount.findFirst({
        where: { tenantId: args.tenantId, provider: 'shipper', status: 'CONNECTED', preferWhenStock: true },
        select: { warehouseId: true },
      })
      if (shipper?.warehouseId) {
        const preferred = candidates.find((c) => c.id === shipper.warehouseId)
        if (preferred) candidates = [preferred, ...candidates.filter((c) => c.id !== preferred.id)]
      }
    }

    if (args.forceWarehouseId) {
      const forced = candidates.find((c) => c.id === args.forceWarehouseId)
      if (!forced) {
        const wh = await db.warehouse.findFirst({
          where: { id: args.forceWarehouseId, tenantId: args.tenantId, archivedAt: null },
        })
        if (!wh) {
          return {
            ok: false,
            shortages: [],
            perWarehouse: [],
          }
        }
        candidates = [wh]
      } else {
        candidates = [forced]
      }
    } else if (args.preferredWarehouseId) {
      const pref = candidates.find((c) => c.id === args.preferredWarehouseId)
      if (pref) candidates = [pref, ...candidates.filter((c) => c.id !== pref.id)]
    } else if (mode === WarehouseSelectionMode.DEFAULT) {
      const def =
        candidates.find((c) => c.isDefault) ??
        (await this.warehouses.ensureDefaultWarehouse(args.tenantId, db))
      candidates = [def]
    } else if (mode === WarehouseSelectionMode.PROXIMITY) {
      const gov = (args.shippingGov ?? '').trim().toLowerCase()
      if (gov) {
        const local = candidates.filter(
          (c) => (c.governorate ?? '').trim().toLowerCase() === gov,
        )
        const rest = candidates.filter(
          (c) => (c.governorate ?? '').trim().toLowerCase() !== gov,
        )
        candidates = [...local, ...rest]
      }
    }

    const perWarehouse: WarehousePickFail['perWarehouse'] = []

    for (const wh of candidates) {
      const shortages: StockShortage[] = []
      for (const [variantId, need] of args.demand) {
        // Ingest only: Vente sans stock = précommande (file d’appels), pas une réserve.
        if (!args.requirePhysicalStock && need.sellWithoutStock) continue
        const level =
          args.tx && args.lockLevel
            ? await args.lockLevel(args.tx, variantId, wh.id)
            : await (async () => {
                const rows = await this.prisma.inventoryLevel.findMany({
                  where: { variantId, warehouseId: wh.id },
                })
                if (rows.length === 0) return null
                if (rows.length === 1) return rows[0]
                return {
                  ...rows[0]!,
                  onHand: rows.reduce((s, r) => s + r.onHand, 0),
                  reserved: rows.reduce((s, r) => s + r.reserved, 0),
                }
              })()
        const available = availableOf(
          { onHand: level?.onHand ?? 0, reserved: level?.reserved ?? 0 },
          channelMode,
        )
        if (available < need.qty) {
          shortages.push({
            variantId,
            title: need.title,
            sku: need.sku,
            need: need.qty,
            available,
          })
        }
      }
      perWarehouse.push({
        warehouseId: wh.id,
        warehouseName: wh.name,
        shortages,
      })
      if (!shortages.length) {
        return { ok: true, warehouseId: wh.id, warehouse: wh }
      }
    }

    return {
      ok: false,
      shortages: perWarehouse[0]?.shortages ?? [],
      perWarehouse,
    }
  }

  formatAwaitingMessage(fail: WarehousePickFail): string {
    const parts = fail.perWarehouse.map((w) => {
      if (!w.shortages.length) return `${w.warehouseName}: OK`
      const detail = w.shortages
        .map((s) => `${s.title} (besoin ${s.need}, dispo ${s.available})`)
        .join(', ')
      return `${w.warehouseName}: ${detail}`
    })
    return `Aucun entrepôt ne peut servir toute la commande. ${parts.join(' · ')}`
  }
}
