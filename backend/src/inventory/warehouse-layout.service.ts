import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import { generateLocationsFromSnapshot } from './warehouse-layout-generate'
import {
  conflictsForRemoval,
  formatRemovalBlockMessage,
  type LocationOccupancyRow,
} from './warehouse-layout-removal'
import {
  DEFAULT_LAYOUT_NAMING_RULE,
  type LayoutSnapshot,
} from './warehouse-layout.types'
import { validateLayoutSnapshot } from './warehouse-layout-validate'
import { WmsLocationService } from './wms-location.service'

@Injectable()
export class WarehouseLayoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly locations: WmsLocationService,
  ) {}

  async ensureLayout(tenantId: string, warehouseId: string, actorUserId?: string) {
    const wh = await this.prisma.warehouse.findFirst({
      where: { id: warehouseId, tenantId, kind: 'INTERNAL', archivedAt: null },
    })
    if (!wh) throw new NotFoundException('Warehouse not found')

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
    },
  ) {
    const layout = await this.ensureLayout(tenantId, warehouseId, args.actorUserId)
    if (!layout.draftVersionId) {
      throw new BadRequestException('No draft version')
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
      validationIssues: validation.issues.filter((i) => i.code !== 'MISSING_ZONE'),
    }
  }

  validateDraft(
    snapshot: LayoutSnapshot,
    namingRule: string = DEFAULT_LAYOUT_NAMING_RULE,
  ) {
    return validateLayoutSnapshot(snapshot, namingRule, {
      requireOperationalZones: true,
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
}
