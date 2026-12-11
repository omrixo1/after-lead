import { ForbiddenException, Injectable } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'

import { PrismaService } from '../../prisma/prisma.service'

/** `all` = no restriction; otherwise only these stores (Boutique ids). */
export type StoreScope = { all: true } | { all: false; boutiqueIds: string[] }

export const STORE_FORBIDDEN_MESSAGE = "Cette boutique n'est pas autorisée pour votre compte."

type ScopeArgs = { tenantId: string; userId: string; role?: MembershipRole | null }

const CACHE_TTL_MS = 5_000

/**
 * Store (Boutique) scoping inside one workspace — same shape as WarehouseAccessService.
 * OWNER / TENANT_ADMIN and members with `restrictStores = false` see every store.
 * A restricted member only sees the stores in `MembershipStoreAccess`.
 * Orders without a store (boutiqueId null) are therefore hidden from restricted members.
 */
@Injectable()
export class StoreAccessService {
  private readonly cache = new Map<string, { scope: StoreScope; at: number }>()

  constructor(private readonly prisma: PrismaService) {}

  /** Drops the cached scope of a member (call after editing their allowed stores). */
  invalidate(tenantId: string, userId: string) {
    this.cache.delete(`${tenantId}:${userId}`)
  }

  async scopeFor(args: ScopeArgs): Promise<StoreScope> {
    if (args.role === MembershipRole.OWNER || args.role === MembershipRole.TENANT_ADMIN) return { all: true }

    const key = `${args.tenantId}:${args.userId}`
    const hit = this.cache.get(key)
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.scope

    const membership = await this.prisma.membership.findFirst({
      where: { tenantId: args.tenantId, userId: args.userId, disabledAt: null },
      select: {
        role: true,
        restrictStores: true,
        storeAccess: { select: { boutiqueId: true } },
      },
    })
    let scope: StoreScope
    if (!membership) {
      // No active membership: tenant resolution already rejects this; never widen access here.
      scope = { all: false, boutiqueIds: [] }
    } else if (
      membership.role === MembershipRole.OWNER ||
      membership.role === MembershipRole.TENANT_ADMIN ||
      !membership.restrictStores
    ) {
      scope = { all: true }
    } else {
      scope = { all: false, boutiqueIds: membership.storeAccess.map((row) => row.boutiqueId) }
    }
    this.cache.set(key, { scope, at: Date.now() })
    return scope
  }

  /** Null store (shared / legacy rows) is only visible to unrestricted members. */
  allows(scope: StoreScope, boutiqueId: string | null | undefined): boolean {
    if (scope.all) return true
    if (!boutiqueId) return false
    return scope.boutiqueIds.includes(boutiqueId)
  }

  assert(scope: StoreScope, boutiqueId: string | null | undefined): void {
    if (!this.allows(scope, boutiqueId)) throw new ForbiddenException(STORE_FORBIDDEN_MESSAGE)
  }

  /**
   * Resolves the store ids to filter a list on.
   * - requested store (403 if outside the scope) -> `[id]`
   * - nothing requested (or `all`) -> `undefined` when unrestricted, else every allowed store.
   */
  resolve(scope: StoreScope, requested?: string | null): string[] | undefined {
    const wanted = requested?.trim()
    if (wanted && wanted !== 'all') {
      this.assert(scope, wanted)
      return [wanted]
    }
    return scope.all ? undefined : scope.boutiqueIds
  }

  /**
   * Warehouse / shipping / returns / POS-stock floors are company-wide:
   * Membership « Accès boutiques » never narrows them. An optional UI `boutiqueId`
   * chip (default « Toutes ») is a soft filter only — never a 403.
   */
  resolveOpsFilter(requested?: string | null): string[] | undefined {
    const wanted = requested?.trim()
    if (wanted && wanted !== 'all') return [wanted]
    return undefined
  }

  /** Prisma `boutiqueId` where-fragment for `resolve()`. */
  prismaFilter(ids: string[] | undefined): { boutiqueId: { in: string[] } } | Record<string, never> {
    return ids ? { boutiqueId: { in: ids } } : {}
  }

  async scopeForRequest(user: { sub: string; membershipRole?: MembershipRole | null }, tenantId: string) {
    return this.scopeFor({ tenantId, userId: user.sub, role: user.membershipRole })
  }

  /** Scope + 403 for a single order. Unknown order: nothing to leak, the caller 404s. */
  async assertOrder(scope: StoreScope, tenantId: string, orderId: string): Promise<void> {
    if (scope.all) return
    const order = await this.prisma.order.findFirst({ where: { id: orderId, tenantId }, select: { boutiqueId: true } })
    if (!order) return
    this.assert(scope, order.boutiqueId)
  }

  /** Scope + 403 for a batch of orders (rows without a store count as outside a restricted scope). */
  async assertOrders(scope: StoreScope, tenantId: string, orderIds: string[]): Promise<void> {
    if (scope.all || !orderIds.length) return
    const outside = await this.prisma.order.count({
      where: {
        tenantId,
        id: { in: orderIds },
        OR: [{ boutiqueId: null }, { boutiqueId: { notIn: scope.boutiqueIds } }],
      },
    })
    if (outside) throw new ForbiddenException(STORE_FORBIDDEN_MESSAGE)
  }

  /** Stores of the workspace that a member may use (id list only; names come from the boutiques API). */
  async allowedBoutiqueIds(scope: StoreScope, tenantId: string): Promise<string[]> {
    if (!scope.all) return scope.boutiqueIds
    const rows = await this.prisma.boutique.findMany({ where: { tenantId }, select: { id: true } })
    return rows.map((r) => r.id)
  }

  /** Rejects ids that are not stores of this workspace (used when saving an allowed-stores list). */
  async assertBoutiquesInTenant(tenantId: string, ids: string[]): Promise<void> {
    if (!ids.length) return
    const found = await this.prisma.boutique.count({ where: { tenantId, id: { in: ids } } })
    if (found !== new Set(ids).size) throw new ForbiddenException(STORE_FORBIDDEN_MESSAGE)
  }
}
