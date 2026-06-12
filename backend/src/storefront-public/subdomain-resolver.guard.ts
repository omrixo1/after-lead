import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common'
import type { Request } from 'express'

import { PrismaService } from '../prisma/prisma.service'

import { StorefrontPublicException } from './storefront-public.exception'
import type { StorefrontPublicContext, StorefrontPublicRequest } from './storefront-public.context'
import { extractSubdomainFromHost, resolveRequestHost } from './subdomain.util'

/**
 * Résout Website + tenantId depuis le sous-domaine du host (comme les webhooks Shopify).
 * Ignore tout hint client (query tenantId, x-tenant-id, etc.).
 */
@Injectable()
export class SubdomainResolverGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<StorefrontPublicRequest>()
    const host = resolveRequestHost(req.headers as Request['headers'])
    const subdomain = extractSubdomainFromHost(host)

    if (!subdomain) {
      throw new StorefrontPublicException('STOREFRONT_NOT_FOUND')
    }

    const website = await this.prisma.website.findFirst({
      where: { subdomain, status: 'PUBLISHED' },
      select: { id: true, tenantId: true, subdomain: true },
    })

    if (!website) {
      throw new StorefrontPublicException('STOREFRONT_NOT_FOUND')
    }

    const ctx: StorefrontPublicContext = {
      websiteId: website.id,
      tenantId: website.tenantId,
      subdomain: website.subdomain,
    }
    req.storefrontPublic = ctx
    return true
  }
}
