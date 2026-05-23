import { Global, Module } from '@nestjs/common'

import { PrismaModule } from '../prisma/prisma.module'

import { FxScheduler } from './fx.scheduler'
import { FxService } from './fx.service'

@Global()
@Module({
  imports: [PrismaModule],
  providers: [FxService, FxScheduler],
  exports: [FxService],
})
export class CurrencyModule {}
