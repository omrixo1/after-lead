import { Module, forwardRef } from '@nestjs/common'

import { HrEarningsModule } from '../hr-earnings/hr-earnings.module'
import { InventoryModule } from '../inventory/inventory.module'
import { ShopifyModule } from '../shopify/shopify.module'

import { PackPickController } from './pack-pick.controller'
import { PackPickService } from './pack-pick.service'

@Module({
  imports: [HrEarningsModule, forwardRef(() => InventoryModule), forwardRef(() => ShopifyModule)],
  controllers: [PackPickController],
  providers: [PackPickService],
  exports: [PackPickService],
})
export class PackPickModule {}
