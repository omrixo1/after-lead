import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { AuditService } from '../audit/audit.service'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { CreateSectionVariantDto } from './dto/create-section-variant.dto'
import { StorefrontSectionVariantsService } from './section-variants.service'

@Controller('storefront')
@UseGuards(JwtAuthGuard)
export class StorefrontSectionVariantsController {
  constructor(
    private readonly variants: StorefrontSectionVariantsService,
    private readonly audit: AuditService,
  ) {}

  @Get('section-variants')
  listVariants(
    @Query('type') sectionType: string,
    @Query('tenantId') tenantIdHint: string | undefined,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.variants.listForType(tenantId, sectionType)
  }

  @Post('section-variants')
  async createVariant(
    @Body() body: CreateSectionVariantDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user)
    const variant = await this.variants.create(tenantId, body)
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: 'storefront.section_variant.create',
      description: `Variante section « ${variant.label} » (${variant.sectionType})`,
      method: 'POST',
      path: '/storefront/section-variants',
      entityType: 'StorefrontSectionVariant',
      entityId: variant.id,
      metadata: { sectionType: variant.sectionType },
    })
    return variant
  }

  @Delete('section-variants/:id')
  async deleteVariant(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user)
    await this.variants.delete(tenantId, id)
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: 'storefront.section_variant.delete',
      description: `Suppression variante section ${id}`,
      method: 'DELETE',
      path: `/storefront/section-variants/${id}`,
      entityType: 'StorefrontSectionVariant',
      entityId: id,
    })
  }
}
