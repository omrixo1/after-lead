import { createParamDecorator, ExecutionContext } from '@nestjs/common'
import type { Request } from 'express'

export type StorefrontPublicContext = {
  websiteId: string
  tenantId: string
  subdomain: string
}

export type StorefrontPublicRequest = Request & {
  storefrontPublic?: StorefrontPublicContext
}

export const STOREFRONT_PUBLIC_CTX_KEY = 'storefrontPublic'

export const StorefrontCtx = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): StorefrontPublicContext => {
    const req = ctx.switchToHttp().getRequest<StorefrontPublicRequest>()
    const sf = req.storefrontPublic
    if (!sf?.websiteId || !sf.tenantId) {
      throw new Error('Storefront context missing — SubdomainResolverGuard must run first.')
    }
    return sf
  },
)
