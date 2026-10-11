import { Body, Controller, Post, UseFilters, UseGuards, UsePipes } from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'

import { AuditService } from '../audit/audit.service'
import { Public } from '../common/decorators/public.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import type { VerifiedDeveloperApiCredential } from '../developer-api/developer-api.types'

import { ConnectApiExceptionFilter } from './connect-api-exception.filter'
import { ConnectApiGuard } from './connect-api.guard'
import { ConnectOrderBodyPipe } from './connect-order-body.pipe'
import { ConnectProductsBodyPipe } from './connect-products-body.pipe'
import { ConnectApiService } from './connect-api.service'
import { ConnectAuth, ConnectTenantId } from './decorators/connect-tenant.decorator'
import { UpsertConnectOrderDto } from './dto/connect-order.dto'
import { UpsertConnectProductsDto } from './dto/connect-product.dto'

@Controller('connect/v1')
@Public()
@SkipTenantCheck()
@UseFilters(ConnectApiExceptionFilter)
@UseGuards(ConnectApiGuard)
@Throttle({ default: { limit: 30, ttl: 60_000 } })
export class ConnectApiController {
  constructor(
    private readonly connectApi: ConnectApiService,
    private readonly audit: AuditService,
  ) {}

  @Post('orders')
  @UsePipes(ConnectOrderBodyPipe)
  async upsertOrder(
    @ConnectTenantId() tenantId: string,
    @ConnectAuth() auth: VerifiedDeveloperApiCredential,
    @Body() dto: UpsertConnectOrderDto,
  ) {
    const order = await this.connectApi.upsertOrder(tenantId, dto)
    await this.audit.log({
      tenantId,
      action: 'connect_api.order.upsert',
      description: `Commande API ${dto.id} via cle ${auth.name}`,
      method: 'POST',
      path: '/connect/v1/orders',
      entityType: 'UniversalOrder',
      entityId: order.id,
      metadata: {
        credentialId: auth.id,
        apiKeyPrefix: auth.apiKey.slice(0, 12),
        sourceOrderId: dto.id,
        sourceOrderNumber: dto.orderNumber ?? dto.id,
        lineCount: dto.lineItems.length,
      },
    })
    return {
      ok: true as const,
      order: {
        id: order.id,
        sourceOrderId: order.sourceOrderId,
        sourceOrderNumber: order.sourceOrderNumber,
        status: order.status,
      },
    }
  }

  @Post('products')
  @UsePipes(ConnectProductsBodyPipe)
  async upsertProducts(
    @ConnectTenantId() tenantId: string,
    @ConnectAuth() auth: VerifiedDeveloperApiCredential,
    @Body() dto: UpsertConnectProductsDto,
  ) {
    const result = await this.connectApi.upsertProducts(tenantId, dto)
    await this.audit.log({
      tenantId,
      action: 'connect_api.products.upsert',
      description: `${dto.products.length} produit(s) API via cle ${auth.name}`,
      method: 'POST',
      path: '/connect/v1/products',
      entityType: 'ChannelProductMapping',
      metadata: {
        credentialId: auth.id,
        apiKeyPrefix: auth.apiKey.slice(0, 12),
        productCount: dto.products.length,
        synced: result.synced,
        created: result.created,
        updated: result.updated,
      },
    })
    return { ok: true as const, ...result }
  }
}
