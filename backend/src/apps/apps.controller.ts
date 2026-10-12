import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common'
import type { Request, Response } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { Public } from '../common/decorators/public.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { PrismaService } from '../prisma/prisma.service'
import { AppRegistry } from './core/app-registry'
import { ConnectionsService } from './core/connections.service'
import { OrderIngestService } from './core/order-ingest.service'
import { SuperAdminOrTenantsManageGuard } from './guards/super-admin-or-tenants-manage.guard'
import { ShopifyAdapter } from './providers/shopify/shopify.adapter'

type AuthedRequest = Request & { user: JwtPayloadUser }

@Controller('apps')
@SkipTenantCheck()
export class AppsController {
  constructor(
    private readonly registry: AppRegistry,
    private readonly connections: ConnectionsService,
    private readonly ingest: OrderIngestService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('catalog')
  catalog() {
    return this.registry.catalog()
  }

  @Get('catalog/:provider')
  catalogOne(@Param('provider') provider: string) {
    return this.registry.get(provider).catalogMeta()
  }

  @Get('connections')
  async listConnections(
    @Req() req: AuthedRequest,
    @Query('provider') provider?: string,
    @Query('tenantId') tenantIdQuery?: string,
  ) {
    const tenantId = this.resolveTenantId(req.user, tenantIdQuery)
    return this.connections.listForTenant(tenantId, provider)
  }

  @Get('connections/:id/receipts')
  async receipts(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('tenantId') tenantIdQuery?: string,
  ) {
    const tenantId = this.resolveTenantId(req.user, tenantIdQuery)
    return this.connections.listRecentReceipts(tenantId, id)
  }

  @UseGuards(SuperAdminOrTenantsManageGuard)
  @Post('connections/:id/receipts/:receiptId/retry')
  async retryReceipt(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('receiptId') receiptId: string,
    @Query('tenantId') tenantIdQuery?: string,
  ) {
    const tenantId = this.resolveTenantId(req.user, tenantIdQuery)
    return this.connections.retryReceipt(tenantId, id, receiptId)
  }

  /** Liste les webhooks Shopify enregistrés (Admin GraphQL) vs callback attendu. */
  @UseGuards(SuperAdminOrTenantsManageGuard)
  @Get('connections/:id/webhooks')
  async listWebhooks(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('tenantId') tenantIdQuery?: string,
  ) {
    const tenantId = this.resolveTenantId(req.user, tenantIdQuery)
    const connection = await this.connections.getOwned(tenantId, id)
    if (connection.provider !== 'shopify') {
      throw new BadRequestException('Vérification webhooks disponible uniquement pour Shopify')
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

  /** Ré-enregistre les webhooks Shopify et renvoie les userErrors par topic. */
  @UseGuards(SuperAdminOrTenantsManageGuard)
  @Post('connections/:id/webhooks/reregister')
  async reregisterWebhooks(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('tenantId') tenantIdQuery?: string,
  ) {
    const tenantId = this.resolveTenantId(req.user, tenantIdQuery)
    const connection = await this.connections.getOwned(tenantId, id)
    if (connection.provider !== 'shopify') {
      throw new BadRequestException('Ré-enregistrement webhooks disponible uniquement pour Shopify')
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

  @Post(':provider/connect')
  async connect(
    @Req() req: AuthedRequest,
    @Param('provider') provider: string,
    @Body()
    body: {
      tenantId?: string
      name?: string
      externalAccountId?: string
      credentials?: Record<string, string>
      settings?: Record<string, unknown>
    },
  ) {
    // Shopify OAuth register (clientId/clientSecret) = plateforme uniquement
    if (
      provider === 'shopify' &&
      body.credentials?.mode !== 'webhook_secret' &&
      (body.credentials?.clientId || body.credentials?.clientSecret)
    ) {
      throw new ForbiddenException('Utilisez POST /apps/shopify/register pour enregistrer Shopify')
    }
    if (provider === 'shopify' && body.credentials?.mode === 'webhook_secret') {
      const isProd = (process.env.NODE_ENV ?? 'development') === 'production'
      const isSuper =
        req.user.platformRole === 'SUPER_ADMIN' || Boolean(req.user.isSuperAdmin)
      if (isProd && !isSuper) {
        throw new ForbiddenException('Mode webhook secret indisponible en production')
      }
    }
    const tenantId = this.resolveTenantId(req.user, body.tenantId)
    const adapter = this.registry.get(provider)
    const result = await adapter.connect({
      tenantId,
      name: body.name,
      externalAccountId: body.externalAccountId,
      credentials: body.credentials,
      settings: body.settings,
    })
    return {
      connection: this.connections.toPublic(result.connection),
      redirectUrl: result.redirectUrl,
    }
  }

  @Post('connections/:id/sync')
  async syncNow(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('tenantId') tenantIdQuery?: string,
  ) {
    const tenantId = this.resolveTenantId(req.user, tenantIdQuery)
    const connection = await this.connections.getOwned(tenantId, id)
    const adapter = this.registry.get(connection.provider)
    if (!adapter.fetchOrdersSince) return { ok: true, synced: 0 }
    const since = new Date(Date.now() - 30 * 60 * 1000)
    try {
      const orders = await adapter.fetchOrdersSince(connection, since)
      for (const order of orders) {
        await this.ingest.upsertFromNormalized({
          tenantId: connection.tenantId,
          connectionId: connection.id,
          source: connection.provider,
          order,
        })
      }
      await this.connections.touchSync(connection.id)
      return { ok: true, synced: orders.length }
    } catch (err) {
      const { isProviderAuthError } = await import('./core/provider-auth-error')
      if (isProviderAuthError(err)) {
        await this.connections.recordAuthFailure(connection.id, err.message)
      }
      throw err
    }
  }

  @Delete('connections/:id')
  async disconnect(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('tenantId') tenantIdQuery?: string,
  ) {
    const tenantId = this.resolveTenantId(req.user, tenantIdQuery)
    const connection = await this.connections.getOwned(tenantId, id)
    const adapter = this.registry.get(connection.provider)
    await adapter.disconnect(connection)
    return this.connections.setDisconnected(connection.id)
  }

  @UseGuards(SuperAdminOrTenantsManageGuard)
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
    const adapter = this.registry.get('shopify') as ShopifyAdapter
    const result = await adapter.connect({
      tenantId: body.tenantId,
      name: body.name,
      externalAccountId: body.shop,
      credentials: {
        clientId: body.clientId,
        clientSecret: body.clientSecret,
        shop: body.shop,
        mode: 'oauth',
      },
      settings: {
        frontendPath: body.frontendPath?.trim() || '/platform/apps/shopify',
      },
    })
    return {
      connectionId: result.connection.id,
      installUrl: result.redirectUrl,
      status: result.connection.status,
      connection: this.connections.toPublic(result.connection),
    }
  }

  /** URLs / scopes à coller dans le Shopify Dev Dashboard. */
  @Get('shopify/setup-meta')
  shopifySetupMeta(@Req() req: AuthedRequest) {
    const api =
      process.env.PUBLIC_API_URL?.replace(/\/$/, '') ||
      process.env.BACKEND_PUBLIC_URL?.replace(/\/$/, '') ||
      'http://localhost:5001'
    const scopes =
      process.env.SHOPIFY_SCOPES?.trim() ||
      'read_orders,write_orders,read_products,write_merchant_managed_fulfillment_orders'
    const isProd = (process.env.NODE_ENV ?? 'development') === 'production'
    const isSuper =
      req.user.platformRole === 'SUPER_ADMIN' || Boolean(req.user.isSuperAdmin)
    return {
      publicApiUrl: api,
      appUrl: `${api}/apps/shopify/install`,
      redirectUrl: `${api}/apps/shopify/callback`,
      webhookUrl: `${api}/webhooks/shopify`,
      scopes,
      allowWebhookSecretMode: !isProd || isSuper,
      webhookTopics: ['orders/create', 'orders/updated', 'orders/cancelled'],
    }
  }

  /** Lien d’installation OAuth pour une connexion PENDING. */
  @Get('connections/:id/install-url')
  async installUrl(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('tenantId') tenantIdQuery?: string,
  ) {
    const tenantId = this.resolveTenantId(req.user, tenantIdQuery)
    const connection = await this.connections.getOwned(tenantId, id)
    if (connection.provider !== 'shopify') {
      throw new BadRequestException('Install URL disponible uniquement pour Shopify')
    }
    if (connection.status !== 'PENDING') {
      throw new BadRequestException('La connexion n’est plus en attente d’installation')
    }
    const adapter = this.registry.get('shopify') as ShopifyAdapter
    const installUrl = await adapter.installUrlFor(connection)
    if (!installUrl) throw new BadRequestException('Impossible de régénérer le lien d’installation')
    return { installUrl }
  }

  /**
   * App URL Shopify Dev Dashboard.
   * Reçoit ?shop=&hmac=&timestamp= → vérifie HMAC → redirect OAuth authorize.
   */
  @Public()
  @Get('shopify/install')
  async shopifyInstallLanding(@Query() query: Record<string, string>, @Res() res: Response) {
    const adapter = this.registry.get('shopify') as ShopifyAdapter
    const result = await adapter.beginInstallFromShopifyQuery(query)
    if ('error' in result) {
      const status = result.status
      res.status(status).type('html').send(shopifyInstallErrorHtml(result.error, status))
      return
    }
    return res.redirect(result.authorizeUrl)
  }

  /** Statut Shopify pour le tenant JWT (ou hint admin). */
  @Get('shopify/status')
  async shopifyStatus(@Req() req: AuthedRequest, @Query('tenantId') tenantIdQuery?: string) {
    const tenantId = this.resolveTenantId(req.user, tenantIdQuery)
    const rows = await this.prisma.appConnection.findMany({
      where: { tenantId, provider: 'shopify' },
      orderBy: { createdAt: 'desc' },
      take: 1,
    })
    const connection = rows[0]
    if (!connection) {
      return { registered: false }
    }
    let installUrl: string | null = null
    if (connection.status === 'PENDING') {
      const adapter = this.registry.get('shopify') as ShopifyAdapter
      installUrl = await adapter.installUrlFor(connection)
    }
    return {
      registered: true,
      connectionId: connection.id,
      status: connection.status,
      name: connection.name,
      externalAccountId: connection.externalAccountId,
      lastError: connection.lastError,
      installUrl,
    }
  }

  @Public()
  @Get('shopify/callback')
  async shopifyCallback(@Query() query: Record<string, string>, @Res() res: Response) {
    const adapter = this.registry.get('shopify') as ShopifyAdapter
    if (!adapter.handleOAuthCallback) {
      return res.status(400).send('OAuth non supporté')
    }
    const result = await adapter.handleOAuthCallback(query)
    const settings = (result.connection.settings as Record<string, unknown> | null) ?? {}
    const path =
      typeof settings.frontendPath === 'string' && settings.frontendPath.startsWith('/')
        ? settings.frontendPath
        : '/platform/apps/shopify'
    const front =
      process.env.FRONTEND_URL?.replace(/\/$/, '') ||
      process.env.PUBLIC_APP_URL?.replace(/\/$/, '') ||
      'http://localhost:3003'
    return res.redirect(`${front}${path}?connected=1`)
  }

  @UseGuards(SuperAdminOrTenantsManageGuard)
  @Get('tenants')
  async tenants() {
    return this.prisma.tenant.findMany({
      select: { id: true, name: true, slug: true },
      orderBy: { name: 'asc' },
      take: 200,
    })
  }

  private resolveTenantId(user: JwtPayloadUser, hint?: string) {
    const isPlatform =
      user.platformRole === 'SUPER_ADMIN' ||
      user.platformRole === 'PLATFORM_ADMIN' ||
      Boolean(user.isSuperAdmin)
    // Plateforme : le sélecteur d’espace prime sur le tenant personnel du compte.
    if (isPlatform && hint?.trim()) return hint.trim()
    if (user.tenantId?.trim()) return user.tenantId.trim()
    throw new ForbiddenException('tenantId requis')
  }
}

function shopifyInstallErrorHtml(message: string, status: number): string {
  const title =
    status === 404 ? 'Boutique non enregistrée' : status === 401 ? 'HMAC invalide' : 'Installation Shopify'
  const safe = message
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"/><title>${title}</title>
<style>
body{font-family:ui-sans-serif,system-ui,sans-serif;background:#f7f7f7;color:#1a1a1a;margin:0;padding:48px 24px}
main{max-width:520px;margin:0 auto;background:#fff;border:1px solid #e5e5e5;border-radius:12px;padding:28px 24px}
h1{font-size:18px;margin:0 0 8px}p{font-size:14px;line-height:1.5;color:#525252;margin:0}
code{font-size:12px;background:#f3f3f3;padding:2px 6px;border-radius:4px}
</style></head>
<body><main><h1>${title}</h1><p>${safe}</p>
<p style="margin-top:16px;font-size:12px;color:#8a8a8a">HTTP ${status}</p></main></body></html>`
}
