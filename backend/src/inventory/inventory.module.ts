import { Module, forwardRef } from '@nestjs/common'

import { AppsModule } from '../apps/apps.module'
import { CatalogSyncService } from './catalog-sync.service'
import { InventoryController } from './inventory.controller'
import { ProductsService } from './products.service'
import { ShopifyCatalogSyncService } from './shopify-catalog-sync.service'
import { StockService } from './stock.service'
import { WarehouseService } from './warehouse.service'

@Module({
  imports: [forwardRef(() => AppsModule)],
  controllers: [InventoryController],
  providers: [
    WarehouseService,
    CatalogSyncService,
    StockService,
    ProductsService,
    ShopifyCatalogSyncService,
  ],
  exports: [CatalogSyncService, StockService, WarehouseService, ShopifyCatalogSyncService],
})
export class InventoryModule {}
