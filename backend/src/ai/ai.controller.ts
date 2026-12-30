import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common'
import { PAGE_VIEW_READ_KEYS, RequirePermission } from '../common/decorators/require-permission.decorator'
import { MembershipRole, Prisma } from '@prisma/client'
import type { Request, Response } from 'express'
import {
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator'
import { Type } from 'class-transformer'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { Optional } from '@nestjs/common'
import { StoreAccessService } from '../common/tenant/store-access.service'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { PrismaService } from '../prisma/prisma.service'
import { sanitizePermissionKeys } from '../team/permissions'
import { AiAccessService } from './ai-access.service'
import type { AiTenantAccessConfigJson } from './ai-access.types'
import { AiChatService } from './ai-chat.service'
import { AiConversationService } from './ai-conversation.service'
import { AiPlatformConfigService } from './ai-platform-config.service'
import { AiQuotaService } from './ai-quota.service'
import { AiErrorLogService } from './ai-error-log.service'
import { AiIntentsService } from './intents/ai-intents.service'
import { getRequestId, type RequestWithId } from '../common/request-id'
import {
  safeMessage,
  type AppLocale,
  type SafeErrorCode,
} from '../common/safe-error-messages'

type AuthedRequest = Request & RequestWithId & { user: JwtPayloadUser }

const ALL = [
  MembershipRole.OWNER,
  MembershipRole.TENANT_ADMIN,
  MembershipRole.AGENT,
] as const

class MentionDto {
  @IsString()
  type!: string

  @IsString()
  id!: string

  @IsString()
  @MaxLength(120)
  label!: string
}

class ChatDto {
  @IsString()
  @MaxLength(8000)
  message!: string

  @IsOptional()
  @IsString()
  conversationId?: string

  @IsOptional()
  @IsIn(['fr', 'en', 'ar'])
  locale?: 'fr' | 'en' | 'ar'

  @IsOptional()
  @IsString()
  @MaxLength(200)
  pagePath?: string

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MentionDto)
  mentions?: MentionDto[]
}

class RenameDto {
  @IsString()
  @MaxLength(120)
  title!: string
}

class FeedbackDto {
  /** 1 = 👍, -1 = 👎, null = retirer. */
  feedback!: 1 | -1 | null
}

@Controller('ai')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
export class AiController {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly conversations: AiConversationService,
    private readonly chatService: AiChatService,
    private readonly quota: AiQuotaService,
    private readonly platformConfig: AiPlatformConfigService,
    private readonly aiAccess: AiAccessService,
    private readonly prisma: PrismaService,
    private readonly intents: AiIntentsService,
    private readonly aiErrors: AiErrorLogService,
    @Optional() private readonly stores?: StoreAccessService,
  ) {}

  /** Statut IA public (features + accès utilisateur). */
  @RequirePermission(...PAGE_VIEW_READ_KEYS, 'ai.use')
  @Get('status')
  @TenantRoles(...ALL)
  async getStatus(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const base = await this.platformConfig.getPublicStatus(tenantId)
    const permissions = await this.resolvePermissions(req.user, tenantId)
    const access = await this.aiAccess.resolve({
      tenantId,
      userId: req.user.sub,
      role: req.user.membershipRole ?? null,
      permissions,
    })
    return {
      ...base,
      accessAllowed: base.features.assistant && access.allowed,
      scopes: access.allowed ? access.scopes : null,
      scopeLabels: access.allowed
        ? this.aiAccess.summarize(access.scopes, 'fr')
        : [],
    }
  }

  /** Config tenant Assistant IA (OWNER / ADMIN). */
  @RequirePermission('settings.ai')
  @Get('access-config')
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN)
  async getAccessConfig(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const config = await this.aiAccess.getConfig(tenantId)
    const [teams, members] = await Promise.all([
      this.prisma.workTeam.findMany({
        where: { tenantId },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.membership.findMany({
        where: { tenantId, disabledAt: null },
        select: {
          userId: true,
          role: true,
          user: {
            select: {
              fullName: true,
              email: true,
              phone: true,
              workTeamMembers: {
                where: { team: { tenantId } },
                select: { team: { select: { id: true, name: true } } },
              },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
    ])
    return {
      config,
      teams,
      members: members.map((m) => {
        const memberTeams = m.user.workTeamMembers.map((w) => w.team)
        const effective = this.aiAccess.effectiveAccessFlag({
          config,
          role: m.role,
          teamIds: memberTeams.map((t) => t.id),
          userId: m.userId,
        })
        return {
          userId: m.userId,
          role: m.role,
          label: m.user.fullName || m.user.email || m.user.phone || m.userId,
          email: m.user.email,
          phone: m.user.phone,
          teams: memberTeams,
          override: config.users[m.userId]?.access ?? null,
          effective,
        }
      }),
    }
  }

  @RequirePermission('settings.ai')
  @Patch('access-config')
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN)
  async updateAccessConfig(
    @Req() req: AuthedRequest,
    @Body() body: { config: AiTenantAccessConfigJson },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!body?.config) {
      return { config: await this.aiAccess.getConfig(tenantId) }
    }
    const config = await this.aiAccess.updateConfig({
      tenantId,
      actorUserId: req.user.sub,
      config: body.config,
    })
    return { config }
  }

  @RequirePermission('ai.use')
  @Get('quota')
  @TenantRoles(...ALL)
  async getQuota(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertUserAiAccess(req, tenantId)
    return this.quota.snapshot(tenantId, req.user.sub)
  }

  /** Usage quotidien de l’équipe — OWNER / TENANT_ADMIN (lecture seule). */
  @RequirePermission('settings.ai')
  @Get('team-usage')
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN)
  async teamUsage(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.quota.teamUsage(tenantId)
  }

  @RequirePermission('ai.use')
  @Get('conversations')
  @TenantRoles(...ALL)
  async listConversations(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertUserAiAccess(req, tenantId)
    return this.conversations.list(tenantId, req.user.sub)
  }

  @RequirePermission('ai.use')
  @Post('conversations')
  @TenantRoles(...ALL)
  async createConversation(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertUserAiAccess(req, tenantId)
    return this.conversations.create(tenantId, req.user.sub)
  }

  @RequirePermission('ai.use')
  @Get('conversations/:id')
  @TenantRoles(...ALL)
  async getConversation(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const access = await this.assertUserAiAccess(req, tenantId)
    const convo = await this.conversations.get(tenantId, req.user.sub, id)
    return {
      ...convo,
      messages: convo.messages.map((m) => {
        const redacted = this.aiAccess.redactMessageForScopes(
          {
            role: m.role,
            content: m.content,
            entities: m.entities,
          },
          access.scopes,
        )
        return {
          ...m,
          content: redacted.content,
          entities: redacted.entities,
          redacted: redacted.redacted,
        }
      }),
    }
  }

  @RequirePermission('ai.use')
  @Patch('conversations/:id')
  @TenantRoles(...ALL)
  async rename(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: RenameDto,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertUserAiAccess(req, tenantId)
    return this.conversations.rename(tenantId, req.user.sub, id, body.title)
  }

  @RequirePermission('ai.use')
  @Delete('conversations/:id')
  @TenantRoles(...ALL)
  async remove(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertUserAiAccess(req, tenantId)
    return this.conversations.remove(tenantId, req.user.sub, id)
  }

  @RequirePermission('ai.use')
  @Patch('messages/:id/feedback')
  @TenantRoles(...ALL)
  async feedback(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: FeedbackDto,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertUserAiAccess(req, tenantId)
    const result = await this.conversations.setFeedback(
      tenantId,
      req.user.sub,
      id,
      body.feedback,
    )
    if (body.feedback === 1 || body.feedback === -1) {
      await this.intents.applyFeedback(id, body.feedback).catch(() => undefined)
    }
    return result
  }

  /** Mentions @ : commandes, produits, clients, transporteurs, agents. */
  @RequirePermission('ai.use')
  @Get('mentions')
  @TenantRoles(...ALL)
  async mentions(
    @Req() req: AuthedRequest,
    @Query('q') qRaw?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const access = await this.assertUserAiAccess(req, tenantId)
    const q = (qRaw ?? '').trim()
    if (q.length < 1) return { items: [] }
    const role = req.user.membershipRole
    const storeIds = this.stores
      ? this.stores.resolve(await this.stores.scopeForRequest(req.user, tenantId))
      : undefined
    const orderWhere: Prisma.OrderWhereInput = {
      tenantId,
      ...(storeIds ? { boutiqueId: { in: storeIds } } : {}),
      OR: [
        { externalNumber: { contains: q, mode: 'insensitive' } },
        { customerName: { contains: q, mode: 'insensitive' } },
        { customerPhone: { contains: q.replace(/\D/g, '') } },
      ],
    }
    if (access.scopes.orders === 'mine') {
      orderWhere.assignedUserId = req.user.sub
    }

    const canOrders = access.scopes.orders !== 'none'
    const canProducts = access.scopes.productsStock
    const canDelivery = access.scopes.delivery
    const canAgents = access.scopes.analytics === 'all'

    type OrderHit = {
      id: string
      externalNumber: string | null
      customerName: string
      customerPhone: string | null
    }
    type ProductHit = { id: string; title: string }
    type CarrierHit = { id: string; name: string | null; carrierKey: string }
    type MemberHit = {
      userId: string
      user: { fullName: string | null; email: string }
    }

    const [orders, products, carriers, members] = await Promise.all([
      canOrders
        ? this.prisma.order.findMany({
            where: orderWhere,
            take: 6,
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              externalNumber: true,
              customerName: true,
              customerPhone: true,
            },
          })
        : Promise.resolve([] as OrderHit[]),
      canProducts
        ? this.prisma.product.findMany({
            where: {
              tenantId,
              title: { contains: q, mode: 'insensitive' },
            },
            take: 6,
            select: { id: true, title: true },
          })
        : Promise.resolve([] as ProductHit[]),
      canDelivery
        ? this.prisma.carrierAccount.findMany({
            where: {
              tenantId,
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { carrierKey: { contains: q, mode: 'insensitive' } },
              ],
            },
            take: 4,
            select: { id: true, name: true, carrierKey: true },
          })
        : Promise.resolve([] as CarrierHit[]),
      canAgents &&
      (role === MembershipRole.OWNER || role === MembershipRole.TENANT_ADMIN)
        ? this.prisma.membership.findMany({
            where: {
              tenantId,
              disabledAt: null,
              user: {
                OR: [
                  { fullName: { contains: q, mode: 'insensitive' } },
                  { email: { contains: q, mode: 'insensitive' } },
                ],
              },
            },
            take: 4,
            select: {
              userId: true,
              user: { select: { fullName: true, email: true } },
            },
          })
        : Promise.resolve([] as MemberHit[]),
    ])

    const maskClients = access.scopes.clients === 'masked'
    const items = [
      ...orders.map((o) => ({
        type: 'order' as const,
        id: o.id,
        label: o.externalNumber || o.customerName,
        subtitle: o.customerPhone
          ? `***${o.customerPhone.replace(/\D/g, '').slice(-4)}`
          : o.customerName,
      })),
      ...products.map((p) => ({
        type: 'product' as const,
        id: p.id,
        label: p.title,
        subtitle: 'Produit',
      })),
      ...(maskClients
        ? []
        : orders
            .filter((o): o is OrderHit & { customerPhone: string } =>
              Boolean(o.customerPhone),
            )
            .slice(0, 4)
            .map((o) => ({
              type: 'customer' as const,
              id: o.id,
              label: o.customerName,
              subtitle: `***${o.customerPhone.replace(/\D/g, '').slice(-4)}`,
            }))),
      ...carriers.map((c) => ({
        type: 'carrier' as const,
        id: c.id,
        label: c.name || c.carrierKey,
        subtitle: c.carrierKey,
      })),
      ...members.map((m) => ({
        type: 'agent' as const,
        id: m.userId,
        label: m.user.fullName || m.user.email,
        subtitle: 'Agent',
      })),
    ]
    return { items: items.slice(0, 20) }
  }

  @RequirePermission('ai.use')
  @Post('chat')
  @TenantRoles(...ALL)
  async chat(
    @Req() req: AuthedRequest,
    @Res() res: Response,
    @Body() body: ChatDto,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const permissions = await this.resolvePermissions(req.user, tenantId)
    const access = await this.aiAccess.resolve({
      tenantId,
      userId: req.user.sub,
      role: req.user.membershipRole ?? null,
      permissions,
    })
    const firstName =
      (req.user as JwtPayloadUser & { fullName?: string }).fullName
        ?.trim()
        .split(/\s+/)[0] ||
      req.user.email?.split('@')[0] ||
      'là'

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache, no-transform')
    res.setHeader('Connection', 'keep-alive')
    res.flushHeaders?.()

    const ac = new AbortController()
    req.on('close', () => ac.abort())

    const write = (ev: unknown) => {
      if (res.writableEnded) return
      res.write(`data: ${JSON.stringify(ev)}\n\n`)
    }

    try {
      this.aiAccess.assertAllowed(access)
      await this.platformConfig.assertFeatureEnabled(tenantId, 'assistant')

      const user = await this.prisma.user.findUnique({
        where: { id: req.user.sub },
        select: { fullName: true, email: true },
      })
      const name =
        user?.fullName?.trim().split(/\s+/)[0] ||
        user?.email?.split('@')[0] ||
        firstName

      await this.chatService.chat({
        tenantId,
        userId: req.user.sub,
        role: req.user.membershipRole ?? null,
        permissions,
        scopes: access.scopes,
        firstName: name,
        locale: body.locale ?? 'fr',
        pagePath: body.pagePath,
        conversationId: body.conversationId,
        message: body.message,
        mentions: body.mentions,
        signal: ac.signal,
        onEvent: write,
      })
    } catch (err) {
      const requestId = getRequestId(req)
      const locale = (body.locale ?? 'fr') as AppLocale
      const mapped = mapAiChatError(err, locale)
      await this.aiErrors.record({
        requestId,
        tenantId,
        userId: req.user.sub,
        feature: 'assistant',
        code: mapped.code,
        message: mapped.message,
        details: mapped.details,
      })
      write({
        type: 'error',
        code: mapped.code,
        message: mapped.message,
        requestId,
      })
    } finally {
      if (!res.writableEnded) res.end()
    }
  }

  private async assertUserAiAccess(req: AuthedRequest, tenantId: string) {
    await this.platformConfig.assertFeatureEnabled(tenantId, 'assistant')
    const permissions = await this.resolvePermissions(req.user, tenantId)
    const access = await this.aiAccess.resolve({
      tenantId,
      userId: req.user.sub,
      role: req.user.membershipRole ?? null,
      permissions,
    })
    this.aiAccess.assertAllowed(access)
    return access
  }

  private async resolvePermissions(
    user: JwtPayloadUser,
    tenantId: string,
  ): Promise<string[]> {
    if (
      user.membershipRole === MembershipRole.OWNER ||
      user.membershipRole === MembershipRole.TENANT_ADMIN
    ) {
      return ['*']
    }
    const rows = await this.prisma.workTeamMember.findMany({
      where: { userId: user.sub, team: { tenantId } },
      select: { team: { select: { permissions: true } } },
    })
    return [
      ...new Set(
        rows.flatMap((row) => sanitizePermissionKeys(row.team.permissions)),
      ),
    ]
  }
}

function mapAiChatError(
  err: unknown,
  locale: AppLocale,
): { code: SafeErrorCode; message: string; details: string } {
  const httpErr = err as {
    status?: number
    response?: { code?: string; message?: string | string[] }
    message?: string
    code?: string
  }
  const rawCode = String(
    httpErr.response?.code || httpErr.code || '',
  ).toUpperCase()
  const rawMsg =
    typeof httpErr.response?.message === 'string'
      ? httpErr.response.message
      : httpErr.message || ''

  let code: SafeErrorCode = 'AI_UNAVAILABLE'
  if (rawCode === 'AI_QUOTA_EXCEEDED' || /quota|limit/i.test(rawMsg)) {
    code = 'AI_QUOTA_EXCEEDED'
  } else if (rawCode === 'AI_ACCESS_DENIED' || httpErr.status === 403) {
    code = 'AI_ACCESS_DENIED'
  } else if (rawCode === 'AI_DISABLED' || /disabled|coming soon/i.test(rawMsg)) {
    code = 'AI_DISABLED'
  } else if (/timeout|ETIMEDOUT|AbortError/i.test(rawMsg + rawCode)) {
    code = 'AI_PROVIDER_TIMEOUT'
  } else if (
    /unavailable|ECONNREFUSED|ENOTFOUND|provider/i.test(rawMsg + rawCode)
  ) {
    code = 'AI_PROVIDER_UNAVAILABLE'
  }

  return {
    code,
    message: safeMessage(code, locale),
    details: `${rawCode || 'ERR'} ${rawMsg}`.slice(0, 2000),
  }
}
