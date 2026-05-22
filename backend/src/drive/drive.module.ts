import { Module } from '@nestjs/common'

import { IdeaDumpModule } from '../idea-dump/idea-dump.module'

import { DriveController } from './drive.controller'
import { DrivePurgeScheduler } from './drive-purge.scheduler'
import { DriveService } from './drive.service'

@Module({
  imports: [IdeaDumpModule],
  controllers: [DriveController],
  providers: [DriveService, DrivePurgeScheduler],
  exports: [DriveService],
})
export class DriveModule {}
