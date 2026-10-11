import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'

import { PrismaModule } from '../prisma/prisma.module'

import { DeveloperApiCredentialService } from './developer-api-credential.service'

@Module({
  imports: [PrismaModule, ConfigModule],
  providers: [DeveloperApiCredentialService],
  exports: [DeveloperApiCredentialService],
})
export class DeveloperApiModule {}
