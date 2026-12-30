import { Body, Controller, Get, Param, Put, Query, Req, UseGuards } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { OffersService } from './offers.service'
import { WmsPrepackService } from './wms-prepack.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

const ROLES = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const
const READ = ['products.view', 'confirmation.act', 'orders.edit', 'settings.company'] as const
const MANAGE = ['products.kits', 'products.edit', 'settings.company'] as const

/** Offres de quantité (1 / 2 / 3 unités à prix fixe) : défauts de l'espace + surcharges par produit. */
@Controller('offers')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
@TenantRoles(...ROLES)
export class OffersController {
  constructor(
    private readonly offers: OffersService,
    private readonly prepack: WmsPrepackService,
    private readonly tenantContext: TenantContextService,
  ) {}

  @RequirePermission(...READ)
  @Get('defaults')
  async defaults(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return { items: await this.offers.getDefaults(tenantId) }
  }

  @RequirePermission(...MANAGE)
  @Put('defaults')
  async setDefaults(
    @Req() req: AuthedRequest,
    @Body() body: { items?: Array<{ units: number; discountPct: number }> },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const items = await this.offers.setDefaults(tenantId, Array.isArray(body?.items) ? body.items : [])
    // Every product carries the workspace default offers: their bag formats follow (added, or archived when removed).
    this.prepack.syncAllFormatsInBackground(tenantId, req.user.sub)
    return { items }
  }

  /** Offer specs of variants (price / % per size, source). Prices are computed client-side on the line's unit price. */
  @RequirePermission(...READ)
  @Get('variants')
  async variants(@Req() req: AuthedRequest, @Query('variantIds') variantIds?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = (variantIds ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 100)
    return { items: [...(await this.offers.specsFor(tenantId, ids)).values()] }
  }

  /** Stock side of the offers (free units, ready bag sizes): used to grey out / mark offer chips. */
  @RequirePermission(...READ)
  @Get('availability')
  async availability(@Req() req: AuthedRequest, @Query('variantIds') variantIds?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = (variantIds ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 100)
    return { items: [...(await this.offers.availabilityFor(tenantId, ids)).values()] }
  }

  /** The whole active catalogue (« Tous les produits » of « + Ajouter »): one row per variant with offers and stock. */
  @RequirePermission(...READ)
  @Get('catalog')
  async catalog(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.offers.catalogFor(tenantId)
  }

  /** Cross-sell products for « + Ajouter » (admin's « Produits suggérés », else top 3 sellers of the last 30 days). */
  @RequirePermission(...READ)
  @Get('suggestions')
  async suggestions(@Req() req: AuthedRequest, @Query('productIds') productIds?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = (productIds ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 50)
    return this.offers.suggestionsFor(tenantId, ids)
  }

  /** Packs detected in past Shopify orders of a product (suggestions only: nothing is created). */
  @RequirePermission(...MANAGE)
  @Get('detected')
  async detected(@Req() req: AuthedRequest, @Query('productId') productId?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const id = (productId ?? '').trim()
    return { items: id ? await this.offers.detectedFor(tenantId, id) : [] }
  }

  @RequirePermission(...MANAGE)
  @Put('variants/:variantId')
  async setVariant(
    @Req() req: AuthedRequest,
    @Param('variantId') variantId: string,
    @Body()
    body: { offers?: Array<{ units: number; price?: number | null; discountPct?: number | null; reset?: boolean }> },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const view = await this.offers.setVariantOffers(tenantId, variantId, Array.isArray(body?.offers) ? body.offers : [])
    // The bag formats follow the offers: add / change / remove an offer → formats synced (removed = archived).
    await this.prepack.syncFormats(tenantId, [variantId], req.user.sub, { replan: true })
    return view
  }
}
