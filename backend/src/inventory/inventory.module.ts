import { Module, forwardRef } from '@nestjs/common'

import { AppsModule } from '../apps/apps.module'
import { OrdersModule } from '../orders/orders.module'
import { CatalogCompareService } from './catalog-compare.service'
import { CatalogSyncService } from './catalog-sync.service'
import { ChannelInventoryService } from './channel-inventory.service'
import { InventoryConsistencyService } from './inventory-consistency.service'
import { InventoryController } from './inventory.controller'
import { InventorySettingsService } from './inventory-settings.service'
import { ProductsService } from './products.service'
import { QcStockService } from './qc-stock.service'
import { ShopifyCatalogSyncService } from './shopify-catalog-sync.service'
import { StockRuleService } from './stock-rule.service'
import { StockService } from './stock.service'
import { WarehouseSelectionService } from './warehouse-selection.service'
import { WarehouseService } from './warehouse.service'

/** ConnectionsService via AppsModule ; NotificationsService est @Global. */
@Module({
  imports: [forwardRef(() => AppsModule), forwardRef(() => OrdersModule)],
  controllers: [InventoryController],
  providers: [
    WarehouseService,
    WarehouseSelectionService,
    CatalogSyncService,
    CatalogCompareService,
    InventorySettingsService,
    ChannelInventoryService,
    StockService,
    StockRuleService,
    QcStockService,
    ProductsService,
    ShopifyCatalogSyncService,
    InventoryConsistencyService,
  ],
  exports: [
    CatalogSyncService,
    CatalogCompareService,
    InventorySettingsService,
    ChannelInventoryService,
    StockService,
    StockRuleService,
    QcStockService,
    WarehouseService,
    WarehouseSelectionService,
    ShopifyCatalogSyncService,
    ProductsService,
    InventoryConsistencyService,
  ],
})
export class InventoryModule {}
