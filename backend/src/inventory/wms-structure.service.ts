import { randomBytes } from 'crypto'

import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common'
import { AuditSource, Prisma, WarehouseRackType } from '@prisma/client'
import {
  DEFAULT_STRUCTURE_NAMING_RULE,
  STRUCTURE_LIMITS,
  aisleOrdinal,
  choosePutawayLocation,
  comparePickPath,
  detectStructureSlot,
  formatStructureCode,
  normalizeAisle,
  planRackSlots,
  structureBinFill,
  structureLocationBarcode,
  structureRowFill,
  structureSlotInRange,
  structureZoneKey,
  validateRackPlan,
  validateStructureNamingRule,
  type PathSlot,
  type PlannedSlot,
  type PutawayCandidate,
  type PutawayChoice,
  type StructureBinFill,
  type StructureRowFill,
  type StructureRowStats,
} from '@afterlead/shared'

import { ActivityLogService } from '../activity/activity-log.service'
import { PrismaService } from '../prisma/prisma.service'
import { conflictsForRemoval } from './warehouse-layout-removal'
import { excludeKitMarkerBarcodes } from './kit-shopify-marker'
import { WarehouseLayoutService } from './warehouse-layout.service'
import { WmsLocationService } from './wms-location.service'

/** Emplacements techniques créés automatiquement (jamais renommés / désactivés ici). */
export const SYSTEM_LOCATION_CODES = new Set(['STOCK-GENERAL', 'RECV-IN', 'STAGING-OUT', 'COLIS-PRETS'])

const RACK_TYPES = new Set<string>(Object.values(WarehouseRackType))
const LOCATION_CODE_RE = /^[A-Z0-9._/-]{1,40}$/
const AREA_NAME_MAX = 40
const LOCATIONS_LIST_MAX = 1500
const UNORGANIZED_LIST_MAX = 500
export const GENERAL_STOCK_CODE = 'STOCK-GENERAL'

export type OrganizeInput = {
  items: Array<{ locationId: string; aisle: string; rackNo: number; levelNo: number; binNo: number }>
  renameCodes?: boolean
  areaId?: string | null
  zoneName?: string | null
  rackType?: string
}

export type OrganizeProblem =
  | 'NOT_FOUND'
  | 'SYSTEM'
  | 'ALREADY_ORGANIZED'
  | 'RANGE'
  | 'SLOT_TAKEN'
  | 'DUPLICATE'
  | 'CODE_TAKEN'

export type AreaFlags = { temperatureControlled?: boolean; secure?: boolean; returnsArea?: boolean }
const AREA_FLAG_KEYS = ['temperatureControlled', 'secure', 'returnsArea'] as const

export type RowStatsDto = StructureRowStats & { fill: StructureRowFill; percent: number }

export type StructureBinDto = {
  locationId: string
  code: string
  binNo: number
  capacity: number | null
  onHand: number
  reserved: number
  fill: StructureBinFill
}

export type StructureLevelDto = { levelNo: number; stats: RowStatsDto; bins: StructureBinDto[] }
export type StructureRackDto = {
  rackNo: number
  rackType: WarehouseRackType
  stats: RowStatsDto
  levels: StructureLevelDto[]
}
export type StructureAisleDto = { aisle: string; stats: RowStatsDto; racks: StructureRackDto[] }
export type StructureZoneDto = {
  areaId: string | null
  name: string | null
  stats: RowStatsDto
  aisles: StructureAisleDto[]
}

export type DeactivateScope = {
  areaId?: string
  aisle?: string
  rackNo?: number
  levelNo?: number
  locationIds?: string[]
}

export type RemovalConflictDto = {
  locationId: string
  code: string
  reasons: string[]
  onHand: number
  reserved: number
  products: Array<{ variantId: string; sku: string | null; title: string; onHand: number }>
}

type SlotWithLocation = {
  locationId: string
  areaId: string | null
  rackType: WarehouseRackType
  aisle: string
  rackNo: number
  levelNo: number
  binNo: number
  location: { id: string; code: string; capacity: number | null; active: boolean }
}

function emptyStats(): StructureRowStats {
  return { bins: 0, onHand: 0, capacity: 0, emptyBins: 0, fullBins: 0 }
}

function addBin(stats: StructureRowStats, bin: StructureBinDto) {
  stats.bins += 1
  stats.onHand += bin.onHand
  stats.capacity += bin.capacity ?? 0
  if (bin.fill === 'empty') stats.emptyBins += 1
  if (bin.fill === 'full' || bin.fill === 'over') stats.fullBins += 1
}

function withFill(stats: StructureRowStats): RowStatsDto {
  return { ...stats, ...structureRowFill(stats) }
}

function newLocationId() {
  return `wl_${randomBytes(10).toString('hex')}`
}

/**
 * Structure WMS sans dessin : zones libres, allées, racks, niveaux, casiers.
 * Les codes sont générés par la règle de nommage du tenant (A-01-2-03).
 */
@Injectable()
export class WmsStructureService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly locations: WmsLocationService,
    private readonly layout: WarehouseLayoutService,
    @Optional() private readonly activity?: ActivityLogService,
  ) {}

  // ——— Settings ———

  async getNamingRule(tenantId: string): Promise<string> {
    const row = await this.prisma.wmsStructureSettings.findUnique({ where: { tenantId } })
    return row?.namingRule ?? DEFAULT_STRUCTURE_NAMING_RULE
  }

  async updateNamingRule(tenantId: string, namingRule: string, actorUserId?: string) {
    const rule = (namingRule ?? '').trim()
    const err = validateStructureNamingRule(rule)
    if (err) throw new BadRequestException(`NAMING_RULE_${err}`)
    const row = await this.prisma.wmsStructureSettings.upsert({
      where: { tenantId },
      create: { tenantId, namingRule: rule },
      update: { namingRule: rule },
    })
    await this.log(tenantId, actorUserId, 'wms.structure.naming_rule', tenantId, `Naming rule ${rule}`)
    return { namingRule: row.namingRule }
  }

  // ——— Zones (areas) ———

  async listAreas(tenantId: string, warehouseId: string) {
    await this.assertWarehouse(tenantId, warehouseId)
    return this.prisma.warehouseArea.findMany({
      where: { tenantId, warehouseId, active: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, sortOrder: true },
    })
  }

  /** Returns the existing zone when the name only differs by case / accents / spacing. */
  async createArea(tenantId: string, warehouseId: string, rawName: string, actorUserId?: string) {
    await this.assertWarehouse(tenantId, warehouseId)
    const name = this.cleanAreaName(rawName)
    const existing = await this.findAreaByName(warehouseId, name)
    if (existing?.active) {
      return { id: existing.id, name: existing.name, sortOrder: existing.sortOrder, existing: true }
    }
    const max = await this.prisma.warehouseArea.aggregate({
      where: { warehouseId },
      _max: { sortOrder: true },
    })
    const sortOrder = (max._max.sortOrder ?? 0) + 10
    const area = existing
      ? await this.prisma.warehouseArea.update({
          where: { id: existing.id },
          data: { active: true, sortOrder },
        })
      : await this.prisma.warehouseArea.create({
          data: { tenantId, warehouseId, name, sortOrder },
        })
    await this.log(tenantId, actorUserId, 'wms.structure.zone_created', area.id, `Zone ${area.name}`)
    return { id: area.id, name: area.name, sortOrder: area.sortOrder, existing: false }
  }

  async renameArea(tenantId: string, warehouseId: string, areaId: string, rawName: string, actorUserId?: string) {
    const area = await this.prisma.warehouseArea.findFirst({
      where: { id: areaId, tenantId, warehouseId, active: true },
    })
    if (!area) throw new NotFoundException('ZONE_NOT_FOUND')
    const name = this.cleanAreaName(rawName)
    if (name === area.name) return { id: area.id, name }
    const clash = await this.findAreaByName(warehouseId, name, area.id)
    if (clash) throw new BadRequestException(`ZONE_EXISTS ${clash.name}`)
    await this.prisma.warehouseArea.update({ where: { id: area.id }, data: { name } })
    await this.log(tenantId, actorUserId, 'wms.structure.zone_renamed', area.id, `${area.name} → ${name}`)
    return { id: area.id, name }
  }

  // ——— Structure tree ———

  async getStructure(tenantId: string, warehouseId: string) {
    const warehouse = await this.assertWarehouse(tenantId, warehouseId)
    await this.locations.ensureDefaultLocation(tenantId, warehouseId)
    const [namingRule, areas, slots, others] = await Promise.all([
      this.getNamingRule(tenantId),
      this.prisma.warehouseArea.findMany({
        where: { tenantId, warehouseId, active: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: { id: true, name: true, sortOrder: true, temperatureControlled: true, secure: true, returnsArea: true },
      }),
      this.loadSlots(tenantId, warehouseId, true),
      this.prisma.warehouseLocation.findMany({
        where: { tenantId, warehouseId, active: true, slot: { is: null } },
        select: { id: true, code: true, isDefault: true },
      }),
    ])
    const stock = await this.stockByLocation([
      ...slots.map((s) => s.locationId),
      ...others.map((o) => o.id),
    ])

    const zoneMap = new Map<string, StructureZoneDto & { _stats: StructureRowStats }>()
    const zoneKey = (areaId: string | null) => areaId ?? '__none__'
    for (const a of areas) {
      zoneMap.set(a.id, { areaId: a.id, name: a.name, aisles: [], stats: withFill(emptyStats()), _stats: emptyStats() })
    }

    const sorted = [...slots].sort((a, b) =>
      comparePickPath(
        { code: a.location.code, slot: a },
        { code: b.location.code, slot: b },
      ),
    )
    type AisleAcc = StructureAisleDto & { _stats: StructureRowStats }
    type RackAcc = StructureRackDto & { _stats: StructureRowStats }
    type LevelAcc = StructureLevelDto & { _stats: StructureRowStats }
    const aisleIdx = new Map<string, AisleAcc>()
    const rackIdx = new Map<string, RackAcc>()
    const levelIdx = new Map<string, LevelAcc>()

    for (const s of sorted) {
      const zKey = zoneKey(s.areaId && zoneMap.has(s.areaId) ? s.areaId : null)
      let zone = zoneMap.get(zKey)
      if (!zone) {
        zone = { areaId: null, name: null, aisles: [], stats: withFill(emptyStats()), _stats: emptyStats() }
        zoneMap.set(zKey, zone)
      }
      const aKey = `${zKey}|${s.aisle}`
      let aisle = aisleIdx.get(aKey)
      if (!aisle) {
        aisle = { aisle: s.aisle, racks: [], stats: withFill(emptyStats()), _stats: emptyStats() }
        aisleIdx.set(aKey, aisle)
        zone.aisles.push(aisle)
      }
      const rKey = `${aKey}|${s.rackNo}`
      let rack = rackIdx.get(rKey)
      if (!rack) {
        rack = { rackNo: s.rackNo, rackType: s.rackType, levels: [], stats: withFill(emptyStats()), _stats: emptyStats() }
        rackIdx.set(rKey, rack)
        aisle.racks.push(rack)
      }
      const lKey = `${rKey}|${s.levelNo}`
      let level = levelIdx.get(lKey)
      if (!level) {
        level = { levelNo: s.levelNo, bins: [], stats: withFill(emptyStats()), _stats: emptyStats() }
        levelIdx.set(lKey, level)
        rack.levels.push(level)
      }
      const st = stock.get(s.locationId) ?? { onHand: 0, reserved: 0 }
      const bin: StructureBinDto = {
        locationId: s.locationId,
        code: s.location.code,
        binNo: s.binNo,
        capacity: s.location.capacity,
        onHand: st.onHand,
        reserved: st.reserved,
        fill: structureBinFill(st.onHand, s.location.capacity),
      }
      level.bins.push(bin)
      for (const acc of [level._stats, rack._stats, aisle._stats, zone._stats]) addBin(acc, bin)
    }

    const finalize = <T extends { _stats: StructureRowStats; stats: RowStatsDto }>(n: T) => {
      n.stats = withFill(n._stats)
      delete (n as Partial<T>)._stats
    }
    for (const l of levelIdx.values()) {
      l.bins.sort((a, b) => a.binNo - b.binNo)
      finalize(l)
    }
    for (const r of rackIdx.values()) {
      r.levels.sort((a, b) => a.levelNo - b.levelNo)
      finalize(r)
    }
    for (const a of aisleIdx.values()) {
      a.racks.sort((x, y) => x.rackNo - y.rackNo)
      finalize(a)
    }
    const zones = [...zoneMap.values()]
    for (const z of zones) {
      z.aisles.sort((x, y) => aisleOrdinal(x.aisle) - aisleOrdinal(y.aisle) || x.aisle.localeCompare(y.aisle))
      finalize(z)
    }
    zones.sort((a, b) => (a.areaId === null ? 1 : 0) - (b.areaId === null ? 1 : 0))

    const otherStock = others.reduce((sum, o) => sum + (stock.get(o.id)?.onHand ?? 0), 0)
    const general =
      others.find((o) => o.code === GENERAL_STOCK_CODE) ?? others.find((o) => o.isDefault) ?? null
    const generalStock = general
      ? {
          locationId: general.id,
          code: general.code,
          onHand: stock.get(general.id)?.onHand ?? 0,
          reserved: stock.get(general.id)?.reserved ?? 0,
        }
      : null
    const unorganized = others
      .filter((o) => !this.isSystem(o))
      .map((o) => ({
        locationId: o.id,
        code: o.code,
        onHand: stock.get(o.id)?.onHand ?? 0,
        reserved: stock.get(o.id)?.reserved ?? 0,
        detected: detectStructureSlot(o.code, namingRule),
      }))
      .sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }))

    const usage = new Map<string, { aisle: string; places: number; unorganized: number }>()
    const bump = (aisle: string, key: 'places' | 'unorganized') => {
      const row = usage.get(aisle) ?? { aisle, places: 0, unorganized: 0 }
      row[key] += 1
      usage.set(aisle, row)
    }
    for (const s of slots) bump(s.aisle, 'places')
    for (const u of unorganized) if (u.detected) bump(u.detected.aisle, 'unorganized')

    const totals = emptyStats()
    for (const z of zones) {
      totals.bins += z.stats.bins
      totals.onHand += z.stats.onHand
      totals.capacity += z.stats.capacity
      totals.emptyBins += z.stats.emptyBins
      totals.fullBins += z.stats.fullBins
    }

    return {
      warehouse: { id: warehouse.id, name: warehouse.name },
      namingRule,
      areas,
      zones: zones as StructureZoneDto[],
      totals: withFill(totals),
      aisles: [...new Set(slots.map((s) => s.aisle))].sort(
        (a, b) => aisleOrdinal(a) - aisleOrdinal(b) || a.localeCompare(b),
      ),
      other: {
        locations: others.filter((o) => !this.isSystem(o)).length,
        systemLocations: others.filter((o) => this.isSystem(o)).length,
        onHand: otherStock,
      },
      generalStock,
      unorganized: {
        count: unorganized.length,
        onHand: unorganized.reduce((sum, u) => sum + u.onHand, 0),
        items: unorganized.slice(0, UNORGANIZED_LIST_MAX),
      },
      aisleUsage: [...usage.values()].sort(
        (a, b) => aisleOrdinal(a.aisle) - aisleOrdinal(b.aisle) || a.aisle.localeCompare(b.aisle),
      ),
      hasStructure: slots.length > 0,
      hasLocations: slots.length + unorganized.length > 0,
    }
  }

  // ——— Unorganized places (codes created outside the structure) ———

  async previewOrganize(tenantId: string, warehouseId: string, input: OrganizeInput) {
    const plan = await this.planOrganize(tenantId, warehouseId, input)
    return {
      rows: plan.rows.map(({ locationId, code, newCode, slot, problem }) => ({
        locationId,
        code,
        newCode,
        slot,
        problem,
      })),
      ok: plan.rows.every((r) => !r.problem),
    }
  }

  async organize(tenantId: string, warehouseId: string, input: OrganizeInput, actorUserId?: string) {
    const plan = await this.planOrganize(tenantId, warehouseId, input)
    const bad = plan.rows.filter((r) => r.problem)
    if (bad.length) {
      throw new BadRequestException(
        `ORGANIZE_CONFLICT ${bad
          .slice(0, 5)
          .map((r) => r.code)
          .join(', ')}`,
      )
    }
    if (!plan.rows.length) return { organized: 0, renamed: 0 }
    const areaId = await this.resolveAreaId(tenantId, warehouseId, input)
    const rackType = (input.rackType ?? 'SHELVING') as WarehouseRackType
    if (!RACK_TYPES.has(rackType)) throw new BadRequestException('RACK_TYPE_INVALID')
    const renames = plan.rows.filter((r) => r.newCode !== r.code)
    try {
      await this.prisma.$transaction(
        async (tx) => {
          for (const r of renames) {
            await tx.warehouseLocation.update({ where: { id: r.locationId }, data: { code: `~${r.locationId}` } })
          }
          for (const r of renames) {
            await tx.warehouseLocation.update({
              where: { id: r.locationId },
              data: { code: r.newCode, barcode: structureLocationBarcode(r.newCode) },
            })
          }
          await tx.warehouseLocationSlot.createMany({
            data: plan.rows.map((r) => ({
              locationId: r.locationId,
              tenantId,
              warehouseId,
              areaId,
              rackType,
              aisle: r.slot.aisle,
              rackNo: r.slot.rackNo,
              levelNo: r.slot.levelNo,
              binNo: r.slot.binNo,
            })),
          })
        },
        { timeout: 60_000 },
      )
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new BadRequestException('ORGANIZE_CONFLICT')
      }
      throw e
    }
    this.layout.invalidateOccupancyCache(warehouseId)
    await this.log(
      tenantId,
      actorUserId,
      'wms.structure.organized',
      warehouseId,
      `${plan.rows.length} places attached, ${renames.length} renamed`,
    )
    return { organized: plan.rows.length, renamed: renames.length }
  }

  /** Empty = no stock, no reservation and no open putaway / pick / count line. */
  async archiveEmptyUnorganized(
    tenantId: string,
    warehouseId: string,
    opts: { dryRun?: boolean },
    actorUserId?: string,
  ) {
    await this.assertWarehouse(tenantId, warehouseId)
    const others = await this.prisma.warehouseLocation.findMany({
      where: { tenantId, warehouseId, active: true, slot: { is: null } },
      select: { id: true, code: true, isDefault: true },
    })
    const candidates = others.filter((o) => !this.isSystem(o))
    const conflicts = await this.removalConflicts(
      tenantId,
      candidates.map((c) => c.id),
    )
    const blocked = new Set(conflicts.map((c) => c.locationId))
    const archivable = candidates
      .filter((c) => !blocked.has(c.id))
      .sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }))
    if (!opts.dryRun && archivable.length) {
      await this.prisma.warehouseLocation.updateMany({
        where: { tenantId, warehouseId, id: { in: archivable.map((a) => a.id) } },
        data: { active: false },
      })
      this.layout.invalidateOccupancyCache(warehouseId)
      await this.log(
        tenantId,
        actorUserId,
        'wms.structure.unorganized_archived',
        warehouseId,
        `${archivable.length} empty places archived`,
      )
    }
    return {
      archivable: archivable.map((a) => ({ locationId: a.id, code: a.code })),
      blocked: conflicts.map((c) => ({ locationId: c.locationId, code: c.code, reasons: c.reasons })),
      archived: opts.dryRun ? 0 : archivable.length,
    }
  }

  // ——— Add racks / levels / bins ———

  async previewRacks(
    tenantId: string,
    warehouseId: string,
    input: {
      areaId?: string | null
      rackType?: string
      aisle: string
      rackCount: number
      levels: number
      binsPerLevel: number
      capacity?: number | null
    },
  ) {
    const plan = await this.planRacks(tenantId, warehouseId, input)
    const conflicts = await this.existingCodes(warehouseId, plan.slots.map((s) => s.code))
    return {
      count: plan.slots.length,
      startRack: plan.startRack,
      first: plan.slots[0]?.code ?? null,
      last: plan.slots[plan.slots.length - 1]?.code ?? null,
      codes: plan.slots.slice(0, 400).map((s) => s.code),
      truncated: plan.slots.length > 400,
      conflicts: conflicts.slice(0, 20),
      namingRule: plan.rule,
    }
  }

  async createRacks(
    tenantId: string,
    warehouseId: string,
    input: {
      areaId?: string | null
      rackType?: string
      aisle: string
      rackCount: number
      levels: number
      binsPerLevel: number
      capacity?: number | null
      areaFlags?: AreaFlags
    },
    actorUserId?: string,
  ) {
    const plan = await this.planRacks(tenantId, warehouseId, input)
    const created = await this.insertSlots(tenantId, warehouseId, plan.slots, {
      areaId: plan.areaId,
      rackType: plan.rackType,
      capacity: input.capacity ?? null,
    })
    const flags = Object.fromEntries(AREA_FLAG_KEYS.filter((k) => input.areaFlags?.[k] === true).map((k) => [k, true]))
    if (plan.areaId && Object.keys(flags).length) {
      await this.prisma.warehouseArea.updateMany({ where: { id: plan.areaId, tenantId, warehouseId }, data: flags })
    }
    await this.log(
      tenantId,
      actorUserId,
      'wms.structure.racks_created',
      warehouseId,
      `${created} locations ${plan.slots[0]?.code} … ${plan.slots[plan.slots.length - 1]?.code}`,
    )
    return {
      created,
      first: plan.slots[0]?.code ?? null,
      last: plan.slots[plan.slots.length - 1]?.code ?? null,
    }
  }

  async addLevel(
    tenantId: string,
    warehouseId: string,
    input: { aisle: string; rackNo: number; bins?: number; capacity?: number | null },
    actorUserId?: string,
  ) {
    await this.assertWarehouse(tenantId, warehouseId)
    const aisle = normalizeAisle(input.aisle)
    const rackSlots = await this.prisma.warehouseLocationSlot.findMany({
      where: { tenantId, warehouseId, aisle, rackNo: Number(input.rackNo) },
      include: { location: { select: { capacity: true, active: true } }, area: { select: { name: true } } },
    })
    if (!rackSlots.length) throw new NotFoundException('RACK_NOT_FOUND')
    const levelNo = Math.max(...rackSlots.map((s) => s.levelNo)) + 1
    if (levelNo > STRUCTURE_LIMITS.levels) throw new BadRequestException('LEVELS_RANGE')
    const active = rackSlots.filter((s) => s.location.active)
    const topLevel = active.length ? Math.max(...active.map((s) => s.levelNo)) : 0
    const top = active.filter((s) => s.levelNo === topLevel)
    const bins = Number(input.bins ?? (top.length || 1))
    if (!Number.isInteger(bins) || bins < 1 || bins > STRUCTURE_LIMITS.bins) {
      throw new BadRequestException('BINS_RANGE')
    }
    const capacity = input.capacity !== undefined ? input.capacity : (top[0]?.location.capacity ?? null)
    this.assertCapacity(capacity)
    const sample = rackSlots[0]!
    const rule = await this.getNamingRule(tenantId)
    const slots: PlannedSlot[] = []
    for (let binNo = 1; binNo <= bins; binNo++) {
      slots.push({
        aisle,
        rackNo: sample.rackNo,
        levelNo,
        binNo,
        code: formatStructureCode(rule, {
          aisle,
          rack: sample.rackNo,
          level: levelNo,
          bin: binNo,
          zone: sample.area?.name,
        }),
      })
    }
    const created = await this.insertSlots(tenantId, warehouseId, slots, {
      areaId: sample.areaId,
      rackType: sample.rackType,
      capacity,
    })
    await this.log(tenantId, actorUserId, 'wms.structure.level_added', warehouseId, `${aisle}-${sample.rackNo} level ${levelNo} ×${created}`)
    return { created, levelNo, first: slots[0]?.code ?? null, last: slots[slots.length - 1]?.code ?? null }
  }

  async addBins(
    tenantId: string,
    warehouseId: string,
    input: { aisle: string; rackNo: number; levelNo: number; count: number; capacity?: number | null },
    actorUserId?: string,
  ) {
    await this.assertWarehouse(tenantId, warehouseId)
    const aisle = normalizeAisle(input.aisle)
    const levelSlots = await this.prisma.warehouseLocationSlot.findMany({
      where: {
        tenantId,
        warehouseId,
        aisle,
        rackNo: Number(input.rackNo),
        levelNo: Number(input.levelNo),
      },
      include: { location: { select: { capacity: true, active: true } }, area: { select: { name: true } } },
    })
    if (!levelSlots.length) throw new NotFoundException('LEVEL_NOT_FOUND')
    const count = Number(input.count)
    const startBin = Math.max(...levelSlots.map((s) => s.binNo)) + 1
    if (!Number.isInteger(count) || count < 1 || startBin + count - 1 > STRUCTURE_LIMITS.bins) {
      throw new BadRequestException('BINS_RANGE')
    }
    const activeSample = levelSlots.find((s) => s.location.active) ?? levelSlots[0]!
    const capacity = input.capacity !== undefined ? input.capacity : activeSample.location.capacity
    this.assertCapacity(capacity)
    const rule = await this.getNamingRule(tenantId)
    const slots: PlannedSlot[] = []
    for (let binNo = startBin; binNo < startBin + count; binNo++) {
      slots.push({
        aisle,
        rackNo: activeSample.rackNo,
        levelNo: activeSample.levelNo,
        binNo,
        code: formatStructureCode(rule, {
          aisle,
          rack: activeSample.rackNo,
          level: activeSample.levelNo,
          bin: binNo,
          zone: activeSample.area?.name,
        }),
      })
    }
    const created = await this.insertSlots(tenantId, warehouseId, slots, {
      areaId: activeSample.areaId,
      rackType: activeSample.rackType,
      capacity,
    })
    await this.log(
      tenantId,
      actorUserId,
      'wms.structure.bins_added',
      warehouseId,
      `${aisle}-${activeSample.rackNo}-${activeSample.levelNo} ×${created}`,
    )
    return { created, first: slots[0]?.code ?? null, last: slots[slots.length - 1]?.code ?? null }
  }

  // ——— Rename ———

  async renameAisle(
    tenantId: string,
    warehouseId: string,
    input: { aisle: string; newAisle: string },
    actorUserId?: string,
  ) {
    await this.assertWarehouse(tenantId, warehouseId)
    const from = normalizeAisle(input.aisle)
    const to = normalizeAisle(input.newAisle ?? '')
    if (!to) throw new BadRequestException('AISLE_REQUIRED')
    if (from === to) return { renamed: 0 }
    const taken = await this.prisma.warehouseLocationSlot.count({ where: { warehouseId, aisle: to } })
    if (taken) throw new BadRequestException('AISLE_EXISTS')
    const slots = await this.prisma.warehouseLocationSlot.findMany({
      where: { tenantId, warehouseId, aisle: from },
      include: { area: { select: { name: true } } },
    })
    if (!slots.length) throw new NotFoundException('AISLE_NOT_FOUND')
    const rule = await this.getNamingRule(tenantId)
    const next = slots.map((s) => ({
      locationId: s.locationId,
      code: formatStructureCode(rule, {
        aisle: to,
        rack: s.rackNo,
        level: s.levelNo,
        bin: s.binNo,
        zone: s.area?.name,
      }),
    }))
    const ids = new Set(next.map((n) => n.locationId))
    const clash = await this.prisma.warehouseLocation.findMany({
      where: { warehouseId, code: { in: next.map((n) => n.code), mode: 'insensitive' }, id: { notIn: [...ids] } },
      select: { code: true },
      take: 20,
    })
    if (clash.length) throw new BadRequestException(`CODE_CONFLICT ${clash.map((c) => c.code).join(', ')}`)

    await this.prisma.$transaction(
      async (tx) => {
        // Codes temporaires d’abord : évite les collisions croisées sur l’index unique.
        for (const n of next) {
          await tx.warehouseLocation.update({
            where: { id: n.locationId },
            data: { code: `~${n.locationId}` },
          })
        }
        for (const n of next) {
          await tx.warehouseLocation.update({
            where: { id: n.locationId },
            data: { code: n.code, barcode: structureLocationBarcode(n.code) },
          })
        }
        await tx.warehouseLocationSlot.updateMany({
          where: { warehouseId, aisle: from },
          data: { aisle: to },
        })
      },
      { timeout: 60_000 },
    )
    await this.log(tenantId, actorUserId, 'wms.structure.aisle_renamed', warehouseId, `${from} → ${to} ×${next.length}`)
    return { renamed: next.length }
  }

  async renameLocation(
    tenantId: string,
    warehouseId: string,
    locationId: string,
    rawCode: string,
    actorUserId?: string,
  ) {
    const loc = await this.prisma.warehouseLocation.findFirst({
      where: { id: locationId, tenantId, warehouseId },
    })
    if (!loc) throw new NotFoundException('LOCATION_NOT_FOUND')
    if (this.isSystem(loc)) throw new BadRequestException('SYSTEM_LOCATION')
    const code = (rawCode ?? '').trim().toUpperCase()
    if (!LOCATION_CODE_RE.test(code)) throw new BadRequestException('CODE_INVALID')
    if (code === loc.code) return { id: loc.id, code }
    const clash = await this.prisma.warehouseLocation.findFirst({
      where: { warehouseId, code: { equals: code, mode: 'insensitive' }, id: { not: loc.id } },
      select: { id: true },
    })
    if (clash) throw new BadRequestException(`CODE_CONFLICT ${code}`)
    await this.prisma.warehouseLocation.update({
      where: { id: loc.id },
      data: { code, barcode: structureLocationBarcode(code) },
    })
    await this.log(tenantId, actorUserId, 'wms.structure.location_renamed', loc.id, `${loc.code} → ${code}`)
    return { id: loc.id, code }
  }

  // ——— Deactivate (blocked while stock / tasks) ———

  async checkDeactivate(tenantId: string, warehouseId: string, scope: DeactivateScope) {
    const ids = await this.resolveScope(tenantId, warehouseId, scope)
    const conflicts = await this.removalConflicts(tenantId, ids)
    return { locations: ids.length, conflicts }
  }

  async deactivate(
    tenantId: string,
    warehouseId: string,
    scope: DeactivateScope,
    actorUserId?: string,
  ) {
    const ids = await this.resolveScope(tenantId, warehouseId, scope)
    const conflicts = await this.removalConflicts(tenantId, ids)
    if (conflicts.length) {
      throw new BadRequestException(
        `STRUCTURE_REMOVAL_BLOCKED ${conflicts
          .slice(0, 5)
          .map((c) => c.code)
          .join(', ')}`,
      )
    }
    if (ids.length) {
      await this.prisma.warehouseLocation.updateMany({
        where: { id: { in: ids }, tenantId },
        data: { active: false },
      })
    }
    if (scope.areaId && !scope.aisle && !scope.locationIds?.length) {
      await this.prisma.warehouseArea.updateMany({
        where: { id: scope.areaId, tenantId, warehouseId },
        data: { active: false },
      })
    }
    this.layout.invalidateOccupancyCache(warehouseId)
    await this.log(tenantId, actorUserId, 'wms.structure.deactivated', warehouseId, `${ids.length} locations`)
    return { deactivated: ids.length }
  }

  // ——— Locations table + drawer ———

  async listLocations(
    tenantId: string,
    warehouseId: string,
    filters: { areaId?: string; aisle?: string; fill?: string; q?: string },
  ) {
    await this.assertWarehouse(tenantId, warehouseId)
    const locs = await this.prisma.warehouseLocation.findMany({
      where: { tenantId, warehouseId, active: true },
      select: {
        id: true,
        code: true,
        barcode: true,
        capacity: true,
        sortOrder: true,
        isDefault: true,
        zone: { select: { type: true, name: true } },
        slot: {
          select: {
            aisle: true,
            rackNo: true,
            levelNo: true,
            binNo: true,
            rackType: true,
            areaId: true,
            area: { select: { name: true } },
          },
        },
      },
    })
    const ids = locs.map((l) => l.id)
    const [stock, products] = await Promise.all([
      this.stockByLocation(ids),
      ids.length
        ? this.prisma.inventoryLevel.groupBy({
            by: ['locationId'],
            where: { locationId: { in: ids }, onHand: { gt: 0 } },
            _count: { _all: true },
          })
        : Promise.resolve([] as Array<{ locationId: string | null; _count: { _all: number } }>),
    ])
    const productCount = new Map(products.map((p) => [p.locationId, p._count._all]))

    const q = (filters.q ?? '').trim()
    let matchByLoc: Map<string, Array<{ variantId: string; sku: string | null; title: string; qty: number }>> | null =
      null
    let codeMatches: Set<string> | null = null
    if (q) {
      const lower = q.toLowerCase()
      codeMatches = new Set(
        locs
          .filter(
            (l) =>
              l.code.toLowerCase().includes(lower) ||
              (l.barcode ?? '').toLowerCase().includes(lower),
          )
          .map((l) => l.id),
      )
      const variants = await this.prisma.variant.findMany({
        where: {
          tenantId,
          OR: [
            { sku: { contains: q, mode: 'insensitive' } },
            { barcode: { contains: q, mode: 'insensitive' } },
            { title: { contains: q, mode: 'insensitive' } },
            { product: { title: { contains: q, mode: 'insensitive' } } },
            {
              barcodes: {
                some: excludeKitMarkerBarcodes({
                  value: { contains: q, mode: 'insensitive' },
                }),
              },
            },
          ],
        },
        take: 50,
        select: { id: true, sku: true, title: true, product: { select: { title: true } } },
      })
      matchByLoc = new Map()
      if (variants.length) {
        const levels = await this.prisma.inventoryLevel.findMany({
          where: { warehouseId, variantId: { in: variants.map((v) => v.id) }, onHand: { gt: 0 } },
          select: { locationId: true, variantId: true, onHand: true },
        })
        const vById = new Map(variants.map((v) => [v.id, v]))
        for (const lv of levels) {
          if (!lv.locationId) continue
          const v = vById.get(lv.variantId)
          if (!v) continue
          const list = matchByLoc.get(lv.locationId) ?? []
          list.push({
            variantId: v.id,
            sku: v.sku,
            title: v.title && v.title !== 'Default Title' ? `${v.product.title} · ${v.title}` : v.product.title,
            qty: lv.onHand,
          })
          matchByLoc.set(lv.locationId, list)
        }
      }
    }

    const fillFilter = filters.fill?.trim()
    const areaFilter = filters.areaId?.trim()
    const aisleFilter = filters.aisle ? normalizeAisle(filters.aisle) : ''

    const rows = locs
      .map((l) => {
        const st = stock.get(l.id) ?? { onHand: 0, reserved: 0 }
        return {
          id: l.id,
          code: l.code,
          barcode: l.barcode,
          areaId: l.slot?.areaId ?? null,
          areaName: l.slot?.area?.name ?? null,
          zoneName: l.zone.name,
          zoneType: l.zone.type,
          rackType: l.slot?.rackType ?? null,
          aisle: l.slot?.aisle ?? null,
          rackNo: l.slot?.rackNo ?? null,
          levelNo: l.slot?.levelNo ?? null,
          binNo: l.slot?.binNo ?? null,
          capacity: l.capacity,
          onHand: st.onHand,
          reserved: st.reserved,
          productCount: productCount.get(l.id) ?? 0,
          fill: structureBinFill(st.onHand, l.capacity),
          isSystem: this.isSystem(l),
          sortOrder: l.sortOrder,
          slot: l.slot
            ? { aisle: l.slot.aisle, rackNo: l.slot.rackNo, levelNo: l.slot.levelNo, binNo: l.slot.binNo }
            : null,
          matches: matchByLoc?.get(l.id) ?? [],
        }
      })
      .filter((r) => {
        if (q && !(codeMatches?.has(r.id) || r.matches.length)) return false
        if (areaFilter === 'none' && r.areaId) return false
        if (areaFilter && areaFilter !== 'none' && r.areaId !== areaFilter) return false
        if (aisleFilter && r.aisle !== aisleFilter) return false
        if (fillFilter === 'empty' && r.fill !== 'empty') return false
        if (fillFilter === 'partial' && r.fill !== 'partial') return false
        if (fillFilter === 'full' && r.fill !== 'full' && r.fill !== 'over') return false
        return true
      })
      .sort(comparePickPath)

    return {
      total: rows.length,
      truncated: rows.length > LOCATIONS_LIST_MAX,
      rows: rows.slice(0, LOCATIONS_LIST_MAX).map(({ slot: _slot, sortOrder: _so, ...r }) => r),
    }
  }

  async getLocationDetail(tenantId: string, warehouseId: string, locationId: string) {
    const base = await this.layout.getBinDetail(tenantId, warehouseId, locationId)
    const variantIds = [
      ...new Set([
        ...base.fifoLayers.map((l) => l.variantId),
        ...base.recentMovements.map((m) => m.variantId),
      ]),
    ]
    const locIds = [
      ...new Set(
        base.recentMovements.flatMap((m) => [m.locationFromId, m.locationToId]).filter(Boolean) as string[],
      ),
    ]
    const [slot, variants, locs, actors] = await Promise.all([
      this.prisma.warehouseLocationSlot.findUnique({
        where: { locationId },
        select: { aisle: true, rackNo: true, levelNo: true, binNo: true, rackType: true, area: { select: { name: true } } },
      }),
      variantIds.length
        ? this.prisma.variant.findMany({
            where: { id: { in: variantIds }, tenantId },
            select: { id: true, sku: true, title: true, product: { select: { title: true } } },
          })
        : Promise.resolve([]),
      locIds.length
        ? this.prisma.warehouseLocation.findMany({ where: { id: { in: locIds }, tenantId }, select: { id: true, code: true } })
        : Promise.resolve([]),
      this.prisma.inventoryMovement
        .findMany({
          where: { id: { in: base.recentMovements.map((m) => m.id) } },
          select: { id: true, actorUserId: true },
        })
        .then(async (rows) => {
          const userIds = [...new Set(rows.map((r) => r.actorUserId).filter(Boolean) as string[])]
          const users = userIds.length
            ? await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true } })
            : []
          const nameById = new Map(users.map((u) => [u.id, u.fullName]))
          return new Map(rows.map((r) => [r.id, r.actorUserId ? nameById.get(r.actorUserId) ?? null : null]))
        }),
    ])
    const vById = new Map(variants.map((v) => [v.id, v]))
    const label = (id: string) => {
      const v = vById.get(id)
      if (!v) return { sku: null as string | null, title: '—' }
      return {
        sku: v.sku,
        title: v.title && v.title !== 'Default Title' ? `${v.product.title} · ${v.title}` : v.product.title,
      }
    }
    const codeById = new Map(locs.map((l) => [l.id, l.code]))
    return {
      ...base,
      location: {
        ...base.location,
        areaName: slot?.area?.name ?? null,
        rackType: slot?.rackType ?? null,
        aisle: slot?.aisle ?? null,
        rackNo: slot?.rackNo ?? null,
        levelNo: slot?.levelNo ?? null,
        binNo: slot?.binNo ?? null,
        isSystem: SYSTEM_LOCATION_CODES.has(base.location.code),
      },
      fifoLayers: base.fifoLayers.map((l) => ({ ...l, ...label(l.variantId) })),
      recentMovements: base.recentMovements.map((m) => ({
        ...m,
        ...label(m.variantId),
        fromCode: m.locationFromId ? codeById.get(m.locationFromId) ?? null : null,
        toCode: m.locationToId ? codeById.get(m.locationToId) ?? null : null,
        actorName: actors.get(m.id) ?? null,
      })),
    }
  }

  // ——— Putaway suggestion ———

  /**
   * Suggestion par ligne (même produit → casier vide le plus proche dans la même zone
   * → premier casier vide), en tenant compte des lignes précédentes.
   */
  async suggestPutawayForLines(
    tenantId: string,
    warehouseId: string,
    lines: Array<{ variantId: string; qty: number }>,
  ): Promise<Array<PutawayChoice | null>> {
    if (!lines.length) return []
    const locs = await this.prisma.warehouseLocation.findMany({
      where: { tenantId, warehouseId, active: true, isDefault: false, zone: { type: 'STORAGE' } },
      select: {
        id: true,
        code: true,
        capacity: true,
        sortOrder: true,
        slot: { select: { aisle: true, rackNo: true, levelNo: true, binNo: true, areaId: true } },
      },
    })
    const storage = locs.filter((l) => !SYSTEM_LOCATION_CODES.has(l.code))
    if (!storage.length) return lines.map(() => null)
    const ids = storage.map((l) => l.id)
    const variantIds = [...new Set(lines.map((l) => l.variantId))]
    const [totals, perVariant] = await Promise.all([
      this.stockByLocation(ids),
      this.prisma.inventoryLevel.findMany({
        where: { locationId: { in: ids }, variantId: { in: variantIds }, onHand: { gt: 0 } },
        select: { locationId: true, variantId: true, onHand: true },
      }),
    ])
    const onHand = new Map(ids.map((id) => [id, totals.get(id)?.onHand ?? 0]))
    const productQty = new Map<string, number>()
    for (const p of perVariant) {
      if (p.locationId) productQty.set(`${p.locationId}|${p.variantId}`, p.onHand)
    }

    return lines.map((line) => {
      const candidates: PutawayCandidate[] = storage.map((l) => ({
        locationId: l.id,
        code: l.code,
        areaId: l.slot?.areaId ?? null,
        slot: l.slot ? (l.slot as PathSlot) : null,
        sortOrder: l.sortOrder,
        onHand: onHand.get(l.id) ?? 0,
        capacity: l.capacity,
        productQty: productQty.get(`${l.id}|${line.variantId}`) ?? 0,
      }))
      const choice = choosePutawayLocation(candidates, line.qty)
      if (choice) {
        onHand.set(choice.locationId, (onHand.get(choice.locationId) ?? 0) + line.qty)
        const key = `${choice.locationId}|${line.variantId}`
        productQty.set(key, (productQty.get(key) ?? 0) + line.qty)
      }
      return choice
    })
  }

  async suggestPutaway(tenantId: string, warehouseId: string, variantId: string, qty: number) {
    await this.assertWarehouse(tenantId, warehouseId)
    const [choice] = await this.suggestPutawayForLines(tenantId, warehouseId, [
      { variantId, qty: Math.max(1, Math.floor(qty) || 1) },
    ])
    return { suggestion: choice ?? null }
  }

  // ——— Pick path ———

  /** Sorts location ids by the serpentine path (structured bins first). */
  async sortByPickPath(tenantId: string, locationIds: string[]): Promise<string[]> {
    const ids = [...new Set(locationIds)]
    if (ids.length <= 1) return ids
    const locs = await this.prisma.warehouseLocation.findMany({
      where: { tenantId, id: { in: ids } },
      select: {
        id: true,
        code: true,
        sortOrder: true,
        slot: { select: { aisle: true, rackNo: true, levelNo: true, binNo: true } },
      },
    })
    return locs
      .map((l) => ({ id: l.id, code: l.code, sortOrder: l.sortOrder, slot: l.slot }))
      .sort(comparePickPath)
      .map((l) => l.id)
  }

  // ——— Internals ———

  private isSystem(loc: { code: string; isDefault?: boolean }) {
    return Boolean(loc.isDefault) || SYSTEM_LOCATION_CODES.has(loc.code)
  }

  private async planOrganize(tenantId: string, warehouseId: string, input: OrganizeInput) {
    await this.assertWarehouse(tenantId, warehouseId)
    const items = Array.isArray(input.items) ? input.items : []
    if (items.length > STRUCTURE_LIMITS.total) throw new BadRequestException('TOTAL_RANGE')
    let areaName: string | null = null
    if (input.areaId) {
      const area = await this.prisma.warehouseArea.findFirst({
        where: { id: input.areaId, tenantId, warehouseId, active: true },
      })
      if (!area) throw new NotFoundException('ZONE_NOT_FOUND')
      areaName = area.name
    } else if (input.zoneName?.trim()) {
      areaName = this.cleanAreaName(input.zoneName)
    }
    const ids = [...new Set(items.map((i) => String(i.locationId)))]
    const [rule, locs] = await Promise.all([
      this.getNamingRule(tenantId),
      this.prisma.warehouseLocation.findMany({
        where: { tenantId, warehouseId, id: { in: ids } },
        select: { id: true, code: true, isDefault: true, active: true, slot: { select: { locationId: true } } },
      }),
    ])
    const locById = new Map(locs.map((l) => [l.id, l]))

    const rows = items.map((item) => {
      const loc = locById.get(String(item.locationId))
      const slot = {
        aisle: normalizeAisle(String(item.aisle ?? '')),
        rackNo: Number(item.rackNo),
        levelNo: Number(item.levelNo),
        binNo: Number(item.binNo),
      }
      const code = loc?.code ?? String(item.locationId)
      const newCode = input.renameCodes
        ? formatStructureCode(rule, {
            aisle: slot.aisle,
            rack: slot.rackNo,
            level: slot.levelNo,
            bin: slot.binNo,
            zone: areaName,
          })
        : code
      let problem: OrganizeProblem | null = null
      if (!loc || !loc.active) problem = 'NOT_FOUND'
      else if (this.isSystem(loc)) problem = 'SYSTEM'
      else if (loc.slot) problem = 'ALREADY_ORGANIZED'
      else if (!structureSlotInRange(slot)) problem = 'RANGE'
      return { locationId: String(item.locationId), code, newCode, slot, problem: problem as OrganizeProblem | null }
    })

    const aisles = [...new Set(rows.map((r) => r.slot.aisle).filter(Boolean))]
    const taken = aisles.length
      ? await this.prisma.warehouseLocationSlot.findMany({
          where: { warehouseId, aisle: { in: aisles } },
          select: { aisle: true, rackNo: true, levelNo: true, binNo: true },
        })
      : []
    const slotKey = (s: { aisle: string; rackNo: number; levelNo: number; binNo: number }) =>
      `${s.aisle}|${s.rackNo}|${s.levelNo}|${s.binNo}`
    const takenKeys = new Set(taken.map(slotKey))
    const seenSlots = new Map<string, number>()
    const seenCodes = new Map<string, number>()
    for (const r of rows) {
      seenSlots.set(slotKey(r.slot), (seenSlots.get(slotKey(r.slot)) ?? 0) + 1)
      seenCodes.set(r.newCode.toUpperCase(), (seenCodes.get(r.newCode.toUpperCase()) ?? 0) + 1)
    }
    const batchIds = rows.map((r) => r.locationId)
    const codeClash = rows.length
      ? await this.prisma.warehouseLocation.findMany({
          where: {
            warehouseId,
            id: { notIn: batchIds },
            code: { in: [...seenCodes.keys()], mode: 'insensitive' },
          },
          select: { code: true },
        })
      : []
    const clashCodes = new Set(codeClash.map((c) => c.code.toUpperCase()))
    for (const r of rows) {
      if (r.problem) continue
      if (takenKeys.has(slotKey(r.slot))) r.problem = 'SLOT_TAKEN'
      else if ((seenSlots.get(slotKey(r.slot)) ?? 0) > 1) r.problem = 'DUPLICATE'
      else if (clashCodes.has(r.newCode.toUpperCase()) || (seenCodes.get(r.newCode.toUpperCase()) ?? 0) > 1) {
        r.problem = 'CODE_TAKEN'
      }
    }
    return { rows }
  }

  private async resolveAreaId(tenantId: string, warehouseId: string, input: { areaId?: string | null; zoneName?: string | null }) {
    if (input.areaId) return input.areaId
    if (input.zoneName?.trim()) return (await this.createArea(tenantId, warehouseId, input.zoneName)).id
    return null
  }

  private async findAreaByName(warehouseId: string, name: string, excludeId?: string) {
    const key = structureZoneKey(name)
    const areas = await this.prisma.warehouseArea.findMany({
      where: { warehouseId, ...(excludeId ? { id: { not: excludeId } } : {}) },
      orderBy: [{ active: 'desc' }, { sortOrder: 'asc' }],
    })
    return areas.find((a) => structureZoneKey(a.name) === key) ?? null
  }

  private cleanAreaName(raw: string) {
    const name = (raw ?? '').trim().replace(/\s+/g, ' ')
    if (!name || name.length > AREA_NAME_MAX) throw new BadRequestException('ZONE_NAME_INVALID')
    return name
  }

  private assertCapacity(capacity: number | null | undefined) {
    if (capacity == null) return
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > STRUCTURE_LIMITS.capacityMax) {
      throw new BadRequestException('CAPACITY_RANGE')
    }
  }

  private async assertWarehouse(tenantId: string, warehouseId: string) {
    const wh = await this.prisma.warehouse.findFirst({
      where: { id: warehouseId, tenantId, archivedAt: null },
      select: { id: true, name: true, kind: true, stockLocked: true },
    })
    if (!wh) throw new NotFoundException('WAREHOUSE_NOT_FOUND')
    if (wh.kind !== 'INTERNAL' || wh.stockLocked) throw new BadRequestException('WAREHOUSE_NOT_WMS')
    return wh
  }

  private async loadSlots(tenantId: string, warehouseId: string, activeOnly: boolean): Promise<SlotWithLocation[]> {
    return this.prisma.warehouseLocationSlot.findMany({
      where: { tenantId, warehouseId, ...(activeOnly ? { location: { active: true } } : {}) },
      select: {
        locationId: true,
        areaId: true,
        rackType: true,
        aisle: true,
        rackNo: true,
        levelNo: true,
        binNo: true,
        location: { select: { id: true, code: true, capacity: true, active: true } },
      },
    })
  }

  private async stockByLocation(ids: string[]) {
    const map = new Map<string, { onHand: number; reserved: number }>()
    if (!ids.length) return map
    const rows = await this.prisma.inventoryLevel.groupBy({
      by: ['locationId'],
      where: { locationId: { in: ids } },
      _sum: { onHand: true, reserved: true },
    })
    for (const r of rows) {
      if (!r.locationId) continue
      map.set(r.locationId, { onHand: r._sum.onHand ?? 0, reserved: r._sum.reserved ?? 0 })
    }
    return map
  }

  private async planRacks(
    tenantId: string,
    warehouseId: string,
    input: {
      areaId?: string | null
      rackType?: string
      aisle: string
      rackCount: number
      levels: number
      binsPerLevel: number
      capacity?: number | null
    },
  ) {
    await this.assertWarehouse(tenantId, warehouseId)
    const rackCount = Number(input.rackCount)
    const levels = Number(input.levels)
    const binsPerLevel = Number(input.binsPerLevel)
    const capacity = input.capacity == null || (input.capacity as unknown) === '' ? null : Number(input.capacity)
    const err = validateRackPlan({ aisle: input.aisle ?? '', rackCount, levels, binsPerLevel, capacity })
    if (err) throw new BadRequestException(err)
    const rackType = (input.rackType ?? 'SHELVING') as WarehouseRackType
    if (!RACK_TYPES.has(rackType)) throw new BadRequestException('RACK_TYPE_INVALID')
    let areaName: string | null = null
    const areaId = input.areaId || null
    if (areaId) {
      const area = await this.prisma.warehouseArea.findFirst({
        where: { id: areaId, tenantId, warehouseId, active: true },
      })
      if (!area) throw new NotFoundException('ZONE_NOT_FOUND')
      areaName = area.name
    }
    const aisle = normalizeAisle(input.aisle)
    const max = await this.prisma.warehouseLocationSlot.aggregate({
      where: { warehouseId, aisle },
      _max: { rackNo: true },
    })
    const startRack = (max._max.rackNo ?? 0) + 1
    if (startRack + rackCount - 1 > 99) throw new BadRequestException('RACKS_RANGE')
    const rule = await this.getNamingRule(tenantId)
    const slots = planRackSlots({ aisle, rackCount, levels, binsPerLevel, startRack, rule, zone: areaName })
    return { slots, startRack, rule, areaId, rackType }
  }

  private async existingCodes(warehouseId: string, codes: string[]) {
    if (!codes.length) return []
    const rows = await this.prisma.warehouseLocation.findMany({
      where: { warehouseId, code: { in: codes, mode: 'insensitive' } },
      select: { code: true },
      take: 50,
    })
    return rows.map((r) => r.code)
  }

  private async insertSlots(
    tenantId: string,
    warehouseId: string,
    slots: PlannedSlot[],
    opts: { areaId: string | null; rackType: WarehouseRackType; capacity: number | null },
  ) {
    if (!slots.length) return 0
    const dupes = new Set<string>()
    const seen = new Set<string>()
    for (const s of slots) {
      if (seen.has(s.code)) dupes.add(s.code)
      seen.add(s.code)
    }
    if (dupes.size) throw new BadRequestException(`CODE_CONFLICT ${[...dupes].slice(0, 5).join(', ')}`)
    const conflicts = await this.existingCodes(warehouseId, slots.map((s) => s.code))
    if (conflicts.length) {
      throw new BadRequestException(`CODE_CONFLICT ${conflicts.slice(0, 5).join(', ')}`)
    }
    await this.locations.ensureZonesForWarehouse(tenantId, warehouseId)
    const zone = await this.prisma.warehouseZone.findUnique({
      where: { warehouseId_type: { warehouseId, type: 'STORAGE' } },
    })
    if (!zone) throw new BadRequestException('STORAGE_ZONE_MISSING')
    const rows = slots.map((s) => ({ ...s, id: newLocationId() }))
    try {
      await this.prisma.$transaction(
        async (tx) => {
          await tx.warehouseLocation.createMany({
            data: rows.map((r) => ({
              id: r.id,
              tenantId,
              warehouseId,
              zoneId: zone.id,
              code: r.code,
              barcode: structureLocationBarcode(r.code),
              capacity: opts.capacity,
              pickable: true,
              active: true,
              sortOrder: 5000,
              isDefault: false,
            })),
          })
          await tx.warehouseLocationSlot.createMany({
            data: rows.map((r) => ({
              locationId: r.id,
              tenantId,
              warehouseId,
              areaId: opts.areaId,
              rackType: opts.rackType,
              aisle: r.aisle,
              rackNo: r.rackNo,
              levelNo: r.levelNo,
              binNo: r.binNo,
            })),
          })
        },
        { timeout: 60_000 },
      )
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new BadRequestException('CODE_CONFLICT')
      }
      throw e
    }
    this.layout.invalidateOccupancyCache(warehouseId)
    return rows.length
  }

  private async resolveScope(tenantId: string, warehouseId: string, scope: DeactivateScope) {
    await this.assertWarehouse(tenantId, warehouseId)
    if (scope.locationIds?.length) {
      const locs = await this.prisma.warehouseLocation.findMany({
        where: { tenantId, warehouseId, active: true, id: { in: scope.locationIds } },
        select: { id: true, code: true, isDefault: true },
      })
      if (locs.some((l) => this.isSystem(l))) throw new BadRequestException('SYSTEM_LOCATION')
      return locs.map((l) => l.id)
    }
    if (!scope.areaId && !scope.aisle) throw new BadRequestException('SCOPE_REQUIRED')
    const where: Prisma.WarehouseLocationSlotWhereInput = {
      tenantId,
      warehouseId,
      location: { active: true },
    }
    if (scope.areaId) where.areaId = scope.areaId
    if (scope.aisle) where.aisle = normalizeAisle(scope.aisle)
    if (scope.rackNo != null) where.rackNo = Number(scope.rackNo)
    if (scope.levelNo != null) where.levelNo = Number(scope.levelNo)
    const slots = await this.prisma.warehouseLocationSlot.findMany({ where, select: { locationId: true } })
    return slots.map((s) => s.locationId)
  }

  private async removalConflicts(tenantId: string, ids: string[]): Promise<RemovalConflictDto[]> {
    if (!ids.length) return []
    const rows = await this.layout.loadOccupancy(tenantId, ids)
    const conflicts = conflictsForRemoval(rows)
    if (!conflicts.length) return []
    const levels = await this.prisma.inventoryLevel.findMany({
      where: {
        locationId: { in: conflicts.map((c) => c.locationId) },
        OR: [{ onHand: { gt: 0 } }, { reserved: { gt: 0 } }],
      },
      select: {
        locationId: true,
        variantId: true,
        onHand: true,
        variant: { select: { sku: true, title: true, product: { select: { title: true } } } },
      },
    })
    const byLoc = new Map<string, RemovalConflictDto['products']>()
    for (const lv of levels) {
      if (!lv.locationId) continue
      const list = byLoc.get(lv.locationId) ?? []
      list.push({
        variantId: lv.variantId,
        sku: lv.variant.sku,
        title:
          lv.variant.title && lv.variant.title !== 'Default Title'
            ? `${lv.variant.product.title} · ${lv.variant.title}`
            : lv.variant.product.title,
        onHand: lv.onHand,
      })
      byLoc.set(lv.locationId, list)
    }
    return conflicts
      .map((c) => ({
        locationId: c.locationId,
        code: c.code,
        reasons: c.reasons,
        onHand: c.onHand ?? 0,
        reserved: c.reserved ?? 0,
        products: (byLoc.get(c.locationId) ?? []).slice(0, 5),
      }))
      .sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }))
  }

  private async log(
    tenantId: string,
    actorUserId: string | undefined,
    action: string,
    entityId: string,
    description: string,
  ) {
    if (!this.activity) return
    await this.activity.append(this.prisma, {
      tenantId,
      actorUserId,
      action,
      entityType: 'WarehouseStructure',
      entityId,
      description,
      source: AuditSource.WEB,
      metadata: { module: 'wms' },
    })
  }
}
