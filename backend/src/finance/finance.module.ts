import { Module, forwardRef } from '@nestjs/common'

import { InventoryModule } from '../inventory/inventory.module'
import { OrdersModule } from '../orders/orders.module'
import { FinanceController } from './finance.controller'
import { FinanceService } from './finance.service'
import { FinanceStorageService } from './finance-storage.service'

@Module({
  imports: [forwardRef(() => OrdersModule), forwardRef(() => InventoryModule)],
  controllers: [FinanceController],
  providers: [FinanceService, FinanceStorageService],
  exports: [FinanceService],
})
export class FinanceModule {}
