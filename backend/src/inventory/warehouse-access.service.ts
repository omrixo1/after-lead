import { ForbiddenException, Injectable, Logger } from '@nestjs/common'
import { MembershipRole, WarehouseKind } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import { sanitizePermissionKeys } from '../team/permissions'

/** Team permission that lifts warehouse scoping (warehouse managers). */
export const ALL_WAREHOUSES_PERMISSION = 'wms.all_warehouses'

/** `all` = no restriction; otherwise only these warehouses. */
export type WarehouseScope =
  | { all: true; reason: 'admin' | 'manager' | 'unassigned' }
  | { all: false; warehouseIds: string[] }

export const WAREHOUSE_FORBIDDEN_MESSAGE =
  'Cette tâche appartient à un entrepôt qui ne vous est pas assigné.'

const UNASSIGNED_WARN_EVERY_MS = 60 * 60_000

/**
 * Warehouse scoping for WMS task access (putaway, pick, pack, move, counts, scan, /v1).
 * OWNER / TENANT_ADMIN and members holding `wms.all_warehouses` see every warehouse.
 * Other members are limited to their WarehouseStaff rows; with no row they keep
 * tenant-wide access (legacy behaviour) and a warning is logged.
 */
@Injectable()
export class WarehouseAccessService {
  private readonly logger = new Logger(WarehouseAccessService.name)
  private readonly warnedAt = new Map<string, number>()

  constructor(private readonly prisma: PrismaService) {}

  async scopeFor(args: { tenantId: string; userId: string; role?: MembershipRole | null }): Promise<WarehouseScope> {
    const role =
      args.role ??
      (
        await this.prisma.membership.findFirst({
          where: { tenantId: args.tenantId, userId: args.userId, disabledAt: null },
          select: { role: true },
        })
      )?.role ??
      null
    if (role === MembershipRole.OWNER || role === MembershipRole.TENANT_ADMIN) {
      return { all: true, reason: 'admin' }
    }

    const [assigned, teams] = await Promise.all([
      this.prisma.warehouseStaff.findMany({
        where: { tenantId: args.tenantId, userId: args.userId, warehouse: { archivedAt: null } },
        select: { warehouseId: true },
      }),
      this.prisma.workTeamMember.findMany({
        where: { userId: args.userId, team: { tenantId: args.tenantId } },
        select: { team: { select: { permissions: true } } },
      }),
    ])
    if (teams.some((row) => sanitizePermissionKeys(row.team.permissions).includes(ALL_WAREHOUSES_PERMISSION))) {
      return { all: true, reason: 'manager' }
    }
    if (!assigned.length) {
      this.warnUnassigned(args.tenantId, args.userId)
      return { all: true, reason: 'unassigned' }
    }
    return { all: false, warehouseIds: assigned.map((row) => row.warehouseId) }
  }

  /** OWNER / TENANT_ADMIN, or a team of the member grants `key`. */
  async hasPermission(args: { tenantId: string; userId: string; role?: MembershipRole | null }, key: string) {
    if (args.role === MembershipRole.OWNER || args.role === MembershipRole.TENANT_ADMIN) return true
    const teams = await this.prisma.workTeamMember.findMany({
      where: { userId: args.userId, team: { tenantId: args.tenantId } },
      select: { team: { select: { permissions: true } } },
    })
    return teams.some((row) => sanitizePermissionKeys(row.team.permissions).includes(key))
  }

  allows(scope: WarehouseScope, warehouseId: string | null | undefined): boolean {
    if (scope.all || !warehouseId) return true
    return scope.warehouseIds.includes(warehouseId)
  }

  assert(scope: WarehouseScope, warehouseId: string | null | undefined): void {
    if (!this.allows(scope, warehouseId)) throw new ForbiddenException(WAREHOUSE_FORBIDDEN_MESSAGE)
  }

  /**
   * Prisma `warehouseId` filter for list endpoints: the requested warehouse (403 if outside
   * the scope), else every allowed warehouse, else no filter.
   */
  listFilter(scope: WarehouseScope, requested?: string | null): string | { in: string[] } | undefined {
    if (requested) {
      this.assert(scope, requested)
      return requested
    }
    return scope.all ? undefined : { in: scope.warehouseIds }
  }

  /** Scope + 403 in one call, for endpoints acting on a single warehouse. */
  async assertFor(
    args: { tenantId: string; userId: string; role?: MembershipRole | null },
    warehouseId: string | null | undefined,
  ): Promise<void> {
    if (!warehouseId) return
    this.assert(await this.scopeFor(args), warehouseId)
  }

  async putawayTaskWarehouse(tenantId: string, taskId: string) {
    return (await this.prisma.putawayTask.findFirst({ where: { id: taskId, tenantId }, select: { warehouseId: true } }))
      ?.warehouseId
  }

  async pickTaskWarehouse(tenantId: string, taskId: string) {
    return (await this.prisma.pickTask.findFirst({ where: { id: taskId, tenantId }, select: { warehouseId: true } }))
      ?.warehouseId
  }

  async waveWarehouse(tenantId: string, waveId: string) {
    return (await this.prisma.pickWave.findFirst({ where: { id: waveId, tenantId }, select: { warehouseId: true } }))
      ?.warehouseId
  }

  async locationWarehouse(tenantId: string, locationId: string) {
    return (
      await this.prisma.warehouseLocation.findFirst({ where: { id: locationId, tenantId }, select: { warehouseId: true } })
    )?.warehouseId
  }

  /** Orders carry no warehouse: the latest pick task tells where the order is prepared. */
  async orderWarehouse(tenantId: string, orderId: string) {
    return (
      await this.prisma.pickTask.findFirst({
        where: { tenantId, orderId },
        orderBy: { createdAt: 'desc' },
        select: { warehouseId: true },
      })
    )?.warehouseId
  }

  /**
   * WMS staff of the tenant who would be scoped but have no warehouse assignment.
   * Empty when the tenant has fewer than two WMS warehouses (assignment is moot).
   */
  async listUnassignedStaff(tenantId: string) {
    const warehouses = await this.prisma.warehouse.count({
      where: { tenantId, archivedAt: null, kind: WarehouseKind.INTERNAL },
    })
    if (warehouses < 2) return []

    const members = await this.prisma.membership.findMany({
      where: {
        tenantId,
        disabledAt: null,
        role: { notIn: [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.COURIER] },
      },
      select: { userId: true, role: true, user: { select: { email: true, fullName: true } } },
    })
    if (!members.length) return []
    const userIds = members.map((m) => m.userId)
    const [assigned, teamRows] = await Promise.all([
      this.prisma.warehouseStaff.findMany({
        where: { tenantId, userId: { in: userIds }, warehouse: { archivedAt: null } },
        select: { userId: true },
      }),
      this.prisma.workTeamMember.findMany({
        where: { userId: { in: userIds }, team: { tenantId } },
        select: { userId: true, team: { select: { permissions: true } } },
      }),
    ])
    const hasAssignment = new Set(assigned.map((row) => row.userId))
    const perms = new Map<string, Set<string>>()
    for (const row of teamRows) {
      const set = perms.get(row.userId) ?? new Set<string>()
      for (const key of sanitizePermissionKeys(row.team.permissions)) set.add(key)
      perms.set(row.userId, set)
    }
    return members
      .filter((m) => {
        if (hasAssignment.has(m.userId)) return false
        const keys = perms.get(m.userId) ?? new Set<string>()
        if (keys.has(ALL_WAREHOUSES_PERMISSION)) return false
        const doesWms = m.role === MembershipRole.PREPARATEUR || [...keys].some((k) => k.startsWith('wms.'))
        return doesWms
      })
      .map((m) => ({ userId: m.userId, email: m.user.email, name: m.user.fullName ?? null, role: m.role }))
  }

  private warnUnassigned(tenantId: string, userId: string) {
    const key = `${tenantId}:${userId}`
    const last = this.warnedAt.get(key) ?? 0
    if (Date.now() - last < UNASSIGNED_WARN_EVERY_MS) return
    this.warnedAt.set(key, Date.now())
    this.logger.warn(`WMS access without warehouse assignment (tenant=${tenantId} user=${userId}); tenant-wide access kept`)
  }
}
