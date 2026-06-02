import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'

import { AuditModule } from '../audit/audit.module'
import { ChannelsModule } from '../channels/channels.module'
import { DeveloperApiModule } from '../developer-api/developer-api.module'
import { InventoryModule } from '../inventory/inventory.module'
import { PrismaModule } from '../prisma/prisma.module'

import { ConnectApiController } from './connect-api.controller'
import { ConnectApiDocsController } from './connect-api-docs.controller'
import { ConnectApiGuard } from './connect-api.guard'
import { ConnectOrderBodyPipe } from './connect-order-body.pipe'
import { ConnectProductsBodyPipe } from './connect-products-body.pipe'
import { ConnectApiService } from './connect-api.service'

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    DeveloperApiModule,
    ChannelsModule,
    InventoryModule,
    AuditModule,
  ],
  controllers: [ConnectApiController, ConnectApiDocsController],
  providers: [
    ConnectApiGuard,
    ConnectOrderBodyPipe,
    ConnectProductsBodyPipe,
    ConnectApiService,
  ],
})
export class ConnectApiModule {}
