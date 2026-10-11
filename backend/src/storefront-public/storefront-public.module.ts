import { Module } from '@nestjs/common'

import { StorefrontCatalogModule } from '../storefront-catalog/storefront-catalog.module'
import { PrismaModule } from '../prisma/prisma.module'

import { StorefrontPublicController } from './storefront-public.controller'
import { StorefrontPublicCacheInterceptor } from './storefront-public-cache.interceptor'
import { StorefrontPublicService } from './storefront-public.service'
import { SubdomainResolverGuard } from './subdomain-resolver.guard'

@Module({
  imports: [PrismaModule, StorefrontCatalogModule],
  controllers: [StorefrontPublicController],
  providers: [StorefrontPublicService, SubdomainResolverGuard, StorefrontPublicCacheInterceptor],
  exports: [StorefrontPublicService, SubdomainResolverGuard],
})
export class StorefrontPublicModule {}
