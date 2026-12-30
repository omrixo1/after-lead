import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common'
import { OwnerOnly } from '../common/decorators/owner-only.decorator'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { AuditActorType, AuditResult, MembershipRole } from '@prisma/client'
import type { Request, Response } from 'express'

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
import { ActivityLogService } from './activity-log.service'
import { LogsActivity, SkipActivityLog } from './logs-activity.decorator'

type AuthedRequest = Request & { user: JwtPayloadUser }

const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const
const MANAGERS = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN] as const

@Controller('activity')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
@TenantRoles(...ALL)
export class ActivityController {
  constructor(
    private readonly activity: ActivityLogService,
    private readonly tenantContext: TenantContextService,
    private readonly prisma: PrismaService,
    @Optional() private readonly stores?: StoreAccessService,
  ) {}

  private async scope(req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const role = req.user.membershipRole ?? MembershipRole.AGENT
    const perms = Array.isArray(req.user.permissions) ? req.user.permissions : []
    const scope = this.activity.resolveViewerScope({
      role,
      userId: req.user.sub,
      permissions: perms,
    })
    const storeScope = this.stores ? await this.stores.scopeForRequest(req.user, tenantId) : { all: true as const }
    const allowedBoutiqueIds = storeScope.all ? undefined : storeScope.boutiqueIds
    return { tenantId, role, scope, allowedBoutiqueIds }
  }

  @TenantRoles(...MANAGERS)
  @OwnerOnly('activity retention')
  @Get('settings/retention')
  async getRetention(@Req() req: AuthedRequest) {
    if (req.user.membershipRole !== MembershipRole.OWNER) {
      throw new ForbiddenException('Réservé au propriétaire')
    }
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const t = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { activityLogRetentionMonths: true },
    })
    return { activityLogRetentionMonths: t?.activityLogRetentionMonths ?? 24 }
  }

  @TenantRoles(MembershipRole.OWNER)
  @LogsActivity()
  @OwnerOnly('activity retention')
  @Patch('settings/retention')
  async patchRetention(
    @Req() req: AuthedRequest,
    @Body() body: { activityLogRetentionMonths?: number },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const months = Number(body.activityLogRetentionMonths)
    if (!Number.isFinite(months) || months < 1 || months > 120) {
      throw new ForbiddenException('Rétention invalide (1–120 mois)')
    }
    const before = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { activityLogRetentionMonths: true },
    })
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.tenant.update({
        where: { id: tenantId },
        data: { activityLogRetentionMonths: months },
        select: { activityLogRetentionMonths: true },
      })
      await this.activity.append(tx, {
        tenantId,
        action: 'settings.activity.retention_updated',
        actorUserId: req.user.sub,
        actorType: AuditActorType.USER,
        category: 'settings',
        changes: {
          activityLogRetentionMonths: {
            before: before?.activityLogRetentionMonths ?? 24,
            after: months,
          },
        },
        summaryKey: 'activity.action.settings.activity.retention_updated',
        summaryParams: { months },
      })
      return row
    })
  }

  @TenantRoles(...MANAGERS)
  @SkipActivityLog()
  @RequirePermission('settings.activity')
  @Post('verify-chain')
  async verifyChain(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.activity.verifyChain(tenantId)
  }

  @LogsActivity()
  @RequirePermission('settings.activity')
  @Post('export')
  async export(
    @Req() req: AuthedRequest,
    @Res() res: Response,
    @Body()
    body: {
      q?: string
      from?: string
      to?: string
      actorIds?: string[]
      categories?: string[]
      actions?: string[]
      result?: AuditResult
      entityType?: string
      entityId?: string
    },
  ) {
    const { tenantId, scope, allowedBoutiqueIds } = await this.scope(req)
    const { csv, count } = await this.activity.exportCsv(
      tenantId,
      {
        ...body,
        onlyActorUserId: scope.onlyActorUserId,
        hideFinance: scope.hideFinance,
        allowedBoutiqueIds,
        revealPii: false,
        take: 5000,
      },
      req.user.sub,
    )
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="activity-${count}.csv"`,
    )
    return res.send(csv)
  }

  @RequirePermission('settings.activity')
  @Get()
  async list(
    @Req() req: AuthedRequest,
    @Query('cursor') cursor?: string,
    @Query('take') take?: string,
    @Query('page') page?: string,
    @Query('q') q?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('actorIds') actorIds?: string,
    @Query('actorTypes') actorTypes?: string,
    @Query('categories') categories?: string,
    @Query('actions') actions?: string,
    @Query('result') result?: string,
    @Query('entityType') entityType?: string,
    @Query('entityId') entityId?: string,
    @Query('correlationId') correlationId?: string,
    @Query('requestId') requestId?: string,
  ) {
    const { tenantId, scope, allowedBoutiqueIds } = await this.scope(req)
    const pageNum = page ? Math.max(1, Number(page) || 1) : undefined
    return this.activity.list(tenantId, {
      // Pagination solide (page) prioritaire ; sinon cursor « charger plus ».
      cursor: pageNum != null ? null : cursor || null,
      page: pageNum ?? (cursor ? undefined : 1),
      take: take ? Number(take) : 50,
      q,
      from,
      to,
      actorIds: actorIds ? actorIds.split(',').filter(Boolean) : undefined,
      actorTypes: actorTypes
        ? (actorTypes.split(',') as AuditActorType[])
        : undefined,
      categories: categories ? categories.split(',').filter(Boolean) : undefined,
      actions: actions ? actions.split(',').filter(Boolean) : undefined,
      result: result === 'SUCCESS' || result === 'FAILURE' ? (result as AuditResult) : undefined,
      entityType,
      entityId,
      correlationId,
      requestId,
      onlyActorUserId: scope.onlyActorUserId,
      hideFinance: scope.hideFinance,
      allowedBoutiqueIds,
      revealPii: scope.revealPii,
    })
  }

  @RequirePermission('settings.activity')
  @Get(':id')
  async get(@Req() req: AuthedRequest, @Param('id') id: string) {
    const { tenantId, scope, allowedBoutiqueIds } = await this.scope(req)
    return this.activity.get(tenantId, id, {
      revealPii: scope.revealPii,
      hideFinance: scope.hideFinance,
      onlyActorUserId: scope.onlyActorUserId,
      allowedBoutiqueIds,
    })
  }
}
