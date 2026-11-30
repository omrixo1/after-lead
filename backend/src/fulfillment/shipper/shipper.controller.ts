import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common'
import { MembershipRole, OrderStatus } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../../auth/token-audience'
import { RequireAudience } from '../../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../../common/decorators/tenant-roles.decorator'
import { RequirePermission } from '../../common/decorators/require-permission.decorator'
import { TenantRoleGuard } from '../../common/guards/tenant-role.guard'
import { TenantContextService } from '../../common/tenant/tenant-context.service'
import { parseExpectedStatusMap, partitionByExpectedStatus } from '../../orders/expected-status'
import { PrismaService } from '../../prisma/prisma.service'
import { isShipperFulfillmentEnabled } from '../../common/feature-flags'
import { PatchShipperSettingsDto } from './dto/patch-shipper-settings.dto'
import { ShipperProductLinkService } from './shipper-product-links.service'
import { ShipperService } from './shipper.service'

type Authed = Request & { user: JwtPayloadUser }
const MANAGERS = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN] as const

@Controller('fulfillment/shipper')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT, MembershipRole.COURIER)
export class ShipperController {
  constructor(
    private readonly shipper: ShipperService,
    private readonly productLinks: ShipperProductLinkService,
    private readonly tenants: TenantContextService,
    private readonly prisma: PrismaService,
  ) {}

  @RequirePermission('delivery.manage')
  @Post('test')
  test(@Body() body: { apiKey: string }) {
    return this.shipper.testKey(body.apiKey ?? '')
  }

  @RequirePermission('delivery.manage')
  @Post('connect')
  async connect(@Body() body: { apiKey: string }, @Req() req: Authed) {
    return this.shipper.connect({ tenantId: await this.tenants.resolveTenantId(req.user), apiKey: body.apiKey ?? '' })
  }

  @RequirePermission('delivery.manage')
  @Post('disconnect')
  async disconnect(@Req() req: Authed) {
    return this.shipper.disconnect(await this.tenants.resolveTenantId(req.user))
  }

  @RequirePermission('delivery.view')
  @Get('account')
  async account(@Req() req: Authed) {
    const tenantId = await this.tenants.resolveTenantId(req.user)
    const row = await this.prisma.fulfillmentAccount.findFirst({
      where: { tenantId, provider: 'shipper' },
      include: { warehouse: { select: { id: true, name: true } }, tenant: { select: { name: true } } },
    })
    if (!row) return { connected: false, fulfillmentAvailable: isShipperFulfillmentEnabled() }
    const carrier = await this.prisma.carrierAccount.findFirst({
      where: { tenantId, carrierKey: 'shipper' },
      orderBy: { createdAt: 'asc' },
      select: { id: true, active: true, isDefault: true },
    })
    return {
      /** FEATURE_SHIPPER_FULFILLMENT: the 3PL mode can only be chosen when this is on. */
      fulfillmentAvailable: isShipperFulfillmentEnabled(),
      /** The CarrierAccount that makes Shipper a choice in « Transporteur par défaut », orders, labels, Expédier. */
      carrierAccount: carrier ? { id: carrier.id, active: carrier.active, isDefault: carrier.isDefault } : null,
      /** « Colis After Lead » (AL-PARCEL) known in the Shipper catalog; checked live on connect / Réessayer. */
      deliveryProductStatus: row.deliveryProductExternalId ? 'ok' : 'missing',
      connected: row.status === 'CONNECTED',
      accountId: row.id,
      status: row.status,
      orgName: row.orgName,
      warehouse: row.warehouse,
      preferWhenStock: row.preferWhenStock,
      serviceMode: row.serviceMode,
      confirmationBy: row.confirmationBy,
      sendTrigger: row.sendTrigger,
      sendStageId: row.sendStageId,
      autoFulfill: row.autoFulfill,
      storeName: row.storeName,
      deliveryProductExternalId: row.deliveryProductExternalId,
      genericParcel: row.genericParcel,
      defaultStoreName: row.tenant.name,
      lastProductSyncAt: row.lastProductSyncAt,
      lastStockSyncAt: row.lastStockSyncAt,
    }
  }

  @RequirePermission('delivery.manage')
  @Patch('settings')
  async settings(@Req() req: Authed, @Body() body: PatchShipperSettingsDto) {
    return this.shipper.updateSettings(await this.tenants.resolveTenantId(req.user), body)
  }

  @RequirePermission('delivery.manage')
  @Post('sync')
  async sync(@Req() req: Authed) {
    const tenantId = await this.tenants.resolveTenantId(req.user)
    const account = await this.prisma.fulfillmentAccount.findFirstOrThrow({
      where: { tenantId, provider: 'shipper', status: 'CONNECTED' },
    })
    if (account.serviceMode === 'DELIVERY_ONLY') {
      // Delivery only: read the Shipper catalog and link the variants by SKU; refresh the delivery zones too.
      // « Colis After Lead » is only looked for when the generic parcel is on.
      const products = await this.shipper.syncProducts(account.id)
      await this.shipper.refreshDivisions(account.id)
      const deliveryProduct = account.genericParcel ? await this.shipper.checkDeliveryProduct(account.id) : undefined
      return { ok: true, products, ...(deliveryProduct ? { deliveryProduct } : {}) }
    }
    const products = await this.shipper.syncProducts(account.id)
    return { ok: true, products }
  }

  /** Settings table: each After Lead variant and whether it is linked to a product created on Shipper. */
  @RequirePermission('delivery.view')
  @Get('product-links')
  async productLinkTable(
    @Req() req: Authed,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
  ) {
    return this.productLinks.table(await this.tenants.resolveTenantId(req.user), {
      search,
      status,
      page: page ? Number(page) : undefined,
    })
  }

  /** The Shipper catalog (as of the last sync) for the manual-link dropdown. */
  @RequirePermission('delivery.view')
  @Get('product-links/options')
  async productLinkOptions(@Req() req: Authed) {
    return this.productLinks.options(await this.tenants.resolveTenantId(req.user))
  }

  /** Manual link (exception to the SKU match); mappingId null removes the link. */
  @RequirePermission('delivery.manage')
  @Post('product-links/:variantId')
  async setProductLink(
    @Req() req: Authed,
    @Param('variantId') variantId: string,
    @Body() body: { mappingId?: string | null },
  ) {
    return this.productLinks.link(await this.tenants.resolveTenantId(req.user), variantId, body.mappingId ?? null)
  }

  @RequirePermission('delivery.manage')
  @Post('sync-delivery-product')
  async syncDeliveryProduct(@Req() req: Authed) {
    const tenantId = await this.tenants.resolveTenantId(req.user)
    const account = await this.prisma.fulfillmentAccount.findFirstOrThrow({
      where: { tenantId, provider: 'shipper', status: 'CONNECTED' },
    })
    const deliveryProductExternalId = await this.shipper.ensureDeliveryProduct(account.id)
    return { ok: true as const, deliveryProductExternalId }
  }

  @RequirePermission('delivery.view')
  @Get('divisions')
  async divisions(@Req() req: Authed) {
    return this.shipper.divisions(await this.tenants.resolveTenantId(req.user))
  }

  @RequirePermission('delivery.view', 'products.view')
  @Get('unmapped')
  async unmapped(@Req() req: Authed) {
    const tenantId = await this.tenants.resolveTenantId(req.user)
    const account = await this.prisma.fulfillmentAccount.findFirst({
      where: { tenantId, provider: 'shipper', status: 'CONNECTED' },
    })
    if (!account) return { items: [] }
    const items = await this.prisma.fulfillmentProductMapping.findMany({
      where: { accountId: account.id, active: true, variantId: null },
      orderBy: { name: 'asc' },
    })
    return { items }
  }

  @RequirePermission('delivery.manage', 'products.manage')
  @Post('unmapped/:id/link')
  async link(@Req() req: Authed, @Param('id') id: string, @Body() body: { variantId: string }) {
    const tenantId = await this.tenants.resolveTenantId(req.user)
    const row = await this.prisma.fulfillmentProductMapping.findFirst({
      where: { id, account: { tenantId, provider: 'shipper' } },
    })
    if (!row) return { ok: false }
    await this.prisma.fulfillmentProductMapping.update({
      where: { id },
      data: { variantId: body.variantId, manualLink: true },
    })
    await this.shipper.syncStock(row.accountId)
    return { ok: true }
  }

  @RequirePermission('delivery.manage', 'orders.manage')
  @Post('orders/send')
  async send(
    @Req() req: Authed,
    @Body() body: { orderIds: string[]; expectedStatus?: Record<string, OrderStatus> },
  ) {
    const tenantId = await this.tenants.resolveTenantId(req.user)
    const { eligible, skipped } = await partitionByExpectedStatus(
      this.prisma,
      tenantId,
      body.orderIds ?? [],
      parseExpectedStatusMap(body.expectedStatus),
    )
    const result = eligible.length
      ? await this.shipper.sendOrders({ tenantId, orderIds: eligible, actorUserId: req.user.sub })
      : { results: [] }
    return { ...result, skipped }
  }

  @RequirePermission('delivery.manage', 'orders.manage')
  @Post('orders/:id/cancel')
  async cancel(@Req() req: Authed, @Param('id') id: string) {
    return this.shipper.cancel({
      tenantId: await this.tenants.resolveTenantId(req.user),
      orderId: id,
      actorUserId: req.user.sub,
    })
  }
}
