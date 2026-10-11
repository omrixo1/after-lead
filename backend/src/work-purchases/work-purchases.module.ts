import { Module } from '@nestjs/common'

import { PrismaModule } from '../prisma/prisma.module'

import { WorkPurchasesController } from './work-purchases.controller'
import { WorkPurchasesService } from './work-purchases.service'

@Module({
  imports: [PrismaModule],
  controllers: [WorkPurchasesController],
  providers: [WorkPurchasesService],
  exports: [WorkPurchasesService],
})
export class WorkPurchasesModule {}
