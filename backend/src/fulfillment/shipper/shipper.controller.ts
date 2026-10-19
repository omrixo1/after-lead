import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../../auth/token-audience'
import { RequireAudience } from '../../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../../common/guards/tenant-role.guard'
import { TenantContextService } from '../../common/tenant/tenant-context.service'
import { PrismaService } from '../../prisma/prisma.service'
import { ShipperService } from './shipper.service'

type Authed = Request & { user: JwtPayloadUser }
const MANAGERS = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN] as const

@Controller('fulfillment/shipper')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
@TenantRoles(...MANAGERS)
export class ShipperController {
  constructor(
    private readonly shipper: ShipperService,
    private readonly tenants: TenantContextService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('test')
  test(@Body() body: { apiKey: string }) {
    return this.shipper.testKey(body.apiKey ?? '')
  }

  @Post('connect')
  async connect(@Body() body: { apiKey: string }, @Req() req: Authed) {
    return this.shipper.connect({ tenantId: await this.tenants.resolveTenantId(req.user), apiKey: body.apiKey ?? '' })
  }

  @Post('disconnect')
  async disconnect(@Req() req: Authed) {
    return this.shipper.disconnect(await this.tenants.resolveTenantId(req.user))
  }

  @Get('account')
  async account(@Req() req: Authed) {
    const tenantId = await this.tenants.resolveTenantId(req.user)
    const row = await this.prisma.fulfillmentAccount.findFirst({
      where: { tenantId, provider: 'shipper' },
      include: { warehouse: { select: { id: true, name: true } } },
    })
    if (!row) return { connected: false }
    return {
      connected: row.status === 'CONNECTED',
      status: row.status,
      orgName: row.orgName,
      warehouse: row.warehouse,
      autoSend: row.autoSend,
      preferWhenStock: row.preferWhenStock,
      lastProductSyncAt: row.lastProductSyncAt,
      lastStockSyncAt: row.lastStockSyncAt,
    }
  }

  @Patch('settings')
  async settings(
    @Req() req: Authed,
    @Body() body: { autoSend?: boolean; preferWhenStock?: boolean },
  ) {
    const tenantId = await this.tenants.resolveTenantId(req.user)
    return this.prisma.fulfillmentAccount.update({
      where: { tenantId_provider: { tenantId, provider: 'shipper' } },
      data: {
        ...(body.autoSend != null ? { autoSend: body.autoSend } : {}),
        ...(body.preferWhenStock != null ? { preferWhenStock: body.preferWhenStock } : {}),
      },
      select: { autoSend: true, preferWhenStock: true },
    })
  }

  @Post('sync')
  async sync(@Req() req: Authed) {
    const tenantId = await this.tenants.resolveTenantId(req.user)
    const account = await this.prisma.fulfillmentAccount.findFirstOrThrow({
      where: { tenantId, provider: 'shipper', status: 'CONNECTED' },
    })
    await this.shipper.syncProducts(account.id)
    return { ok: true }
  }

  @Get('divisions')
  async divisions(@Req() req: Authed) {
    return this.shipper.divisions(await this.tenants.resolveTenantId(req.user))
  }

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

  @Post('unmapped/:id/link')
  async link(@Req() req: Authed, @Param('id') id: string, @Body() body: { variantId: string }) {
    const tenantId = await this.tenants.resolveTenantId(req.user)
    const row = await this.prisma.fulfillmentProductMapping.findFirst({
      where: { id, account: { tenantId, provider: 'shipper' } },
    })
    if (!row) return { ok: false }
    await this.prisma.fulfillmentProductMapping.update({
      where: { id },
      data: { variantId: body.variantId },
    })
    await this.shipper.syncStock(row.accountId)
    return { ok: true }
  }

  @Post('orders/send')
  async send(@Req() req: Authed, @Body() body: { orderIds: string[] }) {
    return this.shipper.sendOrders({
      tenantId: await this.tenants.resolveTenantId(req.user),
      orderIds: body.orderIds ?? [],
      actorUserId: req.user.sub,
    })
  }

  @Post('orders/:id/cancel')
  async cancel(@Req() req: Authed, @Param('id') id: string) {
    return this.shipper.cancel({
      tenantId: await this.tenants.resolveTenantId(req.user),
      orderId: id,
      actorUserId: req.user.sub,
    })
  }
}
