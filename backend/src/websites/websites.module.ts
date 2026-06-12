import { Module } from '@nestjs/common'

import { AuditModule } from '../audit/audit.module'
import { PrismaModule } from '../prisma/prisma.module'

import { WebsitePagesController } from './pages.controller'
import { WebsitePagesService } from './pages.service'
import { WebsitesController } from './websites.controller'
import { WebsiteChannelService } from './website-channel.service'
import { WebsitesService } from './websites.service'

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [WebsitesController, WebsitePagesController],
  providers: [WebsitesService, WebsitePagesService, WebsiteChannelService],
  exports: [WebsitesService, WebsitePagesService, WebsiteChannelService],
})
export class WebsitesModule {}
