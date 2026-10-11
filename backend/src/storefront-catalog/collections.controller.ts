import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { AuditService } from '../audit/audit.service'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { StorefrontCollectionsService } from './collections.service'
import { CreateStorefrontCollectionDto } from './dto/create-storefront-collection.dto'
import { ListStorefrontCollectionsDto } from './dto/list-storefront-collections.dto'
import { MutateStorefrontCollectionProductsDto } from './dto/mutate-collection-products.dto'
import { UpdateStorefrontCollectionDto } from './dto/update-storefront-collection.dto'

@Controller('storefront/collections')
@UseGuards(JwtAuthGuard)
export class StorefrontCollectionsController {
  constructor(
    private readonly collections: StorefrontCollectionsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  listCollections(
    @Query() query: ListStorefrontCollectionsDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, query.tenantId)
    return this.collections.listCollections(tenantId, {
      q: query.q,
      cursor: query.cursor,
      limit: query.limit,
      tree: query.tree,
    })
  }

  @Post()
  async createCollection(
    @Body() body: CreateStorefrontCollectionDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user)
    const collection = await this.collections.createCollection(tenantId, body)
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: 'storefront.collection.create',
      description: `Collection vitrine « ${collection.title} »`,
      method: 'POST',
      path: '/storefront/collections',
      entityType: 'StorefrontCollection',
      entityId: collection.id,
    })
    return collection
  }

  @Get(':id')
  getCollection(
    @Param('id') id: string,
    @Query('tenantId') tenantIdHint: string | undefined,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.collections.getCollection(tenantId, id)
  }

  @Patch(':id')
  async updateCollection(
    @Param('id') id: string,
    @Body() body: UpdateStorefrontCollectionDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, body.tenantId)
    const collection = await this.collections.updateCollection(tenantId, id, body)
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: 'storefront.collection.update',
      description: `Mise à jour collection « ${collection.title} »`,
      method: 'PATCH',
      path: `/storefront/collections/${id}`,
      entityType: 'StorefrontCollection',
      entityId: collection.id,
    })
    return collection
  }

  @Delete(':id')
  async deleteCollection(
    @Param('id') id: string,
    @Query('tenantId') tenantIdHint: string | undefined,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    const existing = await this.collections.getCollection(tenantId, id)
    const { childCount } = await this.collections.deleteCollection(tenantId, id)
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: 'storefront.collection.delete',
      description: `Suppression collection « ${existing.title} »`,
      method: 'DELETE',
      path: `/storefront/collections/${id}`,
      entityType: 'StorefrontCollection',
      entityId: id,
    })
    return { ok: true as const, childCount }
  }

  @Post(':id/products')
  async mutateCollectionProducts(
    @Param('id') id: string,
    @Body() body: MutateStorefrontCollectionProductsDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, body.tenantId)
    const collection = await this.collections.mutateCollectionProducts(tenantId, id, {
      assign: body.assign,
      unassign: body.unassign,
    })
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: 'storefront.collection.products',
      description: `Produits collection « ${collection.title} »`,
      method: 'POST',
      path: `/storefront/collections/${id}/products`,
      entityType: 'StorefrontCollection',
      entityId: collection.id,
      metadata: {
        assignCount: body.assign?.length ?? 0,
        unassignCount: body.unassign?.length ?? 0,
      },
    })
    return collection
  }
}
