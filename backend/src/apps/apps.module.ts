import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { ScheduleModule } from '@nestjs/schedule'

import { AppsController } from './apps.controller'
import { PlatformAppsController } from './platform-apps.controller'
import { AppRegistry } from './core/app-registry'
import { ConnectionsService } from './core/connections.service'
import { CredentialsCryptoService } from './core/credentials-crypto'
import { OrderIngestService } from './core/order-ingest.service'
import { WebhookIngestController } from './core/webhook-ingest.controller'
import { WebhookWorker } from './core/webhook-worker'
import { SuperAdminOrTenantsManageGuard } from './guards/super-admin-or-tenants-manage.guard'
import { CustomApiStubAdapter } from './providers/stubs/custom-api.stub'
import { GoogleSheetsStubAdapter } from './providers/stubs/google-sheets.stub'
import { PrestaShopStubAdapter } from './providers/stubs/prestashop.stub'
import { YouCanStubAdapter } from './providers/stubs/youcan.stub'
import { ShopifyAdapter } from './providers/shopify/shopify.adapter'
import { WooCommerceAdapter } from './providers/woocommerce/woocommerce.adapter'

@Module({
  imports: [ConfigModule, ScheduleModule.forRoot()],
  controllers: [AppsController, PlatformAppsController, WebhookIngestController],
  providers: [
    CredentialsCryptoService,
    ConnectionsService,
    OrderIngestService,
    WebhookWorker,
    AppRegistry,
    ShopifyAdapter,
    WooCommerceAdapter,
    YouCanStubAdapter,
    PrestaShopStubAdapter,
    GoogleSheetsStubAdapter,
    CustomApiStubAdapter,
    SuperAdminOrTenantsManageGuard,
  ],
  exports: [AppRegistry, ConnectionsService, OrderIngestService],
})
export class AppsModule {}
