import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  Logger,
  Optional,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
  forwardRef,
} from '@nestjs/common'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { MembershipRole } from '@prisma/client'
import type { Request, Response } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { apiMessage, apiReasonFromError } from '../common/api-text'
import { Public } from '../common/decorators/public.decorator'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { PrismaService } from '../prisma/prisma.service'
import { SalesChannelsService } from '../sales-channels/sales-channels.service'
import { AppRegistry } from './core/app-registry'
import { ConnectionRequestsService } from './core/connection-requests.service'
import { ConnectionsService } from './core/connections.service'
import { IntegrationsService } from './core/integrations.service'
import { PublicApiUrlService } from './core/public-api-url.service'
import { ReconcileService } from './core/reconcile.service'
import { ShopifyAdapter } from './providers/shopify/shopify.adapter'
import { resolveShopifyScopesCsv } from './providers/shopify/shopify-scopes'
import { shopifyPublicErrorHtml } from './core/shopify-public-html'

type AuthedRequest = Request & { user: JwtPayloadUser }

const MANAGE_APPS = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN] as const

@Controller('apps')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
export class AppsController {
  private readonly logger = new Logger(AppsController.name)

  constructor(
    private readonly registry: AppRegistry,
    private readonly connections: ConnectionsService,
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly connectionRequests: ConnectionRequestsService,
    private readonly reconcileService: ReconcileService,
    private readonly publicApi: PublicApiUrlService,
    private readonly integrations: IntegrationsService,
    @Optional()
    @Inject(forwardRef(() => SalesChannelsService))
    private readonly salesChannels?: SalesChannelsService,
  ) {}

  @RequirePermission('home.view')
  @Get('catalog')
  catalog() {
    return this.registry.catalog()
  }

  @RequirePermission('home.view')
  @Get('catalog/:provider')
  catalogOne(@Param('provider') provider: string) {
    return this.registry.get(provider).catalogMeta()
  }

  @RequirePermission('home.view')
  @Get('connections')
  async listConnections(@Req() req: AuthedRequest, @Query('provider') provider?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.connections.listForTenant(tenantId, provider)
  }

  /** Catalogue Réglages → Intégrations (registre + compteurs du tenant). */
  @RequirePermission('settings.brands')
  @Get('integrations/catalog')
  async integrationsCatalog(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.integrations.catalog(tenantId)
  }

  /** Tous les comptes connectés, tous providers confondus. */
  @RequirePermission('home.view')
  @Get('integrations/connections')
  async integrationsConnections(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.integrations.connections(tenantId)
  }

  /** Usage d’une connexion (explique un éventuel blocage de suppression). */
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...MANAGE_APPS)
  @RequirePermission('settings.brands')
  @Get('connections/:id/usage')
  async connectionUsage(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const usage = await this.integrations.usage(tenantId, id)
    return { ...usage, blockReason: await this.integrations.disconnectBlockReason(tenantId, id) }
  }

  /**
   * Shopify connection health: scopes (granted vs required incl. write_inventory), webhook routing and
   * registration, API version + estimated retirement, last sync. `?live=true` also reads the
   * subscriptions registered at Shopify (read-only, uses this connection's own token).
   */
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...MANAGE_APPS)
  @RequirePermission('settings.brands')
  @Get('connections/:id/health')
  async connectionHealth(@Req() req: AuthedRequest, @Param('id') id: string, @Query('live') live?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const connection = await this.connections.getOwned(tenantId, id)
    const adapter = this.registry.tryGet(connection.provider)
    if (!(adapter instanceof ShopifyAdapter)) {
      throw new BadRequestException('Santé détaillée disponible uniquement pour Shopify')
    }
    return adapter.health(connection, { live: live === 'true' || live === '1' })
  }

  /**
   * Opt-in: move this connection from the shared webhook URL to its own
   * `/webhooks/shopify/:connectionId` URL and re-register its webhooks.
   */
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...MANAGE_APPS)
  @RequirePermission('settings.brands')
  @Post('connections/:id/webhooks/migrate')
  async migrateWebhooks(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const connection = await this.connections.getOwned(tenantId, id)
    const adapter = this.registry.tryGet(connection.provider)
    if (!(adapter instanceof ShopifyAdapter)) {
      throw new BadRequestException('Disponible uniquement pour Shopify')
    }
    const result = await adapter.migrateToConnectionWebhooks(connection)
    return { callbackUrl: result.callbackUrl, ok: result.results.every((r) => r.ok), results: result.results }
  }

  /** Réessaie l’enregistrement des webhooks Shopify (marchand Intégrations). */
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...MANAGE_APPS)
  @RequirePermission('settings.brands')
  @Post('connections/:id/webhooks/reregister')
  async reregisterWebhooks(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const connection = await this.connections.getOwned(tenantId, id)
    if (connection.provider !== 'shopify') {
      throw new BadRequestException(apiMessage('apps.webhookReregisterShopifyOnly'))
    }
    const adapter = this.registry.get('shopify') as ShopifyAdapter
    const registered = await adapter.registerWebhooksDetailed(connection)
    return {
      callbackUrl: registered.callbackUrl,
      ok: registered.results.every((r) => r.ok),
      results: registered.results,
    }
  }

  /** Test réel : tente une synchronisation et renvoie l’état résultant. */
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...MANAGE_APPS)
  @RequirePermission('settings.brands')
  @Post('connections/:id/test')
  async testConnection(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const connection = await this.connections.getOwned(tenantId, id)
    try {
      const result = await this.reconcileService.reconcileConnection(connection)
      const refreshed = await this.connections.getOwned(tenantId, id)
      return {
        ok: refreshed.status === 'CONNECTED' && !refreshed.lastError?.trim(),
        status: refreshed.status,
        synced: result.synced,
        message:
          refreshed.status === 'CONNECTED' && !refreshed.lastError?.trim()
            ? 'Connexion OK, synchronisation réussie.'
            : (refreshed.lastError ?? 'La connexion demande une action.'),
      }
    } catch (err) {
      const { reason, reasonCode } = apiReasonFromError(err)
      await this.connections.noteLastError(id, reason).catch(() => undefined)
      const refreshed = await this.connections.getOwned(tenantId, id).catch(() => connection)
      return {
        ok: false,
        status: refreshed.status,
        message: reason || (err instanceof Error ? err.message : 'Test impossible'),
        messageCode: reasonCode ?? null,
      }
    }
  }

  @UseGuards(TenantRoleGuard)
  @TenantRoles(...MANAGE_APPS)
  @RequirePermission('settings.brands')
  @Post(':provider/connect')
  async connect(
    @Req() req: AuthedRequest,
    @Param('provider') provider: string,
    @Body()
    body: {
      name?: string
      externalAccountId?: string
      credentials?: Record<string, string>
      settings?: Record<string, unknown>
    },
  ) {
    if (
      provider === 'shopify' &&
      body.credentials?.mode !== 'webhook_secret' &&
      (body.credentials?.clientId || body.credentials?.clientSecret)
    ) {
      throw new ForbiddenException(
        apiMessage('apps.usePlatformShopifyRegister'),
      )
    }
    if (provider === 'shopify' && body.credentials?.mode === 'webhook_secret') {
      const isProd = (process.env.NODE_ENV ?? 'development') === 'production'
      if (isProd) {
        throw new ForbiddenException(apiMessage('apps.webhookSecretModeUnavailable'))
      }
    }
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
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

  @UseGuards(TenantRoleGuard)
  @TenantRoles(...MANAGE_APPS)
  @RequirePermission('settings.brands')
  @Post('connections/:id/sync')
  async syncNow(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const connection = await this.connections.getOwned(tenantId, id)
    try {
      const result = await this.reconcileService.reconcileConnection(connection)
      return { ok: true, synced: result.synced }
    } catch (err) {
      throw err
    }
  }

  /**
   * Reconnecter la boutique (DISCONNECTED / token invalide / ERROR).
   * → lien stable /apps/shopify/start/:token si Client ID/secret présents ;
   * → sinon demande admin rouverte (Demandes) + message marchand.
   */
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...MANAGE_APPS)
  @RequirePermission('settings.brands')
  @Post('connections/:id/reauthorize')
  async reauthorize(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const connection = await this.connections.getOwned(tenantId, id)
    if (connection.provider !== 'shopify') {
      throw new BadRequestException(apiMessage('apps.reconnectShopifyOnly'))
    }
    if (
      connection.status !== 'CONNECTED' &&
      connection.status !== 'ERROR' &&
      connection.status !== 'DISCONNECTED'
    ) {
      throw new BadRequestException(apiMessage('apps.shopifyNotEligibleReconnect'))
    }
    return this.connectionRequests.beginMerchantReconnect(tenantId, connection.id, req.user.sub)
  }

  @UseGuards(TenantRoleGuard)
  @TenantRoles(...MANAGE_APPS)
  @RequirePermission('settings.brands')
  @Delete('connections/:id')
  async disconnect(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('force') force?: string,
    @Query('purge') purge?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const connection = await this.connections.getOwned(tenantId, id)
    // Garde « comme les canaux » : si la connexion est utilisée, on
    // explique et on laisse le choix explicite (?force=true).
    if (purge !== 'true' && force !== 'true') {
      const block = await this.integrations.disconnectBlockReason(tenantId, id)
      if (block) throw new ConflictException(block)
    }
    const adapter = this.registry.get(connection.provider)
    await adapter.disconnect(connection)
    if (purge === 'true') {
      return this.connections.purgeUnusedConnection(tenantId, connection.id, {
        description: `shopify.connection.deleted (${connection.externalAccountId})`,
        userId: req.user.sub,
      })
    }
    return this.connections.setDisconnected(connection.id)
  }

  /** URLs / scopes à coller dans le Shopify Dev Dashboard (lecture). */
  @RequirePermission('settings.brands')
  @Get('shopify/setup-meta')
  shopifySetupMeta() {
    const api = this.publicApi.getBaseUrl()
    const scopes = resolveShopifyScopesCsv(process.env.SHOPIFY_SCOPES)
    const isProd = (process.env.NODE_ENV ?? 'development') === 'production'
    return {
      publicApiUrl: api,
      appUrl: `${api}/apps/shopify/install`,
      redirectUrl: `${api}/apps/shopify/callback`,
      webhookUrl: this.publicApi.webhookCallbackUrl(),
      scopes,
      allowWebhookSecretMode: !isProd,
      webhookTopics: [
        'orders/create',
        'orders/updated',
        'orders/cancelled',
        'products/create',
        'products/update',
        'products/delete',
        'app/uninstalled',
      ],
      complianceWebhookUrls: {
        customersDataRequest: `${api}/webhooks/shopify/compliance/customers-data-request`,
        customersRedact: `${api}/webhooks/shopify/compliance/customers-redact`,
        shopRedact: `${api}/webhooks/shopify/compliance/shop-redact`,
      },
    }
  }

  @UseGuards(TenantRoleGuard)
  @TenantRoles(...MANAGE_APPS)
  @RequirePermission('settings.brands')
  @Get('connections/:id/install-url')
  async installUrl(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const connection = await this.connections.getOwned(tenantId, id)
    if (connection.provider !== 'shopify') {
      throw new BadRequestException(apiMessage('apps.installUrlShopifyOnly'))
    }
    if (connection.status !== 'PENDING') {
      throw new BadRequestException(apiMessage('apps.connectionNotPendingInstall'))
    }
    const adapter = this.registry.get('shopify') as ShopifyAdapter
    const installUrl = await adapter.installUrlFor(connection)
    if (!installUrl) throw new BadRequestException(apiMessage('apps.cannotRegenInstallLink'))
    return { installUrl }
  }

  /**
   * App URL Shopify Dev Dashboard — public, pas de JWT.
   */
  @Public()
  @Get('shopify/install')
  async shopifyInstallLanding(@Query() query: Record<string, string>, @Res() res: Response) {
    const adapter = this.registry.get('shopify') as ShopifyAdapter
    const result = await adapter.beginInstallFromShopifyQuery(query)
    if ('error' in result) {
      const status = result.status
      res.status(status).type('html').send(shopifyPublicErrorHtml(result.error, status))
      return
    }
    return res.redirect(result.authorizeUrl)
  }

  /**
   * Lien stable marchand / WhatsApp — régénère state OAuth frais puis 302 Shopify.
   */
  @Public()
  @Get('shopify/start/:requestToken')
  async shopifyStartFromToken(@Param('requestToken') requestToken: string, @Res() res: Response) {
    const result = await this.connectionRequests.beginInstallFromStableToken(requestToken)
    if ('error' in result) {
      res.status(result.status).type('html').send(shopifyPublicErrorHtml(result.error, result.status))
      return
    }
    return res.redirect(result.authorizeUrl)
  }

  @RequirePermission('settings.brands')
  @Get('shopify/status')
  async shopifyStatus(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const view = await this.connectionRequests.merchantView(tenantId, 'shopify')
    if (!view.store && view.state === 'NOT_REQUESTED') {
      return { registered: false }
    }
    return {
      registered: Boolean(view.store) || view.state === 'READY_TO_INSTALL',
      connectionId: view.store?.id ?? null,
      status: view.store?.status ?? view.state,
      name: view.store?.name ?? null,
      externalAccountId:
        view.store?.externalAccountId ?? view.request?.externalAccountId ?? null,
      health: view.store?.health ?? null,
      /** Lien stable After Lead uniquement. */
      installUrl: view.installUrl ?? view.request?.installUrl ?? null,
    }
  }

  @Public()
  @Get('shopify/callback')
  async shopifyCallback(@Query() query: Record<string, string>, @Res() res: Response) {
    const adapter = this.registry.get('shopify') as ShopifyAdapter
    if (!adapter.handleOAuthCallback) {
      return res.status(400).type('html').send(shopifyPublicErrorHtml('OAuth non supporté', 400, 'Connexion Shopify'))
    }
    try {
      const result = await adapter.handleOAuthCallback(query)
      try {
        await this.connectionRequests.completeForConnection(result.connection.id)
      } catch (err) {
        this.logger.warn(
          `completeForConnection ${result.connection.id}: ${err instanceof Error ? err.message : String(err)}`,
        )
      }
      // The new store's Boutique + SalesChannel exist as soon as it connects (not only at its first order),
      // so the store menu swaps « En attente de connexion » for the brand right away.
      await this.salesChannels
        ?.resolveForConnection(this.prisma, result.connection.tenantId, result.connection.id)
        .catch((err) => {
          this.logger.warn(
            `boutique for connection ${result.connection.id}: ${err instanceof Error ? err.message : String(err)}`,
          )
        })
      const settings = (result.connection.settings as Record<string, unknown> | null) ?? {}
      const path =
        typeof settings.frontendPath === 'string' && settings.frontendPath.startsWith('/')
          ? settings.frontendPath
          : '/app/settings/canaux'
      const isMerchantPath = path.startsWith('/app/')
      const front = (
        isMerchantPath
          ? process.env.PUBLIC_APP_URL || process.env.FRONTEND_URL || process.env.FRONTEND_PUBLIC_URL
          : process.env.ADMIN_PUBLIC_URL || process.env.FRONTEND_URL || process.env.PUBLIC_APP_URL
      )
        ?.replace(/\/$/, '') || (isMerchantPath ? 'http://localhost:3003' : 'http://localhost:3004')
      const warn = result.webhookWarning ? '&webhooks=warn' : ''
      const dest = isMerchantPath ? '/app/settings/integrations/p/shopify' : path
      return res.redirect(`${front}${dest}?connected=1${warn}`)
    } catch (err) {
      const status =
        err && typeof err === 'object' && 'getStatus' in err && typeof (err as { getStatus: () => number }).getStatus === 'function'
          ? (err as { getStatus: () => number }).getStatus()
          : 400
      const raw =
        err && typeof err === 'object' && 'getResponse' in err
          ? (err as { getResponse: () => unknown }).getResponse()
          : err instanceof Error
            ? err.message
            : 'Connexion Shopify impossible'
      const message =
        typeof raw === 'string'
          ? raw
          : raw && typeof raw === 'object' && 'message' in raw
            ? String((raw as { message: unknown }).message)
            : 'Connexion Shopify impossible'
      this.logger.warn(`shopify callback: ${message}`)
      return res
        .status(status >= 400 && status < 600 ? status : 400)
        .type('html')
        .send(shopifyPublicErrorHtml(message, status, 'Connexion Shopify'))
    }
  }
}
