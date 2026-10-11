import { Body, Controller, Post, Req, UseFilters, UseGuards } from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import type { Request } from 'express'

import { Public } from '../common/decorators/public.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { getClientIp } from '../common/http/client-ip.util'
import { StorefrontPublicExceptionFilter } from '../storefront-public/storefront-public-exception.filter'
import { StorefrontCtx } from '../storefront-public/storefront-public.context'
import type { StorefrontPublicContext } from '../storefront-public/storefront-public.context'
import { SubdomainResolverGuard } from '../storefront-public/subdomain-resolver.guard'

import { PublicCheckoutDto } from './dto/public-checkout.dto'
import { ValidateCartDto } from './dto/validate-cart.dto'
import { StorefrontCheckoutService } from './storefront-checkout.service'

@Controller('public')
@Public()
@SkipTenantCheck()
@UseGuards(SubdomainResolverGuard)
@UseFilters(StorefrontPublicExceptionFilter)
export class StorefrontCheckoutController {
  constructor(private readonly checkoutService: StorefrontCheckoutService) {}

  @Post('cart/validate')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  validateCart(
    @StorefrontCtx() ctx: StorefrontPublicContext,
    @Body() body: ValidateCartDto,
  ) {
    return this.checkoutService.validateCart(ctx, body.items)
  }

  @Post('checkout')
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  placeOrder(
    @StorefrontCtx() ctx: StorefrontPublicContext,
    @Body() body: PublicCheckoutDto,
    @Req() req: Request,
  ) {
    return this.checkoutService.checkout(ctx, body, getClientIp(req))
  }
}
