import { existsSync } from 'fs'
import { join } from 'path'

import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common'
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core'
import { ConfigModule } from '@nestjs/config'
import { ThrottlerModule } from '@nestjs/throttler'

import { DbTrafficMiddleware } from './common/db-traffic.middleware'
import { CostStripInterceptor } from './common/cost-strip.interceptor'
import { RequestTimingInterceptor } from './common/request-timing.interceptor'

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

import { ApiKeyGuard } from './common/guards/api-key.guard'
import { AudienceGuard } from './common/guards/audience.guard'
import { JwtAuthGuard } from './common/guards/jwt-auth.guard'
import { TenantGuard } from './common/guards/tenant.guard'
import { TenantPermissionGuard } from './common/guards/tenant-permission.guard'
import { TenantThrottlerGuard } from './common/guards/tenant-throttler.guard'
import { AuthModule } from './auth/auth.module'
import { PrismaModule } from './prisma/prisma.module'
import { UsersModule } from './users/users.module'
import { HealthModule } from './health/health.module'
import { DeployNoticeModule } from './deploy-notice/deploy-notice.module'
import { PlatformAdminModule } from './platform-admin/platform-admin.module'
import { TenantContextModule } from './common/tenant/tenant-context.module'
import { AppsModule } from './apps/apps.module'
import { NotificationsModule } from './apps/core/notifications.module'
import { ConfirmationModule } from './confirmation/confirmation.module'
import { AnalyticsModule } from './analytics/analytics.module'
import { CalendarModule } from './calendar/calendar.module'
import { DashboardModule } from './dashboard/dashboard.module'
import { InventoryModule } from './inventory/inventory.module'
import { OrdersModule } from './orders/orders.module'
import { FulfillmentModule } from './fulfillment/fulfillment.module'
import { ShippingModule } from './shipping/shipping.module'
import { SalesChannelsModule } from './sales-channels/sales-channels.module'
import { TeamModule } from './team/team.module'
import { TenantModule } from './tenant/tenant.module'
import { PosModule } from './pos/pos.module'
import { FinanceModule } from './finance/finance.module'
import { AiModule } from './ai/ai.module'
import { SupportModule } from './support/support.module'
import { ActivityModule } from './activity/activity.module'
import { MobileModule } from './mobile/mobile.module'
import { GeoModule } from './geo/geo.module'

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // Jest fixe déjà DATABASE_URL=afterlead_test — ne pas recharger .env (afterlead).
      ignoreEnvFile: Boolean(process.env.JEST_WORKER_ID) || process.env.NODE_ENV === 'test',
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
    NotificationsModule,
    TenantContextModule,
    AuthModule,
    UsersModule,
    HealthModule,
    DeployNoticeModule,
    PlatformAdminModule,
    AppsModule,
    OrdersModule,
    DashboardModule,
    CalendarModule,
    AnalyticsModule,
    ConfirmationModule,
    InventoryModule,
    ShippingModule,
    FulfillmentModule,
    TeamModule,
    SalesChannelsModule,
    PosModule,
    FinanceModule,
    AiModule,
    SupportModule,
    ActivityModule,
    MobileModule,
    GeoModule,
  ],
  providers: [
    {
      provide: APP_INTERCEPTOR,
      useClass: RequestTimingInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: CostStripInterceptor,
    },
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
      useClass: AudienceGuard,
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
      provide: APP_GUARD,
      useClass: TenantPermissionGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(DbTrafficMiddleware).forRoutes('*')
  }
}
