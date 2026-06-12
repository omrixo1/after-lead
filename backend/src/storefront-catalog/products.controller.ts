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

import { CreateStorefrontProductDto } from './dto/create-storefront-product.dto'
import { DeleteStorefrontProductDto } from './dto/delete-storefront-product.dto'
import { ListStorefrontInventoryItemsDto } from './dto/list-storefront-inventory-items.dto'
import { ListStorefrontProductsDto } from './dto/list-storefront-products.dto'
import { UpdateStorefrontProductDto } from './dto/update-storefront-product.dto'
import { StorefrontProductsService } from './products.service'

// Guards: JwtAuthGuard + TenantGuard (global)
// Lecture stock InventoryLevel uniquement — aucune écriture inventaire.

@Controller('storefront')
@UseGuards(JwtAuthGuard)
export class StorefrontProductsController {
  constructor(
    private readonly products: StorefrontProductsService,
    private readonly audit: AuditService,
  ) {}

  @Get('inventory-items')
  listInventoryItems(
    @Query() query: ListStorefrontInventoryItemsDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, query.tenantId)
    return this.products.listInventoryPicker(tenantId, {
      websiteId: query.websiteId,
      q: query.q,
      cursor: query.cursor,
      limit: query.limit,
    })
  }

  @Get('products')
  listProducts(
    @Query() query: ListStorefrontProductsDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, query.tenantId)
    return this.products.listProducts(tenantId, {
      websiteId: query.websiteId,
      status: query.status,
      collectionId: query.collectionId,
      q: query.q,
      cursor: query.cursor,
      limit: query.limit,
    })
  }

  @Post('products')
  async createProduct(
    @Body() body: CreateStorefrontProductDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user)
    const product = await this.products.createProduct(tenantId, body)
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: 'storefront.product.create',
      description: `Fiche vitrine « ${product.title} »`,
      method: 'POST',
      path: '/storefront/products',
      entityType: 'StorefrontProduct',
      entityId: product.id,
      metadata: {
        inventoryItemId: product.inventoryItemId,
        handle: product.handle,
        createMode: body.createInventory ? 'native' : 'link',
      },
    })
    return product
  }

  @Get('products/:id')
  getProduct(
    @Param('id') id: string,
    @Query('tenantId') tenantIdHint: string | undefined,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.products.getProduct(tenantId, id)
  }

  @Patch('products/:id')
  async updateProduct(
    @Param('id') id: string,
    @Body() body: UpdateStorefrontProductDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, body.tenantId)
    const product = await this.products.updateProduct(tenantId, id, body)
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: 'storefront.product.update',
      description: `Mise à jour fiche vitrine « ${product.title} »`,
      method: 'PATCH',
      path: `/storefront/products/${id}`,
      entityType: 'StorefrontProduct',
      entityId: product.id,
    })
    return product
  }

  @Delete('products/:id')
  async deleteProduct(
    @Param('id') id: string,
    @Query() query: DeleteStorefrontProductDto,
    @Query('tenantId') tenantIdHint: string | undefined,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    const existing = await this.products.getProduct(tenantId, id)
    const result = await this.products.deleteProduct(tenantId, id, {
      deleteInventory: query.deleteInventory,
    })
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: 'storefront.product.delete',
      description: `Suppression fiche vitrine « ${existing.title} »${
        result.inventoryDeleted ? ' + article inventaire' : ''
      }`,
      method: 'DELETE',
      path: `/storefront/products/${id}`,
      entityType: 'StorefrontProduct',
      entityId: id,
      metadata: {
        origin: existing.origin,
        inventoryItemId: result.inventoryItemId,
        inventoryDeleted: result.inventoryDeleted,
      },
    })
    return { ok: true as const, inventoryDeleted: result.inventoryDeleted }
  }

  @Post('products/:id/duplicate')
  duplicateProduct(
    @Param('id') id: string,
    @Query('tenantId') tenantIdHint: string | undefined,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.products.duplicateProduct(tenantId, id)
  }
}
