import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { MembershipRole, type CarrierAccount, type CarrierAssignmentRule } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { mapTnGovernorate } from '../orders/tn-governorates'
import { PrismaService } from '../prisma/prisma.service'

const MANAGERS = new Set<MembershipRole>([MembershipRole.OWNER, MembershipRole.TENANT_ADMIN])

export type CarrierResolveMatch = {
  shippingGov?: string | null
  shippingCity?: string | null
  warehouseId?: string | null
  boutiqueId?: string | null
}

export type CarrierAssignmentResolve =
  | { kind: 'account'; account: CarrierAccount }
  | { kind: 'none' }

export type CarrierAssignmentRuleView = {
  id: string
  priority: number
  active: boolean
  governorate: string | null
  delegation: string | null
  warehouseId: string | null
  warehouseName: string | null
  boutiqueId: string | null
  boutiqueName: string | null
  carrierAccountId: string | null
  carrierAccountName: string | null
  carrierKey: string | null
  targetNone: boolean
  createdAt: string
  updatedAt: string
}

type RuleInput = {
  priority?: number
  active?: boolean
  governorate?: string | null
  delegation?: string | null
  warehouseId?: string | null
  boutiqueId?: string | null
  carrierAccountId?: string | null
  targetNone?: boolean
}

function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function normText(raw?: string | null): string | null {
  const t = raw?.trim()
  return t ? t : null
}

/** Table not migrated yet (P2021) — resolve falls through to legacy carrier pick. */
function isMissingAssignmentTable(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code: string }).code === 'P2021'
  )
}

@Injectable()
export class CarrierAssignmentService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string): Promise<CarrierAssignmentRuleView[]> {
    try {
      const rows = await this.prisma.carrierAssignmentRule.findMany({
        where: { tenantId },
        orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
        include: {
          warehouse: { select: { id: true, name: true } },
          boutique: { select: { id: true, name: true } },
          carrierAccount: { select: { id: true, name: true, carrierKey: true } },
        },
      })
      return rows.map((r) => this.toView(r))
    } catch (err) {
      if (isMissingAssignmentTable(err)) return []
      throw err
    }
  }

  async create(
    tenantId: string,
    role: MembershipRole,
    body: RuleInput,
  ): Promise<CarrierAssignmentRuleView> {
    this.assertManager(role)
    await this.assertTableReady()
    const data = await this.normalizeInput(tenantId, body, true)
    if (data.priority == null) {
      const max = await this.prisma.carrierAssignmentRule.aggregate({
        where: { tenantId },
        _max: { priority: true },
      })
      data.priority = (max._max.priority ?? 0) + 10
    }
    const row = await this.prisma.carrierAssignmentRule.create({
      data: {
        tenantId,
        priority: data.priority,
        active: data.active ?? true,
        governorate: data.governorate,
        delegation: data.delegation,
        warehouseId: data.warehouseId,
        boutiqueId: data.boutiqueId,
        carrierAccountId: data.carrierAccountId,
        targetNone: data.targetNone,
      },
      include: {
        warehouse: { select: { id: true, name: true } },
        boutique: { select: { id: true, name: true } },
        carrierAccount: { select: { id: true, name: true, carrierKey: true } },
      },
    })
    return this.toView(row)
  }

  async update(
    tenantId: string,
    id: string,
    role: MembershipRole,
    body: RuleInput,
  ): Promise<CarrierAssignmentRuleView> {
    this.assertManager(role)
    await this.assertTableReady()
    const existing = await this.prisma.carrierAssignmentRule.findFirst({
      where: { id, tenantId },
    })
    if (!existing) throw new NotFoundException(apiMessage('shipping.assignmentRuleNotFound'))
    const data = await this.normalizeInput(tenantId, body, false, existing)
    const row = await this.prisma.carrierAssignmentRule.update({
      where: { id },
      data: {
        ...(data.priority != null ? { priority: data.priority } : {}),
        ...(data.active != null ? { active: data.active } : {}),
        governorate: data.governorate,
        delegation: data.delegation,
        warehouseId: data.warehouseId,
        boutiqueId: data.boutiqueId,
        carrierAccountId: data.carrierAccountId,
        targetNone: data.targetNone,
      },
      include: {
        warehouse: { select: { id: true, name: true } },
        boutique: { select: { id: true, name: true } },
        carrierAccount: { select: { id: true, name: true, carrierKey: true } },
      },
    })
    return this.toView(row)
  }

  async remove(tenantId: string, id: string, role: MembershipRole): Promise<{ ok: true }> {
    this.assertManager(role)
    await this.assertTableReady()
    const existing = await this.prisma.carrierAssignmentRule.findFirst({
      where: { id, tenantId },
    })
    if (!existing) throw new NotFoundException(apiMessage('shipping.assignmentRuleNotFound'))
    await this.prisma.carrierAssignmentRule.delete({ where: { id } })
    return { ok: true }
  }

  async reorder(
    tenantId: string,
    role: MembershipRole,
    orderedIds: string[],
  ): Promise<CarrierAssignmentRuleView[]> {
    this.assertManager(role)
    await this.assertTableReady()
    const ids = [...new Set(orderedIds.filter(Boolean))]
    if (!ids.length) throw new BadRequestException(apiMessage('shipping.assignmentRuleReorderEmpty'))
    const existing = await this.prisma.carrierAssignmentRule.findMany({
      where: { tenantId },
      select: { id: true },
    })
    const known = new Set(existing.map((r) => r.id))
    if (ids.some((id) => !known.has(id)) || ids.length !== known.size) {
      throw new BadRequestException(apiMessage('shipping.assignmentRuleReorderMismatch'))
    }
    await this.prisma.$transaction(
      ids.map((id, i) =>
        this.prisma.carrierAssignmentRule.update({
          where: { id },
          data: { priority: (i + 1) * 10 },
        }),
      ),
    )
    return this.list(tenantId)
  }

  /**
   * First matching active rule (priority ASC). Null = no rule matched.
   */
  async resolve(
    tenantId: string,
    match: CarrierResolveMatch,
  ): Promise<CarrierAssignmentResolve | null> {
    let rules: Array<CarrierAssignmentRule & { carrierAccount: CarrierAccount | null }>
    try {
      rules = await this.prisma.carrierAssignmentRule.findMany({
        where: { tenantId, active: true },
        orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
        include: { carrierAccount: true },
      })
    } catch (err) {
      if (isMissingAssignmentTable(err)) return null
      throw err
    }
    const orderGov =
      mapTnGovernorate(match.shippingGov) ??
      normText(match.shippingGov)?.toLowerCase() ??
      null
    const orderCity = fold(match.shippingCity ?? '')
    const orderWh = match.warehouseId ?? null
    const orderBrand = match.boutiqueId ?? null

    for (const rule of rules) {
      if (!this.ruleMatches(rule, { orderGov, orderCity, orderWh, orderBrand, shippingGovRaw: match.shippingGov })) {
        continue
      }
      if (rule.targetNone) return { kind: 'none' }
      if (rule.carrierAccount && rule.carrierAccount.active) {
        return { kind: 'account', account: rule.carrierAccount }
      }
      // Inactive / missing account — skip to next rule.
    }
    return null
  }

  private ruleMatches(
    rule: CarrierAssignmentRule,
    ctx: {
      orderGov: string | null
      orderCity: string
      orderWh: string | null
      orderBrand: string | null
      shippingGovRaw?: string | null
    },
  ): boolean {
    if (rule.governorate) {
      const ruleGov =
        mapTnGovernorate(rule.governorate) ?? fold(rule.governorate)
      const orderSide =
        ctx.orderGov ??
        (ctx.shippingGovRaw ? fold(ctx.shippingGovRaw) : null)
      if (!orderSide || fold(String(ruleGov)) !== fold(String(orderSide))) return false
    }
    if (rule.delegation) {
      if (!ctx.orderCity || fold(rule.delegation) !== ctx.orderCity) return false
    }
    if (rule.warehouseId) {
      if (!ctx.orderWh || rule.warehouseId !== ctx.orderWh) return false
    }
    if (rule.boutiqueId) {
      if (!ctx.orderBrand || rule.boutiqueId !== ctx.orderBrand) return false
    }
    return true
  }

  private async normalizeInput(
    tenantId: string,
    body: RuleInput,
    isCreate: boolean,
    existing?: CarrierAssignmentRule,
  ): Promise<{
    priority?: number
    active?: boolean
    governorate: string | null
    delegation: string | null
    warehouseId: string | null
    boutiqueId: string | null
    carrierAccountId: string | null
    targetNone: boolean
  }> {
    const governorate =
      body.governorate !== undefined
        ? normText(body.governorate)
        : isCreate
          ? null
          : existing!.governorate
    const delegation =
      body.delegation !== undefined
        ? normText(body.delegation)
        : isCreate
          ? null
          : existing!.delegation
    const warehouseId =
      body.warehouseId !== undefined
        ? normText(body.warehouseId)
        : isCreate
          ? null
          : existing!.warehouseId
    const boutiqueId =
      body.boutiqueId !== undefined
        ? normText(body.boutiqueId)
        : isCreate
          ? null
          : existing!.boutiqueId

    if (!governorate && !delegation && !warehouseId && !boutiqueId) {
      throw new BadRequestException(apiMessage('shipping.assignmentRuleMatchRequired'))
    }

    if (warehouseId) {
      const wh = await this.prisma.warehouse.findFirst({
        where: { id: warehouseId, tenantId },
        select: { id: true },
      })
      if (!wh) throw new NotFoundException(apiMessage('inventory.warehouseNotFound'))
    }
    if (boutiqueId) {
      const b = await this.prisma.boutique.findFirst({
        where: { id: boutiqueId, tenantId },
        select: { id: true },
      })
      if (!b) throw new NotFoundException(apiMessage('shipping.assignmentRuleBoutiqueNotFound'))
    }

    const targetNone =
      body.targetNone !== undefined
        ? Boolean(body.targetNone)
        : isCreate
          ? false
          : existing!.targetNone

    let carrierAccountId: string | null
    if (targetNone) {
      carrierAccountId = null
    } else if (body.carrierAccountId !== undefined) {
      carrierAccountId = normText(body.carrierAccountId)
    } else if (isCreate) {
      carrierAccountId = null
    } else {
      carrierAccountId = existing!.carrierAccountId
    }

    if (targetNone) {
      carrierAccountId = null
    } else {
      if (!carrierAccountId) {
        throw new BadRequestException(apiMessage('shipping.assignmentRuleTargetRequired'))
      }
      const acc = await this.prisma.carrierAccount.findFirst({
        where: { id: carrierAccountId, tenantId, active: true },
        select: { id: true },
      })
      if (!acc) throw new NotFoundException(apiMessage('shipping.carrierAccountNotFound'))
    }

    const canonicalGov = governorate
      ? mapTnGovernorate(governorate) ?? governorate
      : null

    return {
      priority:
        body.priority != null && Number.isFinite(Number(body.priority))
          ? Math.max(0, Math.floor(Number(body.priority)))
          : undefined,
      active: body.active !== undefined ? Boolean(body.active) : undefined,
      governorate: canonicalGov,
      delegation,
      warehouseId,
      boutiqueId,
      carrierAccountId,
      targetNone,
    }
  }

  private toView(r: {
    id: string
    priority: number
    active: boolean
    governorate: string | null
    delegation: string | null
    warehouseId: string | null
    boutiqueId: string | null
    carrierAccountId: string | null
    targetNone: boolean
    createdAt: Date
    updatedAt: Date
    warehouse?: { id: string; name: string } | null
    boutique?: { id: string; name: string } | null
    carrierAccount?: { id: string; name: string; carrierKey: string } | null
  }): CarrierAssignmentRuleView {
    return {
      id: r.id,
      priority: r.priority,
      active: r.active,
      governorate: r.governorate,
      delegation: r.delegation,
      warehouseId: r.warehouseId,
      warehouseName: r.warehouse?.name ?? null,
      boutiqueId: r.boutiqueId,
      boutiqueName: r.boutique?.name ?? null,
      carrierAccountId: r.carrierAccountId,
      carrierAccountName: r.carrierAccount?.name ?? null,
      carrierKey: r.carrierAccount?.carrierKey ?? null,
      targetNone: r.targetNone,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }
  }

  private assertManager(role: MembershipRole) {
    if (!MANAGERS.has(role)) {
      throw new ForbiddenException(apiMessage('shipping.adminOnly'))
    }
  }

  /** Mutations fail closed until 20261115200000 is applied. */
  private async assertTableReady() {
    try {
      await this.prisma.carrierAssignmentRule.findFirst({ select: { id: true } })
    } catch (err) {
      if (isMissingAssignmentTable(err)) {
        throw new BadRequestException(apiMessage('shipping.assignmentRuleNotReady'))
      }
      throw err
    }
  }
}
