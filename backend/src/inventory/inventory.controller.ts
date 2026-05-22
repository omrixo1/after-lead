import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Logger,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'
import { SkipThrottle, Throttle } from '@nestjs/throttler'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { CreateChannelProductMappingDto } from './dto/create-channel-product-mapping.dto'
import { CreateInventoryItemDto } from './dto/create-inventory-item.dto'
import { CreateWarehouseDto } from './dto/create-warehouse.dto'
import { SetWarehouseStockDto } from './dto/set-warehouse-stock.dto'
import { UpdateWarehouseDto } from './dto/update-warehouse.dto'
import { ManualAdjustmentDto } from './dto/manual-adjustment.dto'
import { TransferQuantityDto } from './dto/transfer-quantity.dto'
import { UpdateInventoryItemDto } from './dto/update-inventory-item.dto'
import { InventoryService } from './inventory.service'

// Guards: JwtAuthGuard + TenantGuard
// All endpoints scoped by req.user.tenantId

@Controller('inventory')
@UseGuards(JwtAuthGuard)
export class InventoryController {
  private readonly log = new Logger(InventoryController.name)

  constructor(private readonly inventory: InventoryService) {}

  @Get('items')
  list(@Req() req: { user: JwtPayloadUser }, @Query('tenantId') tenantId: string | undefined) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.list(t)
  }

  @Get('stock-summary')
  stockSummary(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query('warehouseId') warehouseId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.getStockSummary(t, warehouseId)
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get('levels')
  levels(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query('status') status?: 'ok' | 'low' | 'out',
    @Query('warehouseId') warehouseId?: string,
    @Query('channelIntegrationId') channelIntegrationId?: string,
    @Query('search') search?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    const limit = Number.parseInt(String(limitRaw ?? '100'), 10)
    return this.inventory.listLevels(t, {
      status,
      warehouseId,
      channelIntegrationId,
      search,
      cursor,
      limit: Number.isFinite(limit) ? limit : 100,
    })
  }

  @Get('warehouses')
  warehouses(@Req() req: { user: JwtPayloadUser }, @Query('tenantId') tenantId: string | undefined) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.listWarehouses(t)
  }

  @Get('warehouses/assignable-items')
  assignableWarehouseItems(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query('warehouseId') warehouseId: string | undefined,
    @Query('channelIntegrationId') channelIntegrationId: string | undefined,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.listBoutiqueItemsForWarehouse(t, {
      warehouseId: warehouseId?.trim() || undefined,
      channelIntegrationId: channelIntegrationId?.trim() || undefined,
    })
  }

  @Get('warehouses/:id')
  getWarehouse(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Param('id') id: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.getWarehouse(t, id)
  }

  @Post('warehouses')
  createWarehouse(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Body() dto: CreateWarehouseDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.createWarehouse(t, dto)
  }

  @Patch('warehouses/:id')
  updateWarehouse(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Param('id') id: string,
    @Body() dto: UpdateWarehouseDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.updateWarehouse(t, id, dto)
  }

  @Put('warehouses/:id/stock')
  setWarehouseStock(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Param('id') id: string,
    @Body() dto: SetWarehouseStockDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.setWarehouseStock(t, id, dto.assignments)
  }

  @Delete('warehouses/:id')
  deleteWarehouse(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Param('id') id: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.deleteWarehouse(t, id)
  }

  @Get('channel-integrations')
  channelIntegrations(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.listChannelIntegrationsForTenant(t)
  }

  @Get('source-status')
  inventorySourceStatus(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.getInventorySourceStatus(t)
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('initial-stock-import')
  initialStockImport(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query('channelIntegrationId') channelIntegrationId: string | undefined,
  ) {
    const id = channelIntegrationId?.trim()
    if (!id) {
      throw new BadRequestException('Paramètre channelIntegrationId requis.')
    }
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.initialStockImportFromShopify(t, id)
  }

  @SkipThrottle()
  @Get('sync-from-channel')
  syncFromChannel(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query('channelIntegrationId') channelIntegrationId: string | undefined,
  ) {
    const id = channelIntegrationId?.trim()
    if (!id) {
      throw new BadRequestException('Paramètre channelIntegrationId requis.')
    }
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.syncInventoryFromChannelIntegration(t, id)
  }

  @Get('mappings')
  listMappings(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query('inventoryItemId') inventoryItemId: string | undefined,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.listChannelMappings(t, inventoryItemId)
  }

  @Post('mappings')
  createMapping(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Body() dto: CreateChannelProductMappingDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.createChannelMapping(t, dto)
  }

  @Delete('mappings/:id')
  deleteMapping(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Param('id') id: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.deleteChannelMapping(t, id)
  }

  /** Import SKU depuis les boutiques connectées (Shopify aujourd'hui ; alias historique `sync-from-shopify`). */
  @SkipThrottle()
  @Get(['sync-from-stores', 'sync-from-shopify'])
  syncFromStores(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query('shopDomain') shopDomain: string | undefined,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    this.log.log(
      `[sync-from-stores] JWT tenantId=${req.user.tenantId ?? 'null'} ` +
        `resolvedTenant=${t} isSuperAdmin=${req.user.isSuperAdmin} shopDomain=${shopDomain ?? 'none'}`,
    )
    return this.inventory.syncInventoryFromStores(t, shopDomain)
  }

  @Get('movement-rules')
  movementRules() {
    return [
      { trigger: 'Order confirmed', movement: 'RESERVE', impact: '-reserved' },
      { trigger: 'Order shipped', movement: 'OUTBOUND', impact: '-onHand' },
      { trigger: 'Order cancelled', movement: 'RELEASE', impact: '+reserved back' },
      { trigger: 'Order returned', movement: 'RETURN', impact: '+onHand' },
      { trigger: 'PO received', movement: 'INBOUND', impact: '+onHand' },
      { trigger: 'Manual adjustment', movement: 'ADJUSTMENT', impact: 'manual delta' },
    ]
  }

  @Post('items')
  create(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Body() dto: CreateInventoryItemDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.create(t, dto)
  }

  @Patch('items/:id')
  update(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Param('id') id: string,
    @Body() dto: UpdateInventoryItemDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.update(t, id, dto)
  }

  @Delete('items/:id')
  remove(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Param('id') id: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.delete(t, id)
  }

  @Post('items/:id/transfer-to-fulfillment')
  transferToFulfillment(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Param('id') id: string,
    @Body() dto: TransferQuantityDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.transferToFulfillment(t, id, dto.quantity)
  }

  @Post('items/:id/transfer-from-fulfillment')
  transferFromFulfillment(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Param('id') id: string,
    @Body() dto: TransferQuantityDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.transferFromFulfillment(t, id, dto.quantity)
  }

  @Post('items/:id/manual-adjustment')
  manualAdjustment(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Param('id') id: string,
    @Body() dto: ManualAdjustmentDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.applyManualAdjustment(t, id, dto.deltaInternal, dto.warehouseId ?? null)
  }

  @Get('items/:id/warehouse-stock')
  itemWarehouseStock(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Param('id') id: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.getInventoryItemWarehouseStock(t, id)
  }

  @Get('items/:id/movements')
  movements(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Param('id') id: string,
    @Query('limit') limitRaw?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    const limit = Number.parseInt(String(limitRaw ?? '20'), 10)
    return this.inventory.listMovementsForItem(t, id, Number.isFinite(limit) ? limit : 20)
  }

  @Patch('items/:id/reorder-rule')
  reorderRule(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Param('id') id: string,
    @Body() dto: { minQuantity?: number },
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.upsertReorderRule(t, id, Number(dto.minQuantity))
  }

  @Post('reconcile')
  reconcile(@Req() req: { user: JwtPayloadUser }, @Query('tenantId') tenantId: string | undefined) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.inventory.reconcileInventoryLevels(t)
  }
}
