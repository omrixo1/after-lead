import { existsSync } from 'fs'
import { join } from 'path'

import { Module } from '@nestjs/common'
import { APP_GUARD } from '@nestjs/core'
import { APP_INTERCEPTOR } from '@nestjs/core'
import { ConfigModule } from '@nestjs/config'
import { ThrottlerModule } from '@nestjs/throttler'

/** Charger `backend/.env` même si `process.cwd()` est la racine monorepo (ex. `nest start` depuis `ERP/`). */
function resolveBackendEnvFile(): string {
  const fromCompiled = join(__dirname, '..', '.env')
  if (existsSync(fromCompiled)) return fromCompiled
  const fromCwd = join(process.cwd(), '.env')
  if (existsSync(fromCwd)) return fromCwd
  const monorepo = join(process.cwd(), 'backend', '.env')
  if (existsSync(monorepo)) return monorepo
  return fromCwd
}

import { AdminModule } from './admin/admin.module'
import { AppSettingsModule } from './app-settings/app-settings.module'
import { AuditModule } from './audit/audit.module'
import { AuditLogInterceptor } from './audit/audit.interceptor'
import { ApiKeyGuard } from './common/guards/api-key.guard'
import { JwtAuthGuard } from './common/guards/jwt-auth.guard'
import { TenantGuard } from './common/guards/tenant.guard'
import { TenantThrottlerGuard } from './common/guards/tenant-throttler.guard'
import { AuthModule } from './auth/auth.module'
import { PrismaModule } from './prisma/prisma.module'
import { CompaniesModule } from './companies/companies.module'
import { CrmModule } from './crm/crm.module'
import { InventoryModule } from './inventory/inventory.module'
import { WorkPurchasesModule } from './work-purchases/work-purchases.module'
import { HrTasksModule } from './hr-tasks/hr-tasks.module'
import { HrEarningsModule } from './hr-earnings/hr-earnings.module'
import { AnalyticsModule } from './analytics/analytics.module'
import { FinanceModule } from './finance/finance.module'
import { CalendarModule } from './calendar/calendar.module'
import { DriveModule } from './drive/drive.module'
import { IdeaDumpModule } from './idea-dump/idea-dump.module'
import { DeliveryReasonsModule } from './delivery-reasons/delivery-reasons.module'
import { PackPickModule } from './pack-pick/pack-pick.module'
import { RolesModule } from './roles/roles.module'
import { MetaModule } from './meta/meta.module'
import { OrdersModule } from './orders/orders.module'
import { ShopifyModule } from './shopify/shopify.module'
import { WooCommerceModule } from './woocommerce/woocommerce.module'
import { PrestaShopModule } from './prestashop/prestashop.module'
import { ConnectApiModule } from './connect-api/connect-api.module'
import { SyncModule } from './sync/sync.module'
import { UsersModule } from './users/users.module'
import { ReturnsModule } from './returns/returns.module'
import { WalletModule } from './wallet/wallet.module'
import { HealthModule } from './health/health.module'
import { CurrencyModule } from './currency/currency.module'
import { StorefrontCatalogModule } from './storefront-catalog/storefront-catalog.module'
import { StorefrontCheckoutModule } from './storefront-checkout/storefront-checkout.module'
import { StorefrontPublicModule } from './storefront-public/storefront-public.module'
import { WebsitesModule } from './websites/websites.module'

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: resolveBackendEnvFile(),
    }),
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60_000,
        limit: 100,
      },
    ]),
    PrismaModule,
    AdminModule,
    CurrencyModule,
    AppSettingsModule,
    AuditModule,
    AuthModule,
    UsersModule,
    HrTasksModule,
    HrEarningsModule,
    FinanceModule,
    AnalyticsModule,
    DeliveryReasonsModule,
    CalendarModule,
    IdeaDumpModule,
    DriveModule,
    RolesModule,
    CompaniesModule,
    CrmModule,
    MetaModule,
    OrdersModule,
    ShopifyModule,
    WooCommerceModule,
    PrestaShopModule,
    ConnectApiModule,
    SyncModule,
    InventoryModule,
    PackPickModule,
    WorkPurchasesModule,
    WalletModule,
    ReturnsModule,
    HealthModule,
    WebsitesModule,
    StorefrontCatalogModule,
    StorefrontPublicModule,
    StorefrontCheckoutModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ApiKeyGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: TenantGuard,
    },
    {
      provide: APP_GUARD,
      useClass: TenantThrottlerGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: AuditLogInterceptor,
    },
  ],
})
export class AppModule {}
