import { Module, forwardRef } from '@nestjs/common'

import { InventoryModule } from '../inventory/inventory.module'
import { OrdersModule } from '../orders/orders.module'
import { TeamModule } from '../team/team.module'
import { PosController } from './pos.controller'
import { PosService } from './pos.service'

@Module({
  imports: [
    forwardRef(() => OrdersModule),
    forwardRef(() => InventoryModule),
    TeamModule,
  ],
  controllers: [PosController],
  providers: [PosService],
  exports: [PosService],
})
export class PosModule {}
