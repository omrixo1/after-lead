import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common'
import { OwnerOnly } from '../common/decorators/owner-only.decorator'

import { apiMessage } from '../common/api-text'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TOKEN_AUDIENCE_ADMIN } from '../auth/token-audience'
import { PrismaService } from '../prisma/prisma.service'
import { AppRegistry } from './core/app-registry'
import { AppsObservabilityService } from './core/apps-observability.service'
import { ConnectionsService } from './core/connections.service'
import { WebhookDiagnoseService } from './core/webhook-diagnose.service'
import { SuperAdminOrTenantsManageGuard } from './guards/super-admin-or-tenants-manage.guard'
import { ShopifyAdapter } from './providers/shopify/shopify.adapter'

/**
 * Endpoints apps réservés à la console After Lead (aud=admin).
 * Les routes marchandes restent sous /apps/*.
 */
@Controller('platform/apps')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_ADMIN)
@UseGuards(SuperAdminOrTenantsManageGuard)
export class PlatformAppsController {
  constructor(
    private readonly registry: AppRegistry,
    private readonly connections: ConnectionsService,
    private readonly prisma: PrismaService,
    private readonly observability: AppsObservabilityService,
    private readonly webhookDiagnose: WebhookDiagnoseService,
  ) {}

  @OwnerOnly('platform console')
  @Get('alerts')
  alerts() {
    return this.observability.collectAlerts()
  }

  /** Latest nightly stock consistency report per workspace (Monitoring). */
  @OwnerOnly('platform console')
  @Get('inventory-consistency')
  inventoryConsistency() {
    return this.observability.inventoryConsistencyReports()
  }

  /** Callback Shopify enregistré vs PUBLIC_API_URL (Monitoring). */
  @OwnerOnly('platform console')
  @Get('webhook-callbacks')
  webhookCallbacks() {
    return this.observability.listWebhookCallbackStatus()
  }

  /** Régions Intigo sans correspondance gouvernorat / délégation (Monitoring). */
  @OwnerOnly('platform console')
  @Get('intigo/regions/unmatched')
  async intigoUnmatchedRegions() {
    const items = await this.prisma.carrierRegion.findMany({
      where: { carrierKey: 'intigo', matchKind: { in: ['unmatched', 'fuzzy'] } },
      orderBy: [{ level: 'asc' }, { name: 'asc' }],
      take: 500,
    })
    return { items }
  }

  /** Correction manuelle d’une correspondance de région Intigo. */
  @OwnerOnly('platform console')
  @Patch('intigo/regions/:id')
  async intigoMapRegion(
    @Param('id') id: string,
    @Body() body: { matchedGov?: string | null; matchedDelegation?: string | null },
  ) {
    const row = await this.prisma.carrierRegion.update({
      where: { id },
      data: {
        matchedGov: body.matchedGov?.trim() || null,
        matchedDelegation: body.matchedDelegation?.trim() || null,
        matchKind: 'manual',
      },
    })
    return row
  }

  @OwnerOnly('platform console')
  @Get('tenants')
  async tenants() {
    return this.prisma.tenant.findMany({
      select: { id: true, name: true, slug: true },
      orderBy: { name: 'asc' },
      take: 200,
    })
  }

  @OwnerOnly('platform console')
  @Post('shopify/register')
  async registerShopifyApp(
    @Body()
    body: {
      tenantId: string
      shop: string
      clientId: string
      clientSecret: string
      name?: string
      frontendPath?: string
    },
  ) {
    if (!body.tenantId?.trim()) throw new BadRequestException(apiMessage('common.required', { field: 'tenantId' }))
    const adapter = this.registry.get('shopify') as ShopifyAdapter
    const result = await adapter.connect({
      tenantId: body.tenantId.trim(),
      name: body.name,
      externalAccountId: body.shop,
      credentials: {
        clientId: body.clientId,
        clientSecret: body.clientSecret,
        shop: body.shop,
        mode: 'oauth',
      },
      settings: {
        frontendPath: body.frontendPath?.trim() || '/merchants',
      },
    })
    return {
      connectionId: result.connection.id,
      installUrl: result.redirectUrl,
      status: result.connection.status,
      connection: this.connections.toPublic(result.connection),
    }
  }

  @OwnerOnly('platform console')
  @Get('connections/:id/receipts')
  async receipts(@Param('id') id: string, @Query('tenantId') tenantId: string) {
    if (!tenantId?.trim()) throw new BadRequestException(apiMessage('common.required', { field: 'tenantId' }))
    return this.connections.listRecentReceipts(tenantId.trim(), id, 40, { includePayload: true })
  }

  /** Diagnostic tunnel / subscriptions / dernier webhook (console admin uniquement). */
  @OwnerOnly('platform console')
  @Post('connections/:id/diagnose-webhooks')
  async diagnoseWebhooks(@Param('id') id: string, @Query('tenantId') tenantId: string) {
    if (!tenantId?.trim()) throw new BadRequestException(apiMessage('common.required', { field: 'tenantId' }))
    const connection = await this.connections.getOwned(tenantId.trim(), id)
    if (connection.provider !== 'shopify') {
      throw new BadRequestException(apiMessage('apps.webhookDiagShopifyOnly'))
    }
    return this.webhookDiagnose.diagnoseShopify(connection)
  }

  @OwnerOnly('platform console')
  @Post('connections/:id/receipts/:receiptId/retry')
  async retryReceipt(
    @Param('id') id: string,
    @Param('receiptId') receiptId: string,
    @Query('tenantId') tenantId: string,
  ) {
    if (!tenantId?.trim()) throw new BadRequestException(apiMessage('common.required', { field: 'tenantId' }))
    return this.connections.retryReceipt(tenantId.trim(), id, receiptId)
  }

  @OwnerOnly('platform console')
  @Get('connections/:id/webhooks')
  async listWebhooks(@Param('id') id: string, @Query('tenantId') tenantId: string) {
    if (!tenantId?.trim()) throw new BadRequestException(apiMessage('common.required', { field: 'tenantId' }))
    const connection = await this.connections.getOwned(tenantId.trim(), id)
    if (connection.provider !== 'shopify') {
      throw new BadRequestException(apiMessage('apps.webhookVerifyShopifyOnly'))
    }
    const adapter = this.registry.get('shopify') as ShopifyAdapter
    const listed = await adapter.listWebhookSubscriptions(connection)
    return {
      ...listed,
      matchExpected: listed.subscriptions.every(
        (s) => !s.callbackUrl || s.callbackUrl === listed.expectedCallbackUrl,
      ),
    }
  }

  @OwnerOnly('platform console')
  @Post('connections/:id/webhooks/reregister')
  async reregisterWebhooks(@Param('id') id: string, @Query('tenantId') tenantId: string) {
    if (!tenantId?.trim()) throw new BadRequestException(apiMessage('common.required', { field: 'tenantId' }))
    const connection = await this.connections.getOwned(tenantId.trim(), id)
    if (connection.provider !== 'shopify') {
      throw new BadRequestException(apiMessage('apps.webhookReregisterShopifyOnly'))
    }
    const adapter = this.registry.get('shopify') as ShopifyAdapter
    const registered = await adapter.registerWebhooksDetailed(connection)
    const listed = await adapter.listWebhookSubscriptions(connection)
    return {
      ...registered,
      subscriptions: listed.subscriptions,
      expectedCallbackUrl: listed.expectedCallbackUrl,
      ok: registered.results.every((r) => r.ok),
    }
  }

  @OwnerOnly('platform console')
  @Post('connections/:id/reauthorize')
  async reauthorize(@Param('id') id: string, @Query('tenantId') tenantId: string) {
    if (!tenantId?.trim()) throw new BadRequestException(apiMessage('common.required', { field: 'tenantId' }))
    const connection = await this.connections.getOwned(tenantId.trim(), id)
    if (connection.provider !== 'shopify') {
      throw new BadRequestException(apiMessage('apps.reauthShopifyOnly'))
    }
    if (connection.status !== 'CONNECTED' && connection.status !== 'ERROR') {
      throw new BadRequestException(apiMessage('apps.shopifyNotEligibleReauth'))
    }
    const adapter = this.registry.get('shopify') as ShopifyAdapter
    return adapter.beginReauthorize(connection)
  }
}
