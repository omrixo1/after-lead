import { Module } from '@nestjs/common'

import { ShopifyModule } from '../shopify/shopify.module'

import { ReturnsController } from './returns.controller'
import { ReturnsService } from './returns.service'

@Module({
  imports: [ShopifyModule],
  controllers: [ReturnsController],
  providers: [ReturnsService],
  exports: [ReturnsService],
})
export class ReturnsModule {}
