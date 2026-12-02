import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { ModuleRef } from '@nestjs/core'
import { StockSourceMode, type Prisma, type Warehouse } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { mapTnGovernorate } from '../orders/tn-governorates'
import { PrismaService } from '../prisma/prisma.service'
import { IntigoService } from '../shipping/intigo/intigo.service'
import { providerWarehouseRole, STOCK_SOURCE_WAREHOUSE_WHERE } from './provider-warehouse'
import { ensureDefaultWarehouseRow } from '../tenant/tenant-seed'
import { warehouseLocationMatches } from './shopify-id'
import { WmsLocationService } from './wms-location.service'

export type WarehouseInput = {
  name: string
  governorate?: string | null
  city?: string | null
  address?: string | null
  phone?: string | null
  priority?: number
  active?: boolean
  isDefault?: boolean
  useAsSender?: boolean
}

export type ChannelLocationForSync = {
  id: string
  legacyId: string | null
  name: string
  address: string | null
  address1: string | null
  city: string | null
  province: string | null
}

export type ChannelWarehouseMapping = {
  locationId: string
  locationName: string
  locationAddress: string | null
  warehouseId: string | null
  warehouseName: string | null
  warehouseActive: boolean | null
  warehouseIsDefault: boolean | null
  externalLocationMissing?: boolean
}

@Injectable()
export class WarehouseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly wmsLocations: WmsLocationService,
    private readonly moduleRef: ModuleRef,
  ) {}

  private scheduleIntigoPickupSync(tenantId: string) {
    try {
      const intigo = this.moduleRef.get(IntigoService, { strict: false })
      intigo?.schedulePickupSync(tenantId)
    } catch {
      /* ShippingModule absent in some unit tests */
    }
  }

  private async isBoutiqueMode(tenantId: string): Promise<boolean> {
    const s = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId },
      select: { stockSourceMode: true },
    })
    return s?.stockSourceMode === StockSourceMode.CHANNEL
  }

  /**
   * Entrepôt par défaut : semé au provisioning (+ migration), résolu ici
   * de façon idempotente pour les chemins d’écriture qui en exigent un.
   * Les lectures (list, listActiveOrdered) ne créent rien.
   */
  async ensureDefaultWarehouse(
    tenantId: string,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    const wh = await ensureDefaultWarehouseRow(db, tenantId)
    await this.wmsLocations.ensureDefaultLocation(tenantId, wh.id, db)
    return wh
  }

  /** Entrepôt par défaut existant, sans jamais en créer (lectures). */
  async getDefaultWarehouse(tenantId: string) {
    return this.prisma.warehouse.findFirst({
      where: { tenantId, isDefault: true, archivedAt: null },
    })
  }

  async list(tenantId: string, opts?: { includeArchived?: boolean }) {
    return this.prisma.warehouse.findMany({
      where: {
        tenantId,
        ...(opts?.includeArchived ? {} : { archivedAt: null }),
      },
      orderBy: [{ isDefault: 'desc' }, { priority: 'asc' }, { name: 'asc' }],
    })
  }

  /**
   * Liste pour l’écran Emplacements : unités physiques en stock et
   * provider de fulfillment externe rattaché, en plus des champs bruts.
   * Les entrepôts provider sans compte actif ou en mode « livraison seule » sont omis ;
   * `providerManaged` marque ceux du mode fulfillment (lecture seule côté UI).
   */
  async listForUi(tenantId: string, opts?: { includeArchived?: boolean }) {
    const [warehouses, units, accounts] = await Promise.all([
      this.list(tenantId, opts),
      this.prisma.inventoryLevel.groupBy({
        by: ['warehouseId'],
        where: { warehouse: { tenantId } },
        _sum: { onHand: true },
      }),
      this.prisma.fulfillmentAccount.findMany({
        where: { tenantId, warehouseId: { not: null } },
        select: { warehouseId: true, provider: true, orgName: true, status: true, serviceMode: true },
      }),
    ])
    const unitsByWarehouse = new Map(
      units.map((row) => [row.warehouseId, row._sum.onHand ?? 0]),
    )
    const accountByWarehouse = new Map(
      accounts
        .filter((a) => a.warehouseId)
        .map((a) => [a.warehouseId as string, a]),
    )
    return warehouses.flatMap((warehouse) => {
      const account = accountByWarehouse.get(warehouse.id)
      const role = providerWarehouseRole(warehouse, account ?? null)
      if (role === 'hidden') return []
      return [
        {
          ...warehouse,
          stockUnits: unitsByWarehouse.get(warehouse.id) ?? 0,
          fulfillmentProvider: account?.provider ?? null,
          fulfillmentOrgName: account?.orgName ?? null,
          providerManaged: role === 'managed',
        },
      ]
    })
  }

  /** Entrepôts actifs (non archivés) pouvant servir de source de stock, tri priorité. */
  async listActiveOrdered(
    tenantId: string,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<Warehouse[]> {
    return db.warehouse.findMany({
      where: { tenantId, archivedAt: null, active: true, ...STOCK_SOURCE_WAREHOUSE_WHERE },
      orderBy: [{ priority: 'asc' }, { name: 'asc' }],
    })
  }

  async getOwned(tenantId: string, id: string) {
    const wh = await this.prisma.warehouse.findFirst({ where: { id, tenantId } })
    if (!wh) throw new NotFoundException(apiMessage('inventory.warehouseNotFound'))
    return wh
  }

  /** Code interne depuis le nom (jamais exposé / éditable côté UI). */
  suggestCodeFromName(name: string): string {
    const skip = new Set(['entrepot', 'warehouse', 'de', 'du', 'des', 'la', 'le', 'les', 'the'])
    const words = name
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .split(/[^a-zA-Z0-9]+/)
      .filter(Boolean)
    const significant = words.filter((w) => !skip.has(w.toLowerCase()))
    const pool = significant.length ? significant : words
    if (!pool.length) return 'WH'
    if (pool.length === 1) return pool[0]!.slice(0, 3).toUpperCase()
    return pool
      .map((w) => w[0]!)
      .join('')
      .slice(0, 4)
      .toUpperCase()
  }

  /** Alloue un code unique par tenant (contrainte @@unique([tenantId, code])). */
  private async allocateInternalCode(
    tenantId: string,
    name: string,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
    excludeId?: string,
  ): Promise<string> {
    const base = this.suggestCodeFromName(name) || 'WH'
    for (let i = 0; i < 50; i++) {
      const candidate = i === 0 ? base : `${base}${i + 1}`.slice(0, 12)
      const clash = await db.warehouse.findFirst({
        where: {
          tenantId,
          code: candidate,
          ...(excludeId ? { NOT: { id: excludeId } } : {}),
        },
        select: { id: true },
      })
      if (!clash) return candidate
    }
    return `WH${Date.now().toString(36).toUpperCase()}`.slice(0, 12)
  }

  async create(tenantId: string, input: WarehouseInput) {
    if (await this.isBoutiqueMode(tenantId)) {
      throw new BadRequestException(
        apiMessage('inventory.shopModeWarehousesAuto'),
      )
    }
    const name = input.name?.trim()
    if (!name) throw new BadRequestException(apiMessage('common.required', { field: 'name' }))
    if (!input.governorate?.trim()) {
      throw new BadRequestException(apiMessage('common.required', { field: 'governorate' }))
    }

    return this.prisma.$transaction(async (tx) => {
      await this.ensureDefaultWarehouse(tenantId, tx)
      const code = await this.allocateInternalCode(tenantId, name, tx)
      const isDefault = Boolean(input.isDefault)
      let priority: number
      if (isDefault) {
        await tx.warehouse.updateMany({
          where: { tenantId, isDefault: true },
          data: { isDefault: false },
        })
        await tx.warehouse.updateMany({
          where: { tenantId, archivedAt: null },
          data: { priority: { increment: 1 } },
        })
        priority = 0
      } else {
        const maxP = await tx.warehouse.aggregate({
          where: { tenantId, archivedAt: null },
          _max: { priority: true },
        })
        priority = (maxP._max.priority ?? -1) + 1
      }
      const row = await tx.warehouse.create({
        data: {
          tenantId,
          name,
          code,
          governorate: input.governorate!.trim(),
          city: input.city?.trim() || null,
          address: input.address?.trim() || null,
          phone: input.phone?.trim() || null,
          priority,
          active: input.active !== false,
          isDefault,
        },
      })
      await this.wmsLocations.seedWarehouse(tenantId, row.id, tx)
      return row
    }).then((row) => {
      this.scheduleIntigoPickupSync(tenantId)
      return row
    })
  }

  /**
   * Sync 1:1 emplacements boutique actifs → entrepôts (mode Boutique).
   * Les locations sont fournies par l’appelant (évite dépendance circulaire Nest).
   */
  async syncFromChannelLocations(
    tenantId: string,
    locations: ChannelLocationForSync[],
  ): Promise<{
    mappings: ChannelWarehouseMapping[]
    created: number
    updated: number
    deactivated: number
  }> {
    if (!(await this.isBoutiqueMode(tenantId))) {
      throw new BadRequestException(apiMessage('inventory.resyncShopModeOnly'))
    }
    await this.ensureDefaultWarehouse(tenantId)

    const existing = await this.prisma.warehouse.findMany({ where: { tenantId } })
    let created = 0
    let updated = 0
    const seenWarehouseIds = new Set<string>()

    for (const loc of locations) {
      const match = existing.find((w) =>
        warehouseLocationMatches(w.externalLocationId, loc.id, loc.legacyId),
      )
      const governorate =
        mapTnGovernorate(loc.province) ?? mapTnGovernorate(loc.city) ?? null
      const city = loc.city
      const address = loc.address1
      if (match) {
        await this.prisma.warehouse.update({
          where: { id: match.id },
          data: {
            name: loc.name,
            externalLocationId: loc.id,
            governorate,
            city,
            address,
            active: true,
            archivedAt: null,
            externalLocationMissing: false,
          },
        })
        seenWarehouseIds.add(match.id)
        updated += 1
      } else {
        const code = await this.allocateInternalCode(tenantId, loc.name)
        const maxP = await this.prisma.warehouse.aggregate({
          where: { tenantId, archivedAt: null },
          _max: { priority: true },
        })
        const row = await this.prisma.warehouse.create({
          data: {
            tenantId,
            name: loc.name,
            code,
            externalLocationId: loc.id,
            governorate,
            city,
            address,
            active: true,
            isDefault: false,
            externalLocationMissing: false,
            priority: (maxP._max.priority ?? -1) + 1,
          },
        })
        await this.wmsLocations.seedWarehouse(tenantId, row.id)
        existing.push(row)
        seenWarehouseIds.add(row.id)
        created += 1
      }
    }

    let deactivated = 0
    for (const w of existing) {
      if (!w.externalLocationId || seenWarehouseIds.has(w.id)) continue
      if (w.archivedAt) continue

      const [reservedAgg, openOrders] = await Promise.all([
        this.prisma.inventoryLevel.aggregate({
          where: { warehouseId: w.id, reserved: { gt: 0 } },
          _sum: { reserved: true },
          _count: true,
        }),
        this.prisma.order.count({
          where: {
            tenantId,
            warehouseId: w.id,
            status: {
              in: ['CONFIRMED', 'READY_TO_SHIP', 'PACKING', 'SHIPPED'] as never[],
            },
          },
        }),
      ])
      const hasEngagement =
        (reservedAgg._count ?? 0) > 0 ||
        (reservedAgg._sum.reserved ?? 0) > 0 ||
        openOrders > 0

      if (hasEngagement) {
        // Ne pas désactiver silencieusement : flag + alerte Monitoring.
        await this.prisma.warehouse.update({
          where: { id: w.id },
          data: { externalLocationMissing: true },
        })
      } else if (w.active) {
        await this.prisma.warehouse.update({
          where: { id: w.id },
          data: { active: false, externalLocationMissing: true },
        })
        deactivated += 1
      } else {
        await this.prisma.warehouse.update({
          where: { id: w.id },
          data: { externalLocationMissing: true },
        })
      }
    }

    // Garantir un défaut parmi les entrepôts mappés actifs.
    const mappedActive = await this.prisma.warehouse.findMany({
      where: {
        tenantId,
        archivedAt: null,
        active: true,
        externalLocationId: { not: null },
      },
      orderBy: [{ isDefault: 'desc' }, { priority: 'asc' }, { name: 'asc' }],
    })
    if (mappedActive.length) {
      const hasDefault = mappedActive.some((w) => w.isDefault)
      if (!hasDefault) {
        await this.prisma.warehouse.updateMany({
          where: { tenantId, isDefault: true },
          data: { isDefault: false },
        })
        await this.prisma.warehouse.update({
          where: { id: mappedActive[0]!.id },
          data: { isDefault: true, priority: 0 },
        })
      }
    }

    const mappings = await this.listChannelMappings(tenantId, locations)
    return { mappings, created, updated, deactivated }
  }

  /** Liste lecture seule emplacement boutique → entrepôt (mode Boutique). */
  async listChannelMappings(
    tenantId: string,
    locations: ChannelLocationForSync[],
  ): Promise<ChannelWarehouseMapping[]> {
    if (!(await this.isBoutiqueMode(tenantId))) return []
    const warehouses = await this.prisma.warehouse.findMany({
      where: { tenantId, externalLocationId: { not: null } },
    })
    return locations.map((loc) => {
      const wh = warehouses.find((w) =>
        warehouseLocationMatches(w.externalLocationId, loc.id, loc.legacyId),
      )
      return {
        locationId: loc.id,
        locationName: loc.name,
        locationAddress: loc.address,
        warehouseId: wh?.id ?? null,
        warehouseName: wh?.name ?? null,
        warehouseActive: wh ? wh.active && !wh.archivedAt : null,
        warehouseIsDefault: wh?.isDefault ?? null,
        externalLocationMissing: wh?.externalLocationMissing ?? false,
      }
    })
  }

  /** Entrepôts dont la emplacement boutique a disparu (Monitoring). */
  async listShopifyLocationMissing(tenantId: string) {
    return this.prisma.warehouse.findMany({
      where: {
        tenantId,
        externalLocationMissing: true,
        archivedAt: null,
      },
      select: {
        id: true,
        name: true,
        externalLocationId: true,
        active: true,
        isDefault: true,
      },
    })
  }

  /**
   * Réordonne les entrepôts actifs (règle PRIORITY).
   * L’entrepôt par défaut est forcé en tête (priority 0).
   */
  async reorder(tenantId: string, orderedIds: string[]) {
    if (!orderedIds.length) throw new BadRequestException(apiMessage('common.required', { field: 'orderedIds' }))
    const active = await this.prisma.warehouse.findMany({
      where: { tenantId, archivedAt: null },
      select: { id: true, isDefault: true },
    })
    const activeIds = new Set(active.map((w) => w.id))
    if (orderedIds.some((id) => !activeIds.has(id)) || orderedIds.length !== activeIds.size) {
      throw new BadRequestException(apiMessage('inventory.warehouseListInvalid'))
    }
    const defaultWh = active.find((w) => w.isDefault)
    let order = [...orderedIds]
    if (defaultWh) {
      order = [defaultWh.id, ...order.filter((id) => id !== defaultWh.id)]
    }
    await this.prisma.$transaction(
      order.map((id, index) =>
        this.prisma.warehouse.update({
          where: { id },
          data: { priority: index },
        }),
      ),
    )
    return this.list(tenantId)
  }

  async update(tenantId: string, id: string, input: Partial<WarehouseInput>) {
    const wh = await this.getOwned(tenantId, id)
    if (wh.archivedAt) throw new BadRequestException(apiMessage('inventory.warehouseArchived'))

    if (input.active === false && wh.externalLocationMissing) {
      const [reservedAgg, openOrders] = await Promise.all([
        this.prisma.inventoryLevel.aggregate({
          where: { warehouseId: id, reserved: { gt: 0 } },
          _sum: { reserved: true },
          _count: true,
        }),
        this.prisma.order.count({
          where: {
            tenantId,
            warehouseId: id,
            status: {
              in: ['CONFIRMED', 'READY_TO_SHIP', 'PACKING', 'SHIPPED'] as never[],
            },
          },
        }),
      ])
      if (
        (reservedAgg._count ?? 0) > 0 ||
        (reservedAgg._sum.reserved ?? 0) > 0 ||
        openOrders > 0
      ) {
        throw new BadRequestException(
          apiMessage('inventory.shopLocationDeleted'),
        )
      }
    }

    const boutique = await this.isBoutiqueMode(tenantId)
    const shopifyMapped = Boolean(wh.externalLocationId)
    // En Boutique, les entrepôts boutique : seulement défaut / actif (nom+adresse via sync).
    if (boutique && shopifyMapped) {
      const allowed =
        input.isDefault !== undefined ||
        input.active !== undefined ||
        input.priority != null
      if (
        input.name != null ||
        input.governorate !== undefined ||
        input.city !== undefined ||
        input.address !== undefined ||
        input.phone !== undefined
      ) {
        throw new BadRequestException(
          apiMessage('inventory.nameAddressFromShop'),
        )
      }
      if (!allowed) {
        throw new BadRequestException(apiMessage('inventory.noApplicableChange'))
      }
    }

    const addressChanged =
      input.governorate !== undefined ||
      input.city !== undefined ||
      input.address !== undefined
    const updated = await this.prisma.$transaction(async (tx) => {
      if (input.isDefault === true) {
        await tx.warehouse.updateMany({
          where: { tenantId, isDefault: true, NOT: { id } },
          data: { isDefault: false },
        })
        // Défaut toujours en tête pour la règle PRIORITY.
        await tx.warehouse.updateMany({
          where: { tenantId, archivedAt: null, NOT: { id } },
          data: { priority: { increment: 1 } },
        })
      }
      if (input.isDefault === false && wh.isDefault) {
        throw new BadRequestException(
          apiMessage('inventory.setOtherDefaultFirst'),
        )
      }
      // Code interne : jamais éditable depuis le client. Backfill seulement s’il manque.
      const needsCode = !wh.code?.trim()
      const code = needsCode
        ? await this.allocateInternalCode(
            tenantId,
            input.name?.trim() || wh.name,
            tx,
            id,
          )
        : undefined
      return tx.warehouse.update({
        where: { id },
        data: {
          ...(input.name != null && !(boutique && shopifyMapped)
            ? { name: input.name.trim() }
            : {}),
          ...(code !== undefined ? { code } : {}),
          ...(input.governorate !== undefined && !(boutique && shopifyMapped)
            ? { governorate: input.governorate?.trim() || null }
            : {}),
          ...(input.city !== undefined && !(boutique && shopifyMapped)
            ? { city: input.city?.trim() || null }
            : {}),
          ...(input.address !== undefined && !(boutique && shopifyMapped)
            ? { address: input.address?.trim() || null }
            : {}),
          ...(input.phone !== undefined && !(boutique && shopifyMapped)
            ? { phone: input.phone?.trim() || null }
            : {}),
          ...(input.priority != null ? { priority: Math.floor(input.priority) } : {}),
          ...(input.active != null ? { active: Boolean(input.active) } : {}),
          ...(input.isDefault != null
            ? {
                isDefault: Boolean(input.isDefault),
                ...(input.isDefault ? { priority: 0 } : {}),
              }
            : {}),
          ...(input.useAsSender != null
            ? { useAsSender: Boolean(input.useAsSender) }
            : {}),
        },
      })
    })
    if (addressChanged) this.scheduleIntigoPickupSync(tenantId)
    return updated
  }

  async archive(tenantId: string, id: string) {
    const wh = await this.getOwned(tenantId, id)
    if (wh.archivedAt) return wh
    if (wh.isDefault) {
      throw new BadRequestException(
        apiMessage('inventory.cannotArchiveDefault'),
      )
    }

    const [stockAgg, reservedAgg, openOrders] = await Promise.all([
      this.prisma.inventoryLevel.aggregate({
        where: { warehouseId: id, onHand: { gt: 0 } },
        _sum: { onHand: true },
        _count: true,
      }),
      this.prisma.inventoryLevel.aggregate({
        where: { warehouseId: id, reserved: { gt: 0 } },
        _sum: { reserved: true },
        _count: true,
      }),
      this.prisma.order.count({
        where: {
          tenantId,
          warehouseId: id,
          status: { in: ['CONFIRMED', 'READY_TO_SHIP', 'PACKING', 'SHIPPED'] as never[] },
        },
      }),
    ])

    const reasons: string[] = []
    if ((stockAgg._count ?? 0) > 0 || (stockAgg._sum.onHand ?? 0) > 0) {
      reasons.push(`stock physique (${stockAgg._sum.onHand ?? 0} unités)`)
    }
    if ((reservedAgg._count ?? 0) > 0 || (reservedAgg._sum.reserved ?? 0) > 0) {
      reasons.push(`réservations ouvertes (${reservedAgg._sum.reserved ?? 0})`)
    }
    if (openOrders > 0) {
      reasons.push(`${openOrders} commande(s) assignée(s)`)
    }
    if (reasons.length) {
      throw new BadRequestException(
        apiMessage('inventory.cannotArchiveReasons', { reasons: reasons.join(', ') }),
      )
    }

    return this.prisma.warehouse.update({
      where: { id },
      data: { archivedAt: new Date(), active: false, isDefault: false },
    })
  }

  async restore(tenantId: string, id: string) {
    await this.getOwned(tenantId, id)
    return this.prisma.warehouse.update({
      where: { id },
      data: { archivedAt: null, active: true },
    })
  }
}
