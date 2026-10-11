import { Module, forwardRef } from '@nestjs/common'

import { PackPickModule } from '../pack-pick/pack-pick.module'
import { OrdersModule } from '../orders/orders.module'

import { ReturnsController } from './returns.controller'
import { ReturnsService } from './returns.service'

@Module({
  imports: [OrdersModule, forwardRef(() => PackPickModule)],
  controllers: [ReturnsController],
  providers: [ReturnsService],
  exports: [ReturnsService],
})
export class ReturnsModule {}
