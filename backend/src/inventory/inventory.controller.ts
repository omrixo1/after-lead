import {
  BadRequestException,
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
import { MembershipRole, ProductStatus } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { ConnectionsService } from '../apps/core/connections.service'
import { ProductsService } from './products.service'
import { ShopifyCatalogSyncService } from './shopify-catalog-sync.service'
import { StockService } from './stock.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const
const MANAGE = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN] as const

@Controller('inventory')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
export class InventoryController {
  constructor(
    private readonly products: ProductsService,
    private readonly stock: StockService,
    private readonly shopifyCatalog: ShopifyCatalogSyncService,
    private readonly connections: ConnectionsService,
    private readonly tenantContext: TenantContextService,
  ) {}

  @Get('products')
  @TenantRoles(...ALL)
  async listProducts(
    @Req() req: AuthedRequest,
    @Query('q') q?: string,
    @Query('lowStock') lowStock?: string,
    @Query('outOfStock') outOfStock?: string,
    @Query('unmapped') unmapped?: string,
    @Query('connectionId') connectionId?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.products.list({
      tenantId,
      q,
      lowStock: lowStock === '1' || lowStock === 'true',
      outOfStock: outOfStock === '1' || outOfStock === 'true',
      unmapped: unmapped === '1' || unmapped === 'true',
      connectionId,
      status: status === 'ARCHIVED' ? ProductStatus.ARCHIVED : ProductStatus.ACTIVE,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    })
  }

  @Get('products/:id')
  @TenantRoles(...ALL)
  async getProduct(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.products.getOne(tenantId, id)
  }

  @Get('variants/search')
  @TenantRoles(...ALL)
  async searchVariants(@Req() req: AuthedRequest, @Query('q') q?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!q?.trim()) return []
    return this.products.searchVariants(tenantId, q.trim())
  }

  @Get('variants/:id/movements')
  @TenantRoles(...ALL)
  async movements(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('type') type?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.products.listMovements(tenantId, id, type)
  }

  @Patch('variants/:id/reorder-point')
  @TenantRoles(...MANAGE)
  async reorderPoint(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { reorderPoint: number },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (body?.reorderPoint == null || body.reorderPoint < 0) {
      throw new BadRequestException('reorderPoint invalide')
    }
    return this.products.setReorderPoint(tenantId, id, Math.floor(body.reorderPoint))
  }

  @Get('unmapped')
  @TenantRoles(...ALL)
  async unmapped(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.products.listUnmapped(tenantId)
  }

  @Post('mappings/:id/link')
  @TenantRoles(...MANAGE)
  async linkMapping(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { variantId: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!body?.variantId) throw new BadRequestException('variantId requis')
    return this.products.mapToVariant({
      tenantId,
      mappingId: id,
      variantId: body.variantId,
      role: req.user.membershipRole as MembershipRole,
    })
  }

  @Post('receive')
  @TenantRoles(...MANAGE)
  async receive(
    @Req() req: AuthedRequest,
    @Body() body: { lines: Array<{ variantId: string; qty: number }>; reason?: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!body?.lines?.length) throw new BadRequestException('lines requis')
    await this.stock.receive({
      tenantId,
      lines: body.lines,
      reason: body.reason,
      actorUserId: req.user.sub,
      type: 'RECEIVE',
    })
    return { ok: true }
  }

  @Post('adjust')
  @TenantRoles(...MANAGE)
  async adjust(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      lines: Array<{ variantId: string; qty: number }>
      reason: string
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!body?.reason?.trim()) throw new BadRequestException('Motif requis')
    if (!body?.lines?.length) throw new BadRequestException('lines requis')
    await this.stock.receive({
      tenantId,
      lines: body.lines,
      reason: body.reason.trim(),
      actorUserId: req.user.sub,
      type: 'ADJUST',
    })
    return { ok: true }
  }

  @Get('settings')
  @TenantRoles(...ALL)
  async settings(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.stock.getSettings(tenantId)
  }

  @Patch('settings')
  @TenantRoles(...MANAGE)
  async patchSettings(
    @Req() req: AuthedRequest,
    @Body()
    body: Partial<{
      sellWithoutStock: boolean
      allowConfirmUnmapped: boolean
      pushStockToShopify: boolean
    }>,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.stock.patchSettings(tenantId, body)
  }

  @Post('catalog/sync/:connectionId')
  @TenantRoles(...MANAGE)
  async syncCatalog(
    @Req() req: AuthedRequest,
    @Param('connectionId') connectionId: string,
    @Body() body?: { importShopifyStock?: boolean },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const conn = await this.connections.getOwned(tenantId, connectionId)
    if (conn.provider !== 'shopify') throw new BadRequestException('Sync catalogue Shopify uniquement')
    return this.shopifyCatalog.importConnection(conn, {
      importShopifyStock: Boolean(body?.importShopifyStock),
    })
  }

  @Get('stock/levels')
  @TenantRoles(...ALL)
  async levels(@Req() req: AuthedRequest, @Query('variantIds') variantIds?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = (variantIds ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const map = await this.stock.levelsForVariants(tenantId, ids)
    return Object.fromEntries(map)
  }
}
