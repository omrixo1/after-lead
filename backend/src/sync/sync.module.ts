import { Module } from '@nestjs/common'
import { ScheduleModule } from '@nestjs/schedule'

import { ChannelsModule } from '../channels/channels.module'

import { SyncScheduler } from './sync.scheduler'

@Module({
  imports: [ScheduleModule.forRoot(), ChannelsModule],
  providers: [SyncScheduler],
})
export class SyncModule {}
