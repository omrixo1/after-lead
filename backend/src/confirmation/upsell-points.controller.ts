import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { MembershipRole, UpsellPointsMethod, UpsellValidateOn } from '@prisma/client'
import type { Request } from 'express'
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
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
import { UpsellPointsService } from './upsell-points.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

const ALL = [
  MembershipRole.OWNER,
  MembershipRole.TENANT_ADMIN,
  MembershipRole.AGENT,
] as const

const MANAGERS = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN] as const

class QuantityLevelDto {
  @IsInt() @Min(1) units!: number
  @IsNumber() @Min(0) points!: number
}

class QuantityOverrideDto {
  @IsString() productId!: string
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuantityLevelDto)
  levels!: QuantityLevelDto[]
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber()
  @Min(0)
  extraUnitPoints?: number | null
}

class PublishRulesDto {
  @IsOptional() @IsBoolean() enabled?: boolean
  @IsOptional() @IsEnum(UpsellPointsMethod) method?: UpsellPointsMethod
  @IsOptional() @IsNumber() @Min(0) pointsPerTndAdded?: number
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuantityLevelDto)
  quantityLevelPoints?: QuantityLevelDto[]
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber()
  @Min(0)
  extraUnitPoints?: number | null
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuantityOverrideDto)
  quantityProductOverrides?: QuantityOverrideDto[]
  @IsOptional() @IsInt() @Min(0) fixedPointsQuantityUpsell?: number
  @IsOptional() @IsInt() @Min(0) fixedPointsCrossSell?: number
  @IsOptional() @IsInt() @Min(0) fixedPointsUpgrade?: number
  @IsOptional() @IsArray() productBonuses?: Array<{
    productId?: string
    variantId?: string
    sku?: string
    points: number
  }>
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(1)
  dailyCap?: number | null
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(1)
  monthlyCap?: number | null
  @IsOptional() @IsNumber() @Min(0) tndPerPoint?: number
  @IsOptional() @IsEnum(UpsellValidateOn) validateOn?: UpsellValidateOn
  @IsOptional() @IsArray() @IsString({ each: true }) earningRoles?: string[]
  @IsOptional() @IsBoolean() allowManagerAdjust?: boolean
  @IsOptional() @IsString() validFrom?: string
}

class AdjustDto {
  @IsString() orderId!: string
  @IsString() agentUserId!: string
  @IsNumber() points!: number
  @IsString() @MaxLength(500) reason!: string
}

class OfferDto {
  @IsString() sourceProductId!: string
  @IsString() offerVariantId!: string
  @IsOptional() @IsString() label?: string | null
  @IsOptional() @IsInt() sortOrder?: number
  @IsOptional() @IsBoolean() active?: boolean
  @IsOptional() @IsString() kind?: 'COMPLEMENT' | 'BUNDLE_UPGRADE' | 'BIGGER_PACK' | 'FBT'
  @IsOptional() @IsString() boutiqueId?: string | null
  @IsOptional() @IsNumber() discountTnd?: number | null
  @IsOptional() @IsNumber() discountPct?: number | null
  @IsOptional() @IsBoolean() replaceLine?: boolean
  @IsOptional() @IsInt() priority?: number
  @IsOptional() @IsString() sourceVariantId?: string | null
}

class OfferEventDto {
  @IsString() orderId!: string
  @IsString() outcome!: 'PROPOSED' | 'ACCEPTED' | 'REFUSED'
  @IsOptional() @IsString() kind?: 'COMPLEMENT' | 'BUNDLE_UPGRADE' | 'BIGGER_PACK' | 'FBT'
  @IsOptional() @IsString() offerId?: string | null
  @IsOptional() @IsString() sourceVariantId?: string | null
  @IsOptional() @IsString() resultVariantId?: string | null
  @IsOptional() @IsNumber() priceBefore?: number | null
  @IsOptional() @IsNumber() priceAfter?: number | null
}

@Controller('confirmation/upsell-points')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
export class UpsellPointsController {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly points: UpsellPointsService,
  ) {}

  @RequirePermission('confirmation.points')
  @Get('me')
  @TenantRoles(...ALL)
  async me(
    @Req() req: AuthedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('status') status?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.points.myHistory(tenantId, req.user.sub, { from, to, status })
  }

  @RequirePermission('confirmation.points')
  @Get('me/summary')
  @TenantRoles(...ALL)
  async summary(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const [usage, rank] = await Promise.all([
      this.points.agentUsage(tenantId, req.user.sub),
      this.points.agentRank(tenantId, req.user.sub),
    ])
    return { ...usage, ...rank }
  }

  @RequirePermission('confirmation.points')
  @Get('preview/:orderId')
  @TenantRoles(...ALL)
  async preview(@Req() req: AuthedRequest, @Param('orderId') orderId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.points.preview(tenantId, req.user.sub, orderId)
  }

  @RequirePermission('confirmation.points')
  @Get('offers')
  @TenantRoles(...ALL)
  async offers(
    @Req() req: AuthedRequest,
    @Query('productIds') productIds?: string,
    @Query('all') all?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (all === '1' || all === 'true') {
      const role = req.user.membershipRole
      if (role !== MembershipRole.OWNER && role !== MembershipRole.TENANT_ADMIN) {
        // Agents : uniquement les offres du panier (productIds).
        const ids = (productIds ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
        return this.points.listOffers(tenantId, ids)
      }
      return this.points.listAllOffers(tenantId)
    }
    const ids = (productIds ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    return this.points.listOffers(tenantId, ids)
  }

  @RequirePermission('settings.confirmation')
  @Get('rules')
  @TenantRoles(...MANAGERS)
  async rules(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const [active, history] = await Promise.all([
      this.points.getActiveRules(tenantId),
      this.points.listRuleHistory(tenantId),
    ])
    return {
      active: this.points.serializeRules(active),
      history: history.map((h) => this.points.serializeRules(h)),
    }
  }

  @RequirePermission('settings.confirmation')
  @Post('rules')
  @TenantRoles(...MANAGERS)
  async publish(@Req() req: AuthedRequest, @Body() dto: PublishRulesDto) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const row = await this.points.publishRules(tenantId, req.user.sub, {
      ...dto,
      earningRoles: dto.earningRoles as
        | import('@prisma/client').MembershipRole[]
        | undefined,
    })
    return this.points.serializeRules(row)
  }

  @RequirePermission('confirmation.points')
  @Get('leaderboard')
  @TenantRoles(...MANAGERS)
  async leaderboard(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.points.leaderboard(tenantId)
  }

  @RequirePermission('settings.confirmation')
  @Post('adjust')
  @TenantRoles(...MANAGERS)
  async adjust(@Req() req: AuthedRequest, @Body() dto: AdjustDto) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.points.adjust({
      tenantId,
      orderId: dto.orderId,
      agentUserId: dto.agentUserId,
      actorUserId: req.user.sub,
      points: dto.points,
      reason: dto.reason,
    })
  }

  @RequirePermission('settings.confirmation')
  @Post('offers')
  @TenantRoles(...MANAGERS)
  async upsertOffer(@Req() req: AuthedRequest, @Body() dto: OfferDto) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.points.upsertOffer(tenantId, dto)
  }

  @RequirePermission('confirmation.points')
  @Get('suggestions')
  @TenantRoles(...ALL)
  async suggestions(@Req() req: AuthedRequest, @Query('orderId') orderId?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!orderId?.trim()) return { items: [] }
    return this.points.suggestionsForOrder(tenantId, orderId.trim())
  }

  @RequirePermission('confirmation.points')
  @Post('events')
  @TenantRoles(...ALL)
  async offerEvent(@Req() req: AuthedRequest, @Body() dto: OfferEventDto) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.points.recordOfferEvent(tenantId, {
      ...dto,
      agentUserId: req.user.sub,
    })
  }

  @RequirePermission('confirmation.points')
  @Get('analytics')
  @TenantRoles(...MANAGERS)
  async analytics(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.points.offerAnalytics(tenantId)
  }

  @RequirePermission('settings.confirmation')
  @Patch('offers/:id')
  @TenantRoles(...MANAGERS)
  async patchOffer(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() dto: Partial<OfferDto>,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    void id
    return this.points.upsertOffer(tenantId, {
      sourceProductId: dto.sourceProductId!,
      offerVariantId: dto.offerVariantId!,
      label: dto.label,
      sortOrder: dto.sortOrder,
      active: dto.active,
      kind: dto.kind,
      boutiqueId: dto.boutiqueId,
      discountTnd: dto.discountTnd,
      discountPct: dto.discountPct,
      replaceLine: dto.replaceLine,
      priority: dto.priority,
      sourceVariantId: dto.sourceVariantId,
    })
  }
}
