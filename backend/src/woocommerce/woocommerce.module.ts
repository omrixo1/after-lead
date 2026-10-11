import { Module } from '@nestjs/common'

import { ChannelsModule } from '../channels/channels.module'

import { WooCommerceController } from './woocommerce.controller'
import { WooCommerceService } from './woocommerce.service'

@Module({
  imports: [ChannelsModule],
  controllers: [WooCommerceController],
  providers: [WooCommerceService],
  exports: [WooCommerceService],
})
export class WooCommerceModule {}
