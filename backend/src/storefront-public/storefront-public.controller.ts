import {
  Controller,
  Get,
  Param,
  Query,
  Res,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common'
import type { Response } from 'express'
import { Throttle } from '@nestjs/throttler'

import { Public } from '../common/decorators/public.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'

import { ListPublicProductsDto } from './dto/list-public-products.dto'
import { pageSlugFromRouteParam } from './page-slug.util'
import { StorefrontPublicCacheInterceptor } from './storefront-public-cache.interceptor'
import { StorefrontPublicExceptionFilter } from './storefront-public-exception.filter'
import { StorefrontCtx } from './storefront-public.context'
import type { StorefrontPublicContext } from './storefront-public.context'
import { StorefrontMediaService } from '../storefront-catalog/storefront-media.service'

import { StorefrontPublicService } from './storefront-public.service'
import { SubdomainResolverGuard } from './subdomain-resolver.guard'

@Controller('public')
@Public()
@SkipTenantCheck()
@UseGuards(SubdomainResolverGuard)
@UseFilters(StorefrontPublicExceptionFilter)
@UseInterceptors(StorefrontPublicCacheInterceptor)
@Throttle({ default: { limit: 120, ttl: 60_000 } })
export class StorefrontPublicController {
  constructor(
    private readonly storefront: StorefrontPublicService,
    private readonly media: StorefrontMediaService,
  ) {}

  @Get('site')
  getSite(@StorefrontCtx() ctx: StorefrontPublicContext) {
    return this.storefront.getSite(ctx)
  }

  @Get('pages')
  getHomePage(@StorefrontCtx() ctx: StorefrontPublicContext) {
    return this.storefront.getPublishedPage(ctx, '/')
  }

  @Get('pages/:slug')
  getPage(
    @StorefrontCtx() ctx: StorefrontPublicContext,
    @Param('slug') slugParam: string,
  ) {
    return this.storefront.getPublishedPage(ctx, pageSlugFromRouteParam(slugParam))
  }

  @Get('products')
  listProducts(
    @StorefrontCtx() ctx: StorefrontPublicContext,
    @Query() query: ListPublicProductsDto,
  ) {
    return this.storefront.listProducts(ctx, {
      collectionId: query.collectionId,
      q: query.q,
      cursor: query.cursor,
      limit: query.limit,
    })
  }

  @Get('products/:handle')
  getProduct(
    @StorefrontCtx() ctx: StorefrontPublicContext,
    @Param('handle') handle: string,
  ) {
    return this.storefront.getProductByHandle(ctx, handle)
  }

  @Get('collections/:handle')
  getCollection(
    @StorefrontCtx() ctx: StorefrontPublicContext,
    @Param('handle') handle: string,
  ) {
    return this.storefront.getCollectionByHandle(ctx, handle)
  }

  @Get('product-images/serve')
  async serveProductImage(
    @StorefrontCtx() ctx: StorefrontPublicContext,
    @Query('key') key: string | undefined,
    @Res() res: Response,
  ) {
    const objectKey = key?.trim()
    if (!objectKey) {
      res.status(400).json({ message: 'Clé image requise.' })
      return
    }
    await this.media.streamImageToResponse(ctx.tenantId, objectKey, res)
  }
}
