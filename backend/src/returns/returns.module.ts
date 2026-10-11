import { Module, forwardRef } from '@nestjs/common'

import { PackPickModule } from '../pack-pick/pack-pick.module'
import { ShopifyModule } from '../shopify/shopify.module'

import { ReturnsController } from './returns.controller'
import { ReturnsService } from './returns.service'

@Module({
  imports: [ShopifyModule, forwardRef(() => PackPickModule)],
  controllers: [ReturnsController],
  providers: [ReturnsService],
  exports: [ReturnsService],
})
export class ReturnsModule {}
