import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { ScheduleModule } from '@nestjs/schedule'

import { AppsController } from './apps.controller'
import { ConnectionRequestsController } from './connection-requests.controller'
import { PlatformAppsController } from './platform-apps.controller'
import { PlatformConnectionRequestsController } from './platform-connection-requests.controller'
import { AppRegistry } from './core/app-registry'
import { AppsObservabilityService } from './core/apps-observability.service'
import { ConnectionRequestsService } from './core/connection-requests.service'
import { ConnectionsService } from './core/connections.service'
import { CredentialsCryptoService } from './core/credentials-crypto'
import { GdprWebhooksController } from './core/gdpr-webhooks.controller'
import { GdprWebhooksService } from './core/gdpr-webhooks.service'
import { NotificationsService } from './core/notifications.service'
import { OrderIngestService } from './core/order-ingest.service'
import { PiiPurgeService } from './core/pii-purge.service'
import { ReconcileService } from './core/reconcile.service'
import { WebhookIngestController } from './core/webhook-ingest.controller'
import { WebhookWorker } from './core/webhook-worker'
import { SuperAdminOrTenantsManageGuard } from './guards/super-admin-or-tenants-manage.guard'
import { CustomApiStubAdapter } from './providers/stubs/custom-api.stub'
import { ShopifyAdapter } from './providers/shopify/shopify.adapter'
import { ShopifyWebhookBootstrapService } from './providers/shopify/shopify-webhook-bootstrap.service'
import { WooCommerceAdapter } from './providers/woocommerce/woocommerce.adapter'

@Module({
  imports: [ConfigModule, ScheduleModule.forRoot()],
  controllers: [
    AppsController,
    ConnectionRequestsController,
    PlatformAppsController,
    PlatformConnectionRequestsController,
    WebhookIngestController,
    GdprWebhooksController,
  ],
  providers: [
    CredentialsCryptoService,
    ConnectionsService,
    ConnectionRequestsService,
    NotificationsService,
    OrderIngestService,
    ReconcileService,
    PiiPurgeService,
    GdprWebhooksService,
    AppsObservabilityService,
    WebhookWorker,
    AppRegistry,
    ShopifyAdapter,
    ShopifyWebhookBootstrapService,
    WooCommerceAdapter,
    CustomApiStubAdapter,
    SuperAdminOrTenantsManageGuard,
  ],
  exports: [AppRegistry, ConnectionsService, OrderIngestService, ConnectionRequestsService, ReconcileService],
})
export class AppsModule {}
