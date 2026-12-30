import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common'
import { MembershipRole, Prisma } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import {
  AI_ACCESS_DENIED_MESSAGE,
  defaultSubjectForRole,
  defaultTenantAccessConfig,
  normalizeScopes,
  scopeSummaryLabels,
  type AiAccessFlag,
  type AiDataScopes,
  type AiEffectiveAccess,
  type AiSubjectConfig,
  type AiTenantAccessConfigJson,
} from './ai-access.types'

@Injectable()
export class AiAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async getConfig(tenantId: string): Promise<AiTenantAccessConfigJson> {
    const row = await this.prisma.aiTenantAccessConfig.findUnique({
      where: { tenantId },
    })
    if (!row) return defaultTenantAccessConfig()
    return this.parseConfig(row.config)
  }

  async updateConfig(args: {
    tenantId: string
    actorUserId: string
    config: AiTenantAccessConfigJson
  }): Promise<AiTenantAccessConfigJson> {
    const sanitized = this.sanitizeConfig(args.config)
    const previous = await this.getConfig(args.tenantId)
    await this.prisma.aiTenantAccessConfig.upsert({
      where: { tenantId: args.tenantId },
      create: {
        tenantId: args.tenantId,
        config: sanitized as unknown as Prisma.InputJsonValue,
        updatedByUserId: args.actorUserId,
      },
      update: {
        config: sanitized as unknown as Prisma.InputJsonValue,
        updatedByUserId: args.actorUserId,
      },
    })
    await this.prisma.auditLog.create({
      data: {
        tenantId: args.tenantId,
        actorUserId: args.actorUserId,
        action: 'ai.access.config.update',
        targetType: 'AiTenantAccessConfig',
        targetId: args.tenantId,
        metadata: {
          previous,
          next: sanitized,
        },
      },
    })
    return sanitized
  }

  /**
   * Résolution effective :
   * rôle → surcharges équipes (intersection si plusieurs) → surcharge user.
   * Puis intersection avec les permissions app de l’utilisateur.
   */
  async resolve(args: {
    tenantId: string
    userId: string
    role: MembershipRole | null
    permissions: string[]
    teamIds?: string[]
  }): Promise<AiEffectiveAccess> {
    const config = await this.getConfig(args.tenantId)
    const roleKey = this.roleKey(args.role)
    let subject: AiSubjectConfig = config.roles[roleKey] ?? defaultSubjectForRole(roleKey)
    let source: AiEffectiveAccess['source'] = 'role'

    const teamIds =
      args.teamIds ??
      (
        await this.prisma.workTeamMember.findMany({
          where: { userId: args.userId, team: { tenantId: args.tenantId } },
          select: { teamId: true },
        })
      ).map((r) => r.teamId)

    const teamOverrides = teamIds
      .map((id) => config.teams[id])
      .filter(Boolean) as Array<Partial<AiSubjectConfig> & { access?: AiAccessFlag }>

    if (teamOverrides.length) {
      source = 'team'
      const anyDenied = teamOverrides.some((o) => o.access === 'denied')
      const anyAllowed = teamOverrides.some((o) => o.access === 'allowed')
      const access: AiAccessFlag = anyDenied
        ? 'denied'
        : anyAllowed
          ? 'allowed'
          : subject.access
      let scopes = subject.scopes
      for (const o of teamOverrides) {
        if (o.scopes) {
          scopes = this.intersectScopes(scopes, normalizeScopes(o.scopes, scopes, args.role))
        }
      }
      subject = { access, scopes: normalizeScopes(undefined, scopes, args.role) }
    }

    const userOverride = config.users[args.userId]
    if (userOverride) {
      source = 'user'
      subject = {
        access: userOverride.access ?? subject.access,
        scopes: normalizeScopes(userOverride.scopes, subject.scopes, args.role),
      }
    }

    if (subject.access !== 'allowed') {
      return {
        allowed: false,
        scopes: { ...subject.scopes, help: false },
        source,
      }
    }

    const scopes = this.intersectWithAppPermissions(
      normalizeScopes(undefined, subject.scopes, args.role),
      args.role,
      args.permissions,
    )

    return { allowed: true, scopes, source }
  }

  assertAllowed(access: AiEffectiveAccess) {
    if (!access.allowed) {
      throw new ForbiddenException({
        code: 'AI_ACCESS_DENIED',
        message: AI_ACCESS_DENIED_MESSAGE,
      })
    }
  }

  /**
   * Effective access flag only (role → team → user), without app-permission intersection.
   * Used by the Personnes list / Users column.
   */
  effectiveAccessFlag(args: {
    config: AiTenantAccessConfigJson
    role: MembershipRole | string | null
    teamIds: string[]
    userId: string
  }): AiAccessFlag {
    const roleKey = this.roleKey(args.role)
    let access: AiAccessFlag =
      args.config.roles[roleKey]?.access ?? defaultSubjectForRole(roleKey).access
    const teamOverrides = args.teamIds
      .map((id) => args.config.teams[id])
      .filter(Boolean) as Array<{ access?: AiAccessFlag }>
    if (teamOverrides.length) {
      if (teamOverrides.some((o) => o.access === 'denied')) access = 'denied'
      else if (teamOverrides.some((o) => o.access === 'allowed')) access = 'allowed'
    }
    const userOverride = args.config.users[args.userId]
    if (userOverride?.access === 'allowed' || userOverride?.access === 'denied') {
      access = userOverride.access
    }
    return access
  }

  deniedResult() {
    return {
      ok: false as const,
      error: AI_ACCESS_DENIED_MESSAGE,
      missing: ['scope'] as string[],
    }
  }

  summarize(scopes: AiDataScopes, locale: 'fr' | 'en' = 'fr') {
    return scopeSummaryLabels(scopes, locale)
  }

  /**
   * Redacte un message d’historique si les entités citées dépassent le scope actuel.
   */
  redactMessageForScopes(
    message: {
      role: string
      content: string
      entities: Array<{ type: string; id: string; label: string }> | null
    },
    scopes: AiDataScopes,
  ): {
    content: string
    entities: Array<{ type: string; id: string; label: string }> | null
    redacted: boolean
  } {
    if (message.role !== 'assistant' || !message.entities?.length) {
      return {
        content: message.content,
        entities: message.entities,
        redacted: false,
      }
    }
    const blocked = message.entities.some((e) => {
      if (e.type === 'order' && scopes.orders === 'none') return true
      if (e.type === 'customer' && scopes.orders === 'none') return true
      if (e.type === 'product' && !scopes.productsStock) return true
      if (e.type === 'carrier' && !scopes.delivery) return true
      if (e.type === 'agent' && scopes.analytics === 'none') return true
      return false
    })
    // Heuristique finance / salaires dans le contenu
    const financeLeak =
      !scopes.finance &&
      /\b(finance|encaissement|dépense|P&L|remittance|payable)/i.test(message.content)
    const salaryLeak =
      !scopes.salaries &&
      /\b(salaire|salary|commission|paie|payroll)/i.test(message.content)

    if (blocked || financeLeak || salaryLeak) {
      return {
        content: AI_ACCESS_DENIED_MESSAGE,
        entities: null,
        redacted: true,
      }
    }

    let content = message.content
    let entities = message.entities
    if (scopes.clients === 'masked') {
      content = content.replace(
        /(\+?216[\s.-]?)?(\d{2})[\s.-]?(\d{3})[\s.-]?(\d{3})\b|\+\d{8,15}\b/g,
        '[téléphone masqué]',
      )
      entities = entities.map((e) =>
        e.type === 'customer'
          ? { ...e, label: e.label.replace(/\d{2,}/g, '••') }
          : e,
      )
    }
    return { content, entities, redacted: false }
  }

  private intersectWithAppPermissions(
    scopes: AiDataScopes,
    role: MembershipRole | null,
    permissions: string[],
  ): AiDataScopes {
    const isAdmin = role === MembershipRole.OWNER || role === MembershipRole.TENANT_ADMIN
    const has = (key: string) => isAdmin || permissions.includes('*') || permissions.includes(key)

    const next = { ...scopes }
    if (!has('orders.view') && !has('orders.view_assigned')) {
      next.orders = 'none'
    } else if (
      next.orders === 'all' &&
      !isAdmin &&
      !has('orders.view') &&
      has('orders.view_assigned')
    ) {
      next.orders = 'mine'
    }

    if (!has('products.view') && !has('inventory.view')) {
      next.productsStock = false
    }
    if (!has('analytics.overview') && !has('analytics.view')) {
      next.analytics = 'none'
    } else if (
      next.analytics === 'all' &&
      !has('analytics.agents') &&
      !has('confirmation.supervise')
    ) {
      next.analytics = 'mine'
    }
    if (!has('shipping.view') && !has('delivery.view')) next.delivery = false
    if (!has('finance.overview') && !has('finance.view')) next.finance = false
    if (!has('settings.company') && !has('settings.manage')) next.settings = false
    if (!has('finance.payroll') && !has('hr.payroll')) next.salaries = false
    return next
  }

  private intersectScopes(a: AiDataScopes, b: AiDataScopes): AiDataScopes {
    return {
      help: a.help && b.help,
      orders: this.minOrders(a.orders, b.orders),
      clients: a.clients === 'masked' || b.clients === 'masked' ? 'masked' : 'visible',
      productsStock: a.productsStock && b.productsStock,
      analytics: this.minAnalytics(a.analytics, b.analytics),
      delivery: a.delivery && b.delivery,
      finance: a.finance && b.finance,
      salaries: a.salaries && b.salaries,
      settings: a.settings && b.settings,
      actions: a.actions && b.actions,
    }
  }

  private minOrders(
    a: AiDataScopes['orders'],
    b: AiDataScopes['orders'],
  ): AiDataScopes['orders'] {
    const rank = { none: 0, mine: 1, all: 2 }
    return rank[a] <= rank[b] ? a : b
  }

  private minAnalytics(
    a: AiDataScopes['analytics'],
    b: AiDataScopes['analytics'],
  ): AiDataScopes['analytics'] {
    const rank = { none: 0, mine: 1, all: 2 }
    return rank[a] <= rank[b] ? a : b
  }

  private roleKey(
    role: MembershipRole | string | null,
  ): 'OWNER' | 'TENANT_ADMIN' | 'AGENT' {
    const r = String(role ?? 'AGENT').toUpperCase()
    if (r === 'OWNER') return 'OWNER'
    if (r === 'TENANT_ADMIN') return 'TENANT_ADMIN'
    return 'AGENT'
  }

  private parseConfig(raw: unknown): AiTenantAccessConfigJson {
    const base = defaultTenantAccessConfig()
    if (!raw || typeof raw !== 'object') return base
    const obj = raw as Partial<AiTenantAccessConfigJson>
    return this.sanitizeConfig({
      roles: {
        OWNER: { ...base.roles.OWNER, ...(obj.roles?.OWNER ?? {}) },
        TENANT_ADMIN: {
          ...base.roles.TENANT_ADMIN,
          ...(obj.roles?.TENANT_ADMIN ?? {}),
        },
        AGENT: { ...base.roles.AGENT, ...(obj.roles?.AGENT ?? {}) },
      },
      teams: obj.teams && typeof obj.teams === 'object' ? obj.teams : {},
      users: obj.users && typeof obj.users === 'object' ? obj.users : {},
    })
  }

  private sanitizeConfig(config: AiTenantAccessConfigJson): AiTenantAccessConfigJson {
    // Refuser explicitement toute tentative d’accorder salaires aux agents
    if (config.roles?.AGENT?.scopes?.salaries === true) {
      throw new BadRequestException(
        'Salaires & commissions ne peuvent pas être accordés aux agents.',
      )
    }
    const roles = {
      OWNER: this.sanitizeSubject(config.roles.OWNER, MembershipRole.OWNER),
      TENANT_ADMIN: this.sanitizeSubject(
        config.roles.TENANT_ADMIN,
        MembershipRole.TENANT_ADMIN,
      ),
      AGENT: this.sanitizeSubject(config.roles.AGENT, MembershipRole.AGENT),
    }
    const teams: AiTenantAccessConfigJson['teams'] = {}
    for (const [id, ov] of Object.entries(config.teams ?? {})) {
      if (!id || typeof ov !== 'object') continue
      teams[id] = this.sanitizePartial(ov, MembershipRole.AGENT)
    }
    const users: AiTenantAccessConfigJson['users'] = {}
    for (const [id, ov] of Object.entries(config.users ?? {})) {
      if (!id || typeof ov !== 'object') continue
      users[id] = this.sanitizePartial(ov, MembershipRole.AGENT)
    }
    return { roles, teams, users }
  }

  private sanitizeSubject(
    subject: AiSubjectConfig,
    role: MembershipRole,
  ): AiSubjectConfig {
    const access: AiAccessFlag =
      subject.access === 'allowed' ? 'allowed' : 'denied'
    return {
      access,
      scopes: normalizeScopes(subject.scopes, defaultSubjectForRole(role).scopes, role),
    }
  }

  private sanitizePartial(
    ov: Partial<AiSubjectConfig> & { access?: AiAccessFlag },
    roleHint: MembershipRole,
  ) {
    const out: Partial<AiSubjectConfig> & { access?: AiAccessFlag } = {}
    if (ov.access === 'allowed' || ov.access === 'denied') out.access = ov.access
    if (ov.scopes && typeof ov.scopes === 'object') {
      out.scopes = normalizeScopes(
        ov.scopes,
        defaultSubjectForRole(roleHint).scopes,
        roleHint,
      )
      // Jamais de salaires via override agent-like
      if (out.scopes.salaries && roleHint !== MembershipRole.OWNER) {
        out.scopes = { ...out.scopes, salaries: false }
      }
    }
    return out
  }
}
