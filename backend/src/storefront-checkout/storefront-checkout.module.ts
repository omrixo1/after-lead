import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'

import { AuditModule } from '../audit/audit.module'
import { CrmModule } from '../crm/crm.module'
import { InventoryModule } from '../inventory/inventory.module'
import { PrismaModule } from '../prisma/prisma.module'
import { StorefrontPublicModule } from '../storefront-public/storefront-public.module'
import { ShopifyModule } from '../shopify/shopify.module'
import { WebsitesModule } from '../websites/websites.module'

import { StorefrontCheckoutController } from './storefront-checkout.controller'
import { StorefrontCheckoutService } from './storefront-checkout.service'

@Module({
  imports: [
    PrismaModule,
    ConfigModule,
    AuditModule,
    CrmModule,
    InventoryModule,
    ShopifyModule,
    WebsitesModule,
    StorefrontPublicModule,
  ],
  controllers: [StorefrontCheckoutController],
  providers: [StorefrontCheckoutService],
  exports: [StorefrontCheckoutService],
})
export class StorefrontCheckoutModule {}
