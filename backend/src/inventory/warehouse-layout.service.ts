import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common'
import { AuditSource, Prisma, type WarehouseZoneType } from '@prisma/client'

import { ActivityLogService } from '../activity/activity-log.service'
import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import { diffLayoutLocations } from './warehouse-layout-diff'
import { generateLocationsFromSnapshot } from './warehouse-layout-generate'
import {
  conflictsForRemoval,
  formatRemovalBlockMessage,
  type LocationOccupancyRow,
} from './warehouse-layout-removal'
import {
  DEFAULT_LAYOUT_NAMING_RULE,
  isLayoutEntranceMarker,
  type LayoutElementDto,
  type LayoutSnapshot,
} from './warehouse-layout.types'
import { validateLayoutSnapshot } from './warehouse-layout-validate'
import { WmsLocationService } from './wms-location.service'

@Injectable()
export class WarehouseLayoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly locations: WmsLocationService,
    @Optional() private readonly activity?: ActivityLogService,
  ) {}

  async ensureLayout(tenantId: string, warehouseId: string, actorUserId?: string) {
    const wh = await this.prisma.warehouse.findFirst({
      where: { id: warehouseId, tenantId, kind: 'INTERNAL', archivedAt: null },
    })
    if (!wh) throw new NotFoundException(apiMessage('inventory.warehouseNotFoundEn'))

    let layout = await this.prisma.warehouseLayout.findUnique({
      where: { warehouseId },
    })
    if (!layout) {
      layout = await this.prisma.$transaction(async (tx) => {
        const created = await tx.warehouseLayout.create({
          data: {
            tenantId,
            warehouseId,
            namingRule: DEFAULT_LAYOUT_NAMING_RULE,
            widthM: 20,
            heightM: 15,
          },
        })
        const empty: LayoutSnapshot = { elements: [], meta: { wizardCompleted: false } }
        const version = await tx.warehouseLayoutVersion.create({
          data: {
            layoutId: created.id,
            version: 1,
            status: 'DRAFT',
            snapshot: empty as unknown as Prisma.InputJsonValue,
            createdByUserId: actorUserId ?? null,
          },
        })
        return tx.warehouseLayout.update({
          where: { id: created.id },
          data: { draftVersionId: version.id },
        })
      })
    }
    return layout
  }

  async getLayoutBundle(tenantId: string, warehouseId: string) {
    const layout = await this.ensureLayout(tenantId, warehouseId)
    const draft = layout.draftVersionId
      ? await this.prisma.warehouseLayoutVersion.findUnique({
          where: { id: layout.draftVersionId },
        })
      : null
    const published = layout.publishedVersionId
      ? await this.prisma.warehouseLayoutVersion.findUnique({
          where: { id: layout.publishedVersionId },
        })
      : null
    const history = await this.prisma.warehouseLayoutVersion.findMany({
      where: { layoutId: layout.id },
      orderBy: { version: 'desc' },
      take: 50,
      select: {
        id: true,
        version: true,
        status: true,
        note: true,
        createdAt: true,
        createdByUserId: true,
        publishedAt: true,
        publishedByUserId: true,
      },
    })
    return { layout, draft, published, history }
  }

  async saveDraft(
    tenantId: string,
    warehouseId: string,
    args: {
      snapshot: LayoutSnapshot
      namingRule?: string
      widthM?: number
      heightM?: number
      actorUserId?: string
      /** ISO WarehouseLayout.updatedAt the client last loaded — mismatch ⇒ concurrent edit. */
      expectedUpdatedAt?: string
    },
  ) {
    const layout = await this.ensureLayout(tenantId, warehouseId, args.actorUserId)
    if (!layout.draftVersionId) {
      throw new BadRequestException(apiMessage('wms.layoutNoDraft'))
    }
    if (args.expectedUpdatedAt) {
      const fresh = await this.prisma.warehouseLayout.findUnique({
        where: { id: layout.id },
        select: { updatedAt: true },
      })
      if (
        fresh &&
        new Date(args.expectedUpdatedAt).getTime() !== fresh.updatedAt.getTime()
      ) {
        throw new BadRequestException({
          message: 'Another session updated this draft',
          code: 'LAYOUT_DRAFT_CONFLICT',
          currentUpdatedAt: fresh.updatedAt.toISOString(),
        })
      }
    }
    const namingRule = (args.namingRule?.trim() || layout.namingRule || DEFAULT_LAYOUT_NAMING_RULE)
    const widthM = args.widthM != null && args.widthM > 1 ? args.widthM : layout.widthM
    const heightM = args.heightM != null && args.heightM > 1 ? args.heightM : layout.heightM
    const snapshot = args.snapshot ?? { elements: [] }

    await this.prisma.$transaction(async (tx) => {
      await tx.warehouseLayout.update({
        where: { id: layout.id },
        data: { namingRule, widthM, heightM },
      })
      await tx.warehouseLayoutVersion.update({
        where: { id: layout.draftVersionId! },
        data: {
          snapshot: snapshot as unknown as Prisma.InputJsonValue,
          status: 'DRAFT',
        },
      })
      // Replace denormalized elements for the draft version
      await tx.warehouseLayoutElement.deleteMany({ where: { versionId: layout.draftVersionId! } })
      const rows = (snapshot.elements ?? []).map((el, idx) => ({
        versionId: layout.draftVersionId!,
        clientKey: el.clientKey || `el-${idx}`,
        kind: el.kind,
        zoneType: el.zoneType ?? null,
        name: el.name ?? null,
        x: el.x,
        y: el.y,
        width: el.width,
        height: el.height,
        rotationDeg: el.rotationDeg ?? 0,
        zIndex: el.zIndex ?? 0,
        config: (el.config ?? {}) as Prisma.InputJsonValue,
        locationMap: (el.locationMap ?? undefined) as Prisma.InputJsonValue | undefined,
      }))
      if (rows.length) {
        await tx.warehouseLayoutElement.createMany({ data: rows })
      }
    })

    return this.getLayoutBundle(tenantId, warehouseId)
  }

  /** Preview codes that would be created/updated from a snapshot (no write). */
  previewGeneration(
    snapshot: LayoutSnapshot,
    namingRule: string = DEFAULT_LAYOUT_NAMING_RULE,
  ) {
    const validation = validateLayoutSnapshot(snapshot, namingRule, {
      requireEntrance: false,
      requireOperationalZones: false,
    })
    const { generated, errors } = generateLocationsFromSnapshot(snapshot, namingRule)
    return {
      namingRule,
      count: generated.length,
      codes: generated.map((g) => ({
        code: g.code,
        barcode: g.barcode,
        cellKey: g.cellKey,
        elementClientKey: g.elementClientKey,
        zoneType: g.zoneType,
        existingLocationId: g.existingLocationId ?? null,
      })),
      configErrors: errors,
      validationIssues: validation.issues.filter(
        (i) => i.code !== 'MISSING_ZONE' && i.code !== 'MISSING_ENTRANCE',
      ),
    }
  }

  validateDraft(
    snapshot: LayoutSnapshot,
    namingRule: string = DEFAULT_LAYOUT_NAMING_RULE,
  ) {
    return validateLayoutSnapshot(snapshot, namingRule, {
      requireEntrance: true,
      requireOperationalZones: false,
    })
  }

  /**
   * Check whether dropping these location ids is safe (stock / tasks / reserved).
   */
  async assertLocationsRemovable(tenantId: string, locationIds: string[]) {
    if (!locationIds.length) return { ok: true as const, conflicts: [] }
    const rows = await this.loadOccupancy(tenantId, locationIds)
    const conflicts = conflictsForRemoval(rows)
    if (conflicts.length) {
      throw new BadRequestException({
        message: formatRemovalBlockMessage(conflicts),
        code: 'LAYOUT_REMOVAL_BLOCKED',
        conflicts,
      })
    }
    return { ok: true as const, conflicts: [] }
  }

  async loadOccupancy(
    tenantId: string,
    locationIds: string[],
  ): Promise<LocationOccupancyRow[]> {
    if (!locationIds.length) return []
    const locs = await this.prisma.warehouseLocation.findMany({
      where: { tenantId, id: { in: locationIds } },
      select: { id: true, code: true },
    })
    const byId = new Map(locs.map((l) => [l.id, l.code]))

    const levels = await this.prisma.inventoryLevel.groupBy({
      by: ['locationId'],
      where: { locationId: { in: locationIds } },
      _sum: { onHand: true, reserved: true },
    })
    const levelMap = new Map(
      levels.map((l) => [
        l.locationId,
        { onHand: l._sum.onHand ?? 0, reserved: l._sum.reserved ?? 0 },
      ]),
    )

    const idSet = new Set(locationIds)
    const [putawayLines, pick, counts] = await Promise.all([
      this.prisma.putawayTaskLine.findMany({
        where: {
          task: { tenantId, status: { in: ['OPEN', 'IN_PROGRESS'] } },
          OR: [
            { fromLocationId: { in: locationIds } },
            { suggestedLocationId: { in: locationIds } },
            { toLocationId: { in: locationIds } },
          ],
        },
        select: {
          fromLocationId: true,
          suggestedLocationId: true,
          toLocationId: true,
        },
      }),
      this.prisma.pickTaskLine.groupBy({
        by: ['locationId'],
        where: {
          locationId: { in: locationIds },
          task: { tenantId, status: { in: ['OPEN', 'IN_PROGRESS', 'SHORT'] } },
        },
        _count: { _all: true },
      }),
      this.prisma.cycleCountLine.groupBy({
        by: ['locationId'],
        where: {
          locationId: { in: locationIds },
          count: {
            tenantId,
            status: { in: ['DRAFT', 'IN_PROGRESS', 'PENDING_APPROVAL'] },
          },
        },
        _count: { _all: true },
      }),
    ])

    const putMap = new Map<string, number>()
    for (const line of putawayLines) {
      for (const id of [line.fromLocationId, line.suggestedLocationId, line.toLocationId]) {
        if (id && idSet.has(id)) putMap.set(id, (putMap.get(id) ?? 0) + 1)
      }
    }
    const pickMap = new Map(pick.map((r) => [r.locationId, r._count._all]))
    const countMap = new Map(counts.map((r) => [r.locationId, r._count._all]))

    return locationIds
      .filter((id) => byId.has(id))
      .map((locationId) => {
        const stock = levelMap.get(locationId) ?? { onHand: 0, reserved: 0 }
        return {
          locationId,
          code: byId.get(locationId)!,
          onHand: stock.onHand,
          reserved: stock.reserved,
          openPutawayLines: putMap.get(locationId) ?? 0,
          openPickLines: pickMap.get(locationId) ?? 0,
          openCycleCountLines: countMap.get(locationId) ?? 0,
        }
      })
  }

  /** Ensure new zone types exist when layouts use them. */
  async ensureExtendedZones(tenantId: string, warehouseId: string) {
    await this.locations.ensureZonesForWarehouse(tenantId, warehouseId)
  }

  async previewPublishDiff(tenantId: string, warehouseId: string) {
    const bundle = await this.getLayoutBundle(tenantId, warehouseId)
    const snapshot = (bundle.draft?.snapshot ?? { elements: [] }) as LayoutSnapshot
    const validation = validateLayoutSnapshot(snapshot, bundle.layout.namingRule)
    if (!validation.ok) {
      return { ok: false as const, validation, diff: null }
    }
    const previousById = await this.previousLocationCodeMap(tenantId, warehouseId, bundle)
    const diff = diffLayoutLocations(validation.generated, previousById)
    return { ok: true as const, validation, diff }
  }

  async publish(
    tenantId: string,
    warehouseId: string,
    args: { actorUserId?: string; note?: string; dryRun?: boolean } = {},
  ) {
    const bundle = await this.getLayoutBundle(tenantId, warehouseId)
    if (!bundle.draft) throw new BadRequestException(apiMessage('wms.layoutNoDraftToPublish'))
    const snapshot = bundle.draft.snapshot as LayoutSnapshot
    const namingRule = bundle.layout.namingRule
    const validation = validateLayoutSnapshot(snapshot, namingRule)
    if (!validation.ok) {
      throw new BadRequestException({
        message: 'Layout validation failed',
        code: 'LAYOUT_INVALID',
        issues: validation.issues,
      })
    }

    const previousById = await this.previousLocationCodeMap(tenantId, warehouseId, bundle)
    const diff = diffLayoutLocations(validation.generated, previousById)
    if (diff.removed.length) {
      await this.assertLocationsRemovable(
        tenantId,
        diff.removed.map((r) => r.locationId),
      )
    }
    if (args.dryRun) {
      return { ok: true as const, dryRun: true as const, diff, validation }
    }

    await this.ensureExtendedZones(tenantId, warehouseId)

    // Interactive tx — must use session/direct URL under PgBouncer transaction pooler.
    const result = await this.prisma.$interactiveTransaction(async (tx) => {
      const zoneCache = new Map<WarehouseZoneType, string>()
      const ensureZone = async (type: WarehouseZoneType) => {
        const hit = zoneCache.get(type)
        if (hit) return hit
        const z = await tx.warehouseZone.findUnique({
          where: { warehouseId_type: { warehouseId, type } },
        })
        if (!z) throw new BadRequestException(apiMessage('wms.layoutZoneMissing', { type }))
        zoneCache.set(type, z.id)
        return z.id
      }

      // Apply removals (deactivate layout-owned bins — keep system STOCK-GENERAL / RECV-IN)
      for (const rem of diff.removed) {
        const loc = await tx.warehouseLocation.findFirst({
          where: { id: rem.locationId, tenantId, warehouseId },
        })
        if (!loc || loc.isDefault || loc.code === 'STOCK-GENERAL' || loc.code === 'RECV-IN') continue
        await tx.warehouseLocation.update({
          where: { id: loc.id },
          data: { active: false },
        })
      }

      const locationMapsByElement = new Map<string, Record<string, string>>()

      let sortOrder = 2000
      for (const g of validation.generated) {
        const zoneId = await ensureZone(g.zoneType)
        let locationId = g.existingLocationId
        if (locationId && previousById.has(locationId)) {
          await tx.warehouseLocation.update({
            where: { id: locationId },
            data: {
              code: g.code,
              barcode: g.barcode,
              zoneId,
              pickable: g.pickable,
              active: true,
              capacity: g.maxVolumeL != null ? Math.round(g.maxVolumeL) : undefined,
            },
          })
        } else {
          const created = await tx.warehouseLocation.upsert({
            where: { warehouseId_code: { warehouseId, code: g.code } },
            create: {
              tenantId,
              warehouseId,
              zoneId,
              code: g.code,
              barcode: g.barcode,
              pickable: g.pickable,
              active: true,
              sortOrder: sortOrder++,
              isDefault: false,
              capacity: g.maxVolumeL != null ? Math.round(g.maxVolumeL) : null,
            },
            update: {
              zoneId,
              barcode: g.barcode,
              pickable: g.pickable,
              active: true,
              capacity: g.maxVolumeL != null ? Math.round(g.maxVolumeL) : undefined,
            },
          })
          locationId = created.id
        }
        const map = locationMapsByElement.get(g.elementClientKey) ?? {}
        map[g.cellKey] = locationId!
        locationMapsByElement.set(g.elementClientKey, map)
      }

      const publishedElements: LayoutElementDto[] = (snapshot.elements ?? []).map((el) => ({
        ...el,
        locationMap: locationMapsByElement.get(el.clientKey) ?? el.locationMap ?? null,
      }))
      const publishedSnapshot: LayoutSnapshot = {
        ...snapshot,
        elements: publishedElements,
        meta: { ...(snapshot.meta ?? {}), publishedAt: new Date().toISOString() },
      }

      if (bundle.layout.publishedVersionId) {
        await tx.warehouseLayoutVersion.update({
          where: { id: bundle.layout.publishedVersionId },
          data: { status: 'ARCHIVED' },
        })
      }

      await tx.warehouseLayoutVersion.update({
        where: { id: bundle.draft!.id },
        data: {
          status: 'PUBLISHED',
          snapshot: publishedSnapshot as unknown as Prisma.InputJsonValue,
          publishedAt: new Date(),
          publishedByUserId: args.actorUserId ?? null,
          note: args.note ?? null,
        },
      })

      await tx.warehouseLayoutElement.deleteMany({ where: { versionId: bundle.draft!.id } })
      if (publishedElements.length) {
        await tx.warehouseLayoutElement.createMany({
          data: publishedElements.map((el, idx) => ({
            versionId: bundle.draft!.id,
            clientKey: el.clientKey || `el-${idx}`,
            kind: el.kind,
            zoneType: el.zoneType ?? null,
            name: el.name ?? null,
            x: el.x,
            y: el.y,
            width: el.width,
            height: el.height,
            rotationDeg: el.rotationDeg ?? 0,
            zIndex: el.zIndex ?? 0,
            config: (el.config ?? {}) as Prisma.InputJsonValue,
            locationMap: (el.locationMap ?? undefined) as Prisma.InputJsonValue | undefined,
          })),
        })
      }

      const nextVersionNum = bundle.draft!.version + 1
      const newDraft = await tx.warehouseLayoutVersion.create({
        data: {
          layoutId: bundle.layout.id,
          version: nextVersionNum,
          status: 'DRAFT',
          snapshot: publishedSnapshot as unknown as Prisma.InputJsonValue,
          createdByUserId: args.actorUserId ?? null,
        },
      })
      if (publishedElements.length) {
        await tx.warehouseLayoutElement.createMany({
          data: publishedElements.map((el, idx) => ({
            versionId: newDraft.id,
            clientKey: el.clientKey || `el-${idx}`,
            kind: el.kind,
            zoneType: el.zoneType ?? null,
            name: el.name ?? null,
            x: el.x,
            y: el.y,
            width: el.width,
            height: el.height,
            rotationDeg: el.rotationDeg ?? 0,
            zIndex: el.zIndex ?? 0,
            config: (el.config ?? {}) as Prisma.InputJsonValue,
            locationMap: (el.locationMap ?? undefined) as Prisma.InputJsonValue | undefined,
          })),
        })
      }

      await tx.warehouseLayout.update({
        where: { id: bundle.layout.id },
        data: {
          publishedVersionId: bundle.draft!.id,
          draftVersionId: newDraft.id,
        },
      })

      if (this.activity) {
        await this.activity.append(tx, {
          tenantId,
          actorUserId: args.actorUserId ?? null,
          action: 'wms.layout.published',
          entityType: 'Warehouse',
          entityId: warehouseId,
          description: `Published warehouse layout v${bundle.draft!.version} (+${diff.added.length} −${diff.removed.length} ~${diff.renamed.length})`,
          source: AuditSource.WEB,
          metadata: {
            module: 'wms',
            version: bundle.draft!.version,
            diff,
          },
        })
      }

      return { diff, version: bundle.draft!.version }
    })

    const next = await this.getLayoutBundle(tenantId, warehouseId)
    return { ok: true as const, ...result, bundle: next }
  }

  async rollback(
    tenantId: string,
    warehouseId: string,
    versionId: string,
    actorUserId?: string,
  ) {
    const layout = await this.ensureLayout(tenantId, warehouseId, actorUserId)
    const target = await this.prisma.warehouseLayoutVersion.findFirst({
      where: { id: versionId, layoutId: layout.id, status: { in: ['PUBLISHED', 'ARCHIVED'] } },
    })
    if (!target) throw new NotFoundException(apiMessage('wms.layoutVersionNotFound'))
    const snapshot = target.snapshot as LayoutSnapshot
    // Load as draft then publish path via saveDraft + publish would double-bump;
    // instead replace current draft snapshot and require explicit publish.
    await this.saveDraft(tenantId, warehouseId, {
      snapshot,
      actorUserId,
    })
    if (this.activity) {
      await this.activity.append(this.prisma, {
        tenantId,
        actorUserId: actorUserId ?? null,
        action: 'wms.layout.rollback_loaded',
        entityType: 'Warehouse',
        entityId: warehouseId,
        description: `Loaded layout version ${target.version} into draft (publish to apply)`,
        source: AuditSource.WEB,
        metadata: { module: 'wms', versionId, version: target.version },
      })
    }
    return this.getLayoutBundle(tenantId, warehouseId)
  }

  private async previousLocationCodeMap(
    tenantId: string,
    warehouseId: string,
    bundle: Awaited<ReturnType<WarehouseLayoutService['getLayoutBundle']>>,
  ) {
    const elements =
      ((bundle.published?.snapshot as LayoutSnapshot | undefined)?.elements ??
        []) as LayoutElementDto[]
    const ids = new Set<string>()
    for (const el of elements) {
      const map = el.locationMap
      if (!map) continue
      for (const id of Object.values(map)) {
        if (typeof id === 'string' && id) ids.add(id)
      }
    }
    if (!ids.size) return new Map<string, string>()
    const rows = await this.prisma.warehouseLocation.findMany({
      where: { tenantId, warehouseId, id: { in: [...ids] } },
      select: { id: true, code: true },
    })
    return new Map(rows.map((r) => [r.id, r.code]))
  }

  // ——— Live map (Phase 4) ———

  private readonly occupancyCache = new Map<
    string,
    { at: number; payload: WarehouseOccupancyPayload }
  >()

  invalidateOccupancyCache(warehouseId: string) {
    for (const key of this.occupancyCache.keys()) {
      if (key.endsWith(`:${warehouseId}`)) this.occupancyCache.delete(key)
    }
  }

  /**
   * One aggregate occupancy snapshot per warehouse (cached 30s).
   * Fill bands: empty | partial | full | over.
   */
  async getOccupancyMap(tenantId: string, warehouseId: string): Promise<WarehouseOccupancyPayload> {
    const cacheKey = `${tenantId}:${warehouseId}`
    const hit = this.occupancyCache.get(cacheKey)
    if (hit && Date.now() - hit.at < 30_000) return hit.payload

    const locs = await this.prisma.warehouseLocation.findMany({
      where: { tenantId, warehouseId, active: true },
      select: {
        id: true,
        code: true,
        barcode: true,
        capacity: true,
        zoneId: true,
        zone: { select: { type: true, name: true } },
      },
    })
    const locationIds = locs.map((l) => l.id)
    const levels =
      locationIds.length === 0
        ? []
        : await this.prisma.inventoryLevel.groupBy({
            by: ['locationId'],
            where: { locationId: { in: locationIds } },
            _sum: { onHand: true, reserved: true },
          })
    const levelMap = new Map(
      levels.map((l) => [
        l.locationId,
        { onHand: l._sum.onHand ?? 0, reserved: l._sum.reserved ?? 0 },
      ]),
    )

    const bins: OccupancyBinDto[] = locs.map((loc) => {
      const stock = levelMap.get(loc.id) ?? { onHand: 0, reserved: 0 }
      const capacity = loc.capacity
      const fill = occupancyFill(stock.onHand, capacity)
      return {
        locationId: loc.id,
        code: loc.code,
        barcode: loc.barcode,
        zoneType: loc.zone.type,
        zoneName: loc.zone.name,
        onHand: stock.onHand,
        reserved: stock.reserved,
        capacity,
        fill,
      }
    })

    const payload: WarehouseOccupancyPayload = {
      warehouseId,
      cachedAt: new Date().toISOString(),
      ttlSeconds: 30,
      bins,
      summary: {
        empty: bins.filter((b) => b.fill === 'empty').length,
        partial: bins.filter((b) => b.fill === 'partial').length,
        full: bins.filter((b) => b.fill === 'full').length,
        over: bins.filter((b) => b.fill === 'over').length,
      },
    }
    this.occupancyCache.set(cacheKey, { at: Date.now(), payload })
    return payload
  }

  async getLiveMap(tenantId: string, warehouseId: string) {
    const bundle = await this.getLayoutBundle(tenantId, warehouseId)
    const occupancy = await this.getOccupancyMap(tenantId, warehouseId)
    return {
      layout: bundle.layout,
      published: bundle.published,
      occupancy,
    }
  }

  async searchOccupancy(
    tenantId: string,
    warehouseId: string,
    q: string,
  ): Promise<{ locationIds: string[]; matches: Array<{ locationId: string; code: string; qty: number; sku?: string; title?: string }> }> {
    const query = q.trim()
    if (!query) return { locationIds: [], matches: [] }
    const occupancy = await this.getOccupancyMap(tenantId, warehouseId)
    const byCode = occupancy.bins.filter(
      (b) =>
        b.code.toLowerCase().includes(query.toLowerCase()) ||
        (b.barcode && b.barcode.toLowerCase().includes(query.toLowerCase())),
    )
    const variants = await this.prisma.variant.findMany({
      where: {
        tenantId,
        OR: [
          { sku: { contains: query, mode: 'insensitive' } },
          { barcode: { contains: query, mode: 'insensitive' } },
          { title: { contains: query, mode: 'insensitive' } },
          { product: { title: { contains: query, mode: 'insensitive' } } },
        ],
      },
      take: 40,
      select: {
        id: true,
        sku: true,
        title: true,
        barcode: true,
        product: { select: { title: true } },
        levels: {
          where: { warehouseId, onHand: { gt: 0 } },
          select: { locationId: true, onHand: true },
        },
      },
    })
    const matches: Array<{ locationId: string; code: string; qty: number; sku?: string; title?: string }> = []
    const codeById = new Map(occupancy.bins.map((b) => [b.locationId, b.code]))
    for (const b of byCode) {
      matches.push({ locationId: b.locationId, code: b.code, qty: b.onHand })
    }
    for (const v of variants) {
      for (const lvl of v.levels) {
        matches.push({
          locationId: lvl.locationId,
          code: codeById.get(lvl.locationId) ?? lvl.locationId,
          qty: lvl.onHand,
          sku: v.sku ?? undefined,
          title: v.title || v.product.title,
        })
      }
    }
    const locationIds = [...new Set(matches.map((m) => m.locationId))]
    return { locationIds, matches: matches.slice(0, 100) }
  }

  async getBinDetail(tenantId: string, warehouseId: string, locationId: string) {
    const loc = await this.prisma.warehouseLocation.findFirst({
      where: { id: locationId, tenantId, warehouseId },
      include: { zone: { select: { type: true, name: true } } },
    })
    if (!loc) throw new NotFoundException(apiMessage('wms.locationNotFoundEn'))
    const [levels, layers, movements] = await Promise.all([
      this.prisma.inventoryLevel.findMany({
        where: { locationId, onHand: { gt: 0 } },
        include: {
          variant: {
            select: {
              id: true,
              sku: true,
              title: true,
              barcode: true,
              product: { select: { title: true } },
            },
          },
        },
        take: 100,
      }),
      this.prisma.stockLayer.findMany({
        where: { locationId, qtyRemaining: { gt: 0 } },
        orderBy: [{ receivedAt: 'asc' }, { createdAt: 'asc' }],
        take: 50,
        select: {
          id: true,
          variantId: true,
          qtyRemaining: true,
          receivedAt: true,
          expiryDate: true,
          sourceType: true,
        },
      }),
      this.prisma.inventoryMovement.findMany({
        where: {
          OR: [{ locationFromId: locationId }, { locationToId: locationId }],
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          type: true,
          qty: true,
          createdAt: true,
          variantId: true,
          locationFromId: true,
          locationToId: true,
          reason: true,
          reasonCode: true,
          reasonParams: true,
        },
      }),
    ])
    const capacity = loc.capacity
    const onHand = levels.reduce((s, l) => s + l.onHand, 0)
    return {
      location: {
        id: loc.id,
        code: loc.code,
        barcode: loc.barcode,
        capacity,
        pickable: loc.pickable,
        zoneType: loc.zone.type,
        zoneName: loc.zone.name,
      },
      fill: occupancyFill(onHand, capacity),
      onHand,
      contents: levels.map((l) => ({
        variantId: l.variantId,
        sku: l.variant.sku,
        title: l.variant.title || l.variant.product.title,
        barcode: l.variant.barcode,
        onHand: l.onHand,
        reserved: l.reserved,
      })),
      fifoLayers: layers,
      recentMovements: movements,
    }
  }

  async getOpenPickOverlay(tenantId: string, warehouseId: string) {
    const tasks = await this.prisma.pickTask.findMany({
      where: {
        tenantId,
        warehouseId,
        status: { in: ['OPEN', 'IN_PROGRESS', 'SHORT'] },
      },
      take: 40,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        status: true,
        waveId: true,
        orderId: true,
        lines: {
          select: {
            locationId: true,
            qtyExpected: true,
            qtyPicked: true,
            variantId: true,
          },
        },
      },
    })
    const normalized = tasks.map((t) => ({
      ...t,
      lines: t.lines.filter((l) => l.qtyPicked < l.qtyExpected),
    }))
    const locationIds = [
      ...new Set(normalized.flatMap((t) => t.lines.map((l) => l.locationId).filter(Boolean))),
    ] as string[]
    return { tasks: normalized, locationIds }
  }

  async getPutawaySuggestions(tenantId: string, warehouseId: string) {
    const occupancy = await this.getOccupancyMap(tenantId, warehouseId)
    const open = await this.prisma.putawayTask.findMany({
      where: { tenantId, warehouseId, status: { in: ['OPEN', 'IN_PROGRESS'] } },
      take: 20,
      include: {
        lines: {
          select: {
            id: true,
            variantId: true,
            qtyExpected: true,
            qtyPutaway: true,
            suggestedLocationId: true,
            fromLocationId: true,
          },
        },
      },
    })
    const openTasks = open.map((t) => ({
      ...t,
      lines: t.lines.filter((l) => l.qtyPutaway < l.qtyExpected),
    }))
    const bundle = await this.getLayoutBundle(tenantId, warehouseId)
    const elements =
      ((bundle.published?.snapshot as LayoutSnapshot | undefined)?.elements ??
        []) as LayoutElementDto[]
    const entrance = elements.find((el) => isLayoutEntranceMarker(el))
    const origin = entrance
      ? { x: entrance.x + entrance.width / 2, y: entrance.y + entrance.height / 2 }
      : { x: 0, y: 0 }
    const locPoint = new Map<string, { x: number; y: number }>()
    for (const el of elements) {
      if (!el.locationMap) continue
      const keys = Object.keys(el.locationMap)
      const n = Math.max(1, keys.length)
      let i = 0
      for (const locId of Object.values(el.locationMap)) {
        const t = (i + 0.5) / n
        locPoint.set(locId, {
          x: el.x + el.width * t,
          y: el.y + el.height / 2,
        })
        i++
      }
    }
    const preferred = occupancy.bins
      .filter((b) => b.fill === 'empty' || b.fill === 'partial')
      .filter((b) => b.zoneType === 'STORAGE')
      .map((b) => {
        const pt = locPoint.get(b.locationId) ?? origin
        const dist = Math.hypot(pt.x - origin.x, pt.y - origin.y)
        return { bin: b, dist }
      })
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 30)
      .map((r) => r.bin)
    return {
      openTasks,
      suggestedEmptyBins: preferred,
      origin,
    }
  }

  /** Suggested pick path: aisle/bay sort of open lines for a wave. */
  async getWavePickPath(tenantId: string, warehouseId: string, waveId: string) {
    const wave = await this.prisma.pickWave.findFirst({
      where: { id: waveId, tenantId, warehouseId },
      select: { id: true, status: true },
    })
    if (!wave) throw new NotFoundException(apiMessage('wms.waveNotFoundEn'))
    const lines = await this.prisma.pickTaskLine.findMany({
      where: {
        task: { tenantId, warehouseId, waveId, status: { in: ['OPEN', 'IN_PROGRESS', 'SHORT'] } },
      },
      select: {
        locationId: true,
        qtyExpected: true,
        qtyPicked: true,
      },
    })
    const remaining = lines.filter((l) => l.qtyPicked < l.qtyExpected)
    const locIds = [...new Set(remaining.map((l) => l.locationId))]
    const locRows = locIds.length
      ? await this.prisma.warehouseLocation.findMany({
          where: { id: { in: locIds }, tenantId, warehouseId },
          select: { id: true, code: true },
        })
      : []
    const codeById = new Map(locRows.map((l) => [l.id, l.code]))
    const bundle = await this.getLayoutBundle(tenantId, warehouseId)
    const elements =
      ((bundle.published?.snapshot as LayoutSnapshot | undefined)?.elements ??
        []) as LayoutElementDto[]
    const entrance = elements.find((el) => isLayoutEntranceMarker(el))
    const origin = entrance
      ? { x: entrance.x + entrance.width / 2, y: entrance.y + entrance.height / 2 }
      : { x: 0, y: 0 }
    const locPoint = new Map<string, { x: number; y: number }>()
    for (const el of elements) {
      if (!el.locationMap) continue
      const keys = Object.keys(el.locationMap)
      const n = Math.max(1, keys.length)
      let i = 0
      for (const locId of Object.values(el.locationMap)) {
        const t = (i + 0.5) / n
        locPoint.set(locId, {
          x: el.x + el.width * t,
          y: el.y + el.height / 2,
        })
        i++
      }
    }
    const stops = remaining
      .map((l) => {
        const pt = locPoint.get(l.locationId)
        return {
          locationId: l.locationId,
          code: codeById.get(l.locationId) ?? l.locationId,
          qty: l.qtyExpected - l.qtyPicked,
          x: pt?.x ?? 0,
          y: pt?.y ?? 0,
        }
      })
      .sort((a, b) => {
        const da = Math.hypot(a.x - origin.x, a.y - origin.y)
        const db = Math.hypot(b.x - origin.x, b.y - origin.y)
        return da - db || a.code.localeCompare(b.code)
      })
    return { waveId, origin, stops }
  }
}

export type OccupancyFill = 'empty' | 'partial' | 'full' | 'over'

export type OccupancyBinDto = {
  locationId: string
  code: string
  barcode: string | null
  zoneType: string
  zoneName: string
  onHand: number
  reserved: number
  capacity: number | null
  fill: OccupancyFill
}

export type WarehouseOccupancyPayload = {
  warehouseId: string
  cachedAt: string
  ttlSeconds: number
  bins: OccupancyBinDto[]
  summary: Record<OccupancyFill, number>
}

export function occupancyFill(onHand: number, capacity: number | null | undefined): OccupancyFill {
  if (onHand <= 0) return 'empty'
  if (capacity == null || capacity <= 0) return 'partial'
  if (onHand > capacity) return 'over'
  if (onHand >= capacity) return 'full'
  return 'partial'
}
