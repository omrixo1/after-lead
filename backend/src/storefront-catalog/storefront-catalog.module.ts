import { Module } from '@nestjs/common'

import { AuditModule } from '../audit/audit.module'
import { InventoryModule } from '../inventory/inventory.module'
import { PrismaModule } from '../prisma/prisma.module'
import { WebsitesModule } from '../websites/websites.module'

import { StorefrontCollectionsController } from './collections.controller'
import { StorefrontCollectionsService } from './collections.service'
import { StorefrontMediaController } from './storefront-media.controller'
import { StorefrontMediaService } from './storefront-media.service'
import { StorefrontProductsController } from './products.controller'
import { StorefrontProductsService } from './products.service'
import { StorefrontSectionVariantsController } from './section-variants.controller'
import { StorefrontSectionVariantsService } from './section-variants.service'
import { StorefrontChannelMappingService } from './storefront-channel-mapping.service'

@Module({
  imports: [PrismaModule, AuditModule, InventoryModule, WebsitesModule],
  controllers: [
    StorefrontProductsController,
    StorefrontCollectionsController,
    StorefrontMediaController,
    StorefrontSectionVariantsController,
  ],
  providers: [
    StorefrontProductsService,
    StorefrontCollectionsService,
    StorefrontChannelMappingService,
    StorefrontMediaService,
    StorefrontSectionVariantsService,
  ],
  exports: [
    StorefrontProductsService,
    StorefrontCollectionsService,
    StorefrontChannelMappingService,
    StorefrontMediaService,
  ],
})
export class StorefrontCatalogModule {}
