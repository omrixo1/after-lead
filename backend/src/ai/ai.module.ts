import { Module } from '@nestjs/common'

import { AppsModule } from '../apps/apps.module'
import { DashboardModule } from '../dashboard/dashboard.module'
import { AiChatService } from './ai-chat.service'
import { AiConversationService } from './ai-conversation.service'
import { AiController } from './ai.controller'
import { AiLlmClient } from './ai-llm.client'
import { AiQuotaService } from './ai-quota.service'
import { AiToolsService } from './ai-tools.service'
import { PlatformAiUsageController } from './platform-ai-usage.controller'
import { PlatformAiUsageService } from './platform-ai-usage.service'

@Module({
  imports: [AppsModule, DashboardModule],
  controllers: [AiController, PlatformAiUsageController],
  providers: [
    AiConversationService,
    AiToolsService,
    AiQuotaService,
    AiLlmClient,
    AiChatService,
    PlatformAiUsageService,
  ],
  exports: [AiQuotaService],
})
export class AiModule {}
