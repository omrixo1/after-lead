import { Module } from '@nestjs/common'

import { TokenEncryptionService } from '../common/crypto/token-encryption.service'

import { MetaController } from './meta.controller'
import { MetaGraphApiService } from './meta-graph-api.service'
import { MetaScheduler } from './meta.scheduler'
import { MetaService } from './meta.service'
import { MetaSyncService } from './meta-sync.service'
import { MetaTokenService } from './meta-token.service'

@Module({
  imports: [],
  controllers: [MetaController],
  providers: [
    TokenEncryptionService,
    MetaTokenService,
    MetaGraphApiService,
    MetaSyncService,
    MetaScheduler,
    MetaService,
  ],
  exports: [MetaService, MetaSyncService],
})
export class MetaModule {}
