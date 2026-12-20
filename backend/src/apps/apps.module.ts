import { Module, forwardRef } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { ScheduleModule } from '@nestjs/schedule'

import { backgroundJobsEnabled } from '../common/background-jobs'
import { ConfirmationModule } from '../confirmation/confirmation.module'
import { InventoryModule } from '../inventory/inventory.module'
import { OrdersModule } from '../orders/orders.module'
import { SalesChannelsModule } from '../sales-channels/sales-channels.module'
import { AppsController } from './apps.controller'
import { ConnectionRequestsController } from './connection-requests.controller'
import { PlatformAppsController } from './platform-apps.controller'
import { PlatformConnectionRequestsController } from './platform-connection-requests.controller'
import { AppRegistry } from './core/app-registry'
import { AppsObservabilityService } from './core/apps-observability.service'
import { ConnectionRequestsService } from './core/connection-requests.service'
import { ConnectionsService } from './core/connections.service'
import { CredentialsCryptoService } from './core/credentials-crypto'
import { CredentialsKeyIntegrityService } from './core/credentials-key-integrity.service'
import { GdprWebhooksController } from './core/gdpr-webhooks.controller'
import { GdprWebhooksService } from './core/gdpr-webhooks.service'
import { IntegrationsService } from './core/integrations.service'
import { AwaitingStockPromoteCron } from './core/awaiting-stock-promote.cron'
import { InventoryConsistencyCron } from './core/inventory-consistency.cron'
import { TenantLogoCron } from './core/tenant-logo.cron'
import { NotificationsModule } from './core/notifications.module'
import { OrderIngestService } from './core/order-ingest.service'
import { PiiPurgeService } from './core/pii-purge.service'
import { PublicApiUrlService } from './core/public-api-url.service'
import { ReconcileService } from './core/reconcile.service'
import { WebhookDiagnoseService } from './core/webhook-diagnose.service'
import { WebhookIngestController } from './core/webhook-ingest.controller'
import { WebhookWorker } from './core/webhook-worker'
import { SuperAdminOrTenantsManageGuard } from './guards/super-admin-or-tenants-manage.guard'
import { CustomApiStubAdapter } from './providers/stubs/custom-api.stub'
import { ShopifyAdapter } from './providers/shopify/shopify.adapter'
import { ShopifyLogoSyncService } from './providers/shopify/shopify-logo-sync.service'
import { ShopifyOfflineTokenCron } from './providers/shopify/shopify-offline-token.cron'
import { ShopifyOfflineTokenService } from './providers/shopify/shopify-offline-token.service'
import { ShopifyWebhookBootstrapService } from './providers/shopify/shopify-webhook-bootstrap.service'
import { WooCommerceAdapter } from './providers/woocommerce/woocommerce.adapter'

@Module({
  imports: [
    ConfigModule,
    // Sans forRoot(), @Cron / @Interval ne démarrent pas (API seule).
    ...(backgroundJobsEnabled() ? [ScheduleModule.forRoot()] : []),
    NotificationsModule,
    forwardRef(() => ConfirmationModule),
    forwardRef(() => OrdersModule),
    forwardRef(() => InventoryModule),
    forwardRef(() => SalesChannelsModule),
  ],
  controllers: [
    AppsController,
    ConnectionRequestsController,
    PlatformAppsController,
    PlatformConnectionRequestsController,
    WebhookIngestController,
    GdprWebhooksController,
  ],
  providers: [
    PublicApiUrlService,
    CredentialsCryptoService,
    CredentialsKeyIntegrityService,
    ConnectionsService,
    IntegrationsService,
    ConnectionRequestsService,
    OrderIngestService,
    ReconcileService,
    PiiPurgeService,
    GdprWebhooksService,
    AppsObservabilityService,
    WebhookDiagnoseService,
    InventoryConsistencyCron,
    TenantLogoCron,
    AwaitingStockPromoteCron,
    WebhookWorker,
    AppRegistry,
    ShopifyAdapter,
    ShopifyLogoSyncService,
    ShopifyOfflineTokenService,
    ShopifyOfflineTokenCron,
    ShopifyWebhookBootstrapService,
    WooCommerceAdapter,
    CustomApiStubAdapter,
    SuperAdminOrTenantsManageGuard,
  ],
  exports: [
    AppRegistry,
    ConnectionsService,
    CredentialsCryptoService,
    OrderIngestService,
    ConnectionRequestsService,
    ReconcileService,
    PublicApiUrlService,
    ShopifyAdapter,
    ShopifyOfflineTokenService,
    AppsObservabilityService,
    NotificationsModule,
  ],
})
export class AppsModule {}
