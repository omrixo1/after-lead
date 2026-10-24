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
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { PrismaService } from '../prisma/prisma.service'
import { sanitizePermissionKeys } from '../team/permissions'
import { AiChatService } from './ai-chat.service'
import { AiConversationService } from './ai-conversation.service'
import { AiPlatformConfigService } from './ai-platform-config.service'
import { AiQuotaService } from './ai-quota.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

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
    private readonly prisma: PrismaService,
  ) {}

  /** Statut IA public (features activées / bientôt disponible). */
  @Get('status')
  @TenantRoles(...ALL)
  async getStatus(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.platformConfig.getPublicStatus(tenantId)
  }

  @Get('quota')
  @TenantRoles(...ALL)
  async getQuota(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.quota.snapshot(tenantId, req.user.sub)
  }

  /** Usage quotidien de l’équipe — OWNER / TENANT_ADMIN (lecture seule). */
  @Get('team-usage')
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN)
  async teamUsage(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.quota.teamUsage(tenantId)
  }

  @Get('conversations')
  @TenantRoles(...ALL)
  async listConversations(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.conversations.list(tenantId, req.user.sub)
  }

  @Post('conversations')
  @TenantRoles(...ALL)
  async createConversation(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.conversations.create(tenantId, req.user.sub)
  }

  @Get('conversations/:id')
  @TenantRoles(...ALL)
  async getConversation(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.conversations.get(tenantId, req.user.sub, id)
  }

  @Patch('conversations/:id')
  @TenantRoles(...ALL)
  async rename(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: RenameDto,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.conversations.rename(tenantId, req.user.sub, id, body.title)
  }

  @Delete('conversations/:id')
  @TenantRoles(...ALL)
  async remove(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.conversations.remove(tenantId, req.user.sub, id)
  }

  @Patch('messages/:id/feedback')
  @TenantRoles(...ALL)
  async feedback(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: FeedbackDto,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.conversations.setFeedback(
      tenantId,
      req.user.sub,
      id,
      body.feedback,
    )
  }

  /** Mentions @ : commandes, produits, clients, transporteurs, agents. */
  @Get('mentions')
  @TenantRoles(...ALL)
  async mentions(
    @Req() req: AuthedRequest,
    @Query('q') qRaw?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const q = (qRaw ?? '').trim()
    if (q.length < 1) return { items: [] }
    const role = req.user.membershipRole
    const orderWhere: Prisma.OrderWhereInput = {
      tenantId,
      OR: [
        { externalNumber: { contains: q, mode: 'insensitive' } },
        { customerName: { contains: q, mode: 'insensitive' } },
        { customerPhone: { contains: q.replace(/\D/g, '') } },
      ],
    }
    if (role === MembershipRole.AGENT) {
      orderWhere.assignedUserId = req.user.sub
    }

    const [orders, products, carriers, members] = await Promise.all([
      this.prisma.order.findMany({
        where: orderWhere,
        take: 6,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          externalNumber: true,
          customerName: true,
          customerPhone: true,
        },
      }),
      this.prisma.product.findMany({
        where: {
          tenantId,
          title: { contains: q, mode: 'insensitive' },
        },
        take: 6,
        select: { id: true, title: true },
      }),
      this.prisma.carrierAccount.findMany({
        where: {
          tenantId,
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { carrierKey: { contains: q, mode: 'insensitive' } },
          ],
        },
        take: 4,
        select: { id: true, name: true, carrierKey: true },
      }),
      role === MembershipRole.OWNER || role === MembershipRole.TENANT_ADMIN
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
        : Promise.resolve([]),
    ])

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
      ...orders
        .filter((o) => o.customerPhone)
        .slice(0, 4)
        .map((o) => ({
          type: 'customer' as const,
          id: o.id,
          label: o.customerName,
          subtitle: `***${o.customerPhone.replace(/\D/g, '').slice(-4)}`,
        })),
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

  @Post('chat')
  @TenantRoles(...ALL)
  async chat(
    @Req() req: AuthedRequest,
    @Res() res: Response,
    @Body() body: ChatDto,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const permissions = await this.resolvePermissions(req.user, tenantId)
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
      // Resolve fullName from DB if not on JWT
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
      const httpErr = err as { status?: number; response?: { code?: string; message?: string }; message?: string }
      write({
        type: 'error',
        code: httpErr.response?.code,
        message:
          httpErr.response?.message ||
          httpErr.message ||
          'Erreur assistant IA',
      })
    } finally {
      if (!res.writableEnded) res.end()
    }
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
