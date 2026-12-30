import { Body, Controller, Get, Put, Req, UseGuards } from '@nestjs/common'
import { MembershipRole, OrderStatus } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import {
  CarrierStageMappingService,
  CARRIER_MAPPABLE_STATUSES,
} from './carrier-stage-mapping.service'

type Authed = Request & { user: JwtPayloadUser }

type SetMappingDto = {
  accountId?: string | null
  globalStatus: OrderStatus
  rawStatus?: string | null
  stageId: string | null
}

/** Correspondance statut transporteur → étape marchande (par compte + défaut toutes sociétés). */
@Controller('fulfillment/carrier-stage-mappings')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
export class CarrierStageMappingController {
  constructor(
    private readonly mappings: CarrierStageMappingService,
    private readonly tenants: TenantContextService,
  ) {}

  @Get()
  @RequirePermission('shipping.view', 'settings.shipping')
  async list(@Req() req: Authed) {
    const tenantId = await this.tenants.resolveTenantId(req.user)
    const data = await this.mappings.listForTenant(tenantId)
    return { ...data, statuses: CARRIER_MAPPABLE_STATUSES }
  }

  @Put()
  @RequirePermission('shipping.view')
  async set(@Req() req: Authed, @Body() body: SetMappingDto) {
    const tenantId = await this.tenants.resolveTenantId(req.user)
    return this.mappings.setMapping(tenantId, {
      accountId: body.accountId ?? null,
      globalStatus: body.globalStatus,
      rawStatus: body.rawStatus ?? null,
      stageId: body.stageId ?? null,
    })
  }
}
