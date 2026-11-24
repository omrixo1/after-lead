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

/** Summed levels per warehouse → variant (all locations). */
export type LevelsByWarehouse = Map<string, Map<string, { onHand: number; reserved: number }>>

export type PickPreload = {
  settings?: Awaited<ReturnType<InventorySettingsService['getSettings']>>
  candidates?: Warehouse[]
  /** Must cover every demanded variant for the warehouses it lists. */
  levels?: LevelsByWarehouse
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
    /** Batch callers (preview) load these once for many orders. */
    preloaded?: PickPreload
  }): Promise<WarehousePickOk | WarehousePickFail> {
    const db = args.tx ?? this.prisma
    const settings =
      args.preloaded?.settings ?? (await this.inventorySettings.getSettings(args.tenantId))
    const channelMode =
      args.channelMode ?? settings.stockSourceMode === 'CHANNEL'
    const mode = settings.warehouseSelectionMode ?? WarehouseSelectionMode.DEFAULT

    if (args.demand.size === 0) {
      const def = await this.warehouses.ensureDefaultWarehouse(args.tenantId, db)
      return { ok: true, warehouseId: def.id, warehouse: def }
    }

    let candidates =
      args.preloaded?.candidates ?? (await this.warehouses.listActiveOrdered(args.tenantId, db))
    if (!args.forceWarehouseId && typeof db.fulfillmentAccount?.findFirst === 'function') {
      const shipper = await db.fulfillmentAccount.findFirst({
        where: {
          tenantId: args.tenantId,
          provider: 'shipper',
          status: 'CONNECTED',
          serviceMode: 'FULFILLMENT',
          preferWhenStock: true,
        },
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
      const demandEntries = [...args.demand.entries()].filter(
        ([, need]) => args.requirePhysicalStock || !need.sellWithoutStock,
      )
      // One levels query per warehouse (remote RTT) unless locking inside a tx.
      const levelsByVariant = new Map<
        string,
        { onHand: number; reserved: number } | null
      >()
      const preloadedLevels = args.preloaded?.levels?.get(wh.id)
      if (preloadedLevels && !(args.tx && args.lockLevel)) {
        for (const [variantId, level] of preloadedLevels) levelsByVariant.set(variantId, level)
      } else if (!(args.tx && args.lockLevel) && demandEntries.length) {
        const rows = await this.prisma.inventoryLevel.findMany({
          where: {
            warehouseId: wh.id,
            variantId: { in: demandEntries.map(([id]) => id) },
          },
        })
        for (const row of rows) {
          const prev = levelsByVariant.get(row.variantId)
          if (!prev) {
            levelsByVariant.set(row.variantId, {
              onHand: row.onHand,
              reserved: row.reserved,
            })
          } else {
            levelsByVariant.set(row.variantId, {
              onHand: prev.onHand + row.onHand,
              reserved: prev.reserved + row.reserved,
            })
          }
        }
      }
      for (const [variantId, need] of demandEntries) {
        let level: { onHand: number; reserved: number } | null
        if (args.tx && args.lockLevel) {
          // The default-location row is the mutex that serialises reservations…
          await args.lockLevel(args.tx, variantId, wh.id)
          // …but stock put away in bins lives on other rows: availability is the
          // whole warehouse (same sums as the non-tx path / the stock screens).
          const agg = await args.tx.inventoryLevel.aggregate({
            where: { variantId, warehouseId: wh.id },
            _sum: { onHand: true, reserved: true },
          })
          level = { onHand: agg._sum.onHand ?? 0, reserved: agg._sum.reserved ?? 0 }
        } else {
          level = levelsByVariant.get(variantId) ?? null
        }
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

  /** One query: summed levels for these variants in these warehouses. */
  async loadLevels(warehouseIds: string[], variantIds: string[]): Promise<LevelsByWarehouse> {
    const out: LevelsByWarehouse = new Map(warehouseIds.map((id) => [id, new Map()]))
    if (!warehouseIds.length || !variantIds.length) return out
    const rows = await this.prisma.inventoryLevel.groupBy({
      by: ['warehouseId', 'variantId'],
      where: { warehouseId: { in: warehouseIds }, variantId: { in: variantIds } },
      _sum: { onHand: true, reserved: true },
    })
    for (const row of rows) {
      out.get(row.warehouseId)?.set(row.variantId, {
        onHand: row._sum.onHand ?? 0,
        reserved: row._sum.reserved ?? 0,
      })
    }
    return out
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
