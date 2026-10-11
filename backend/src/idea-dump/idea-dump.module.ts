import { Module } from '@nestjs/common'

import { IdeaDumpController } from './idea-dump.controller'
import { IdeaDumpService } from './idea-dump.service'

@Module({
  controllers: [IdeaDumpController],
  providers: [IdeaDumpService],
  exports: [IdeaDumpService],
})
export class IdeaDumpModule {}
