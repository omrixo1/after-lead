import { Module } from '@nestjs/common'

import { AppsModule } from '../apps/apps.module'
import { DashboardModule } from '../dashboard/dashboard.module'
import { PlatformAdminModule } from '../platform-admin/platform-admin.module'
import { AiAccessService } from './ai-access.service'
import { AiChatService } from './ai-chat.service'
import { AiConversationService } from './ai-conversation.service'
import { AiController } from './ai.controller'
import { AiLlmClient } from './ai-llm.client'
import { AiPlatformConfigService } from './ai-platform-config.service'
import { AiQuotaService } from './ai-quota.service'
import { AiService } from './ai.service'
import { AiToolsService } from './ai-tools.service'
import { PlatformAiSettingsController } from './platform-ai-settings.controller'
import { PlatformAiSettingsService } from './platform-ai-settings.service'
import { PlatformAiUsageController } from './platform-ai-usage.controller'
import { PlatformAiUsageService } from './platform-ai-usage.service'
import { AiErrorLogService } from './ai-error-log.service'
import { AiIntentsService } from './intents/ai-intents.service'
import { PlatformAiIntentsController } from './intents/platform-ai-intents.controller'
import { PlatformAiErrorsController } from './platform-ai-errors.controller'

@Module({
  imports: [AppsModule, DashboardModule, PlatformAdminModule],
  controllers: [
    AiController,
    PlatformAiUsageController,
    PlatformAiSettingsController,
    PlatformAiIntentsController,
    PlatformAiErrorsController,
  ],
  providers: [
    AiAccessService,
    AiConversationService,
    AiToolsService,
    AiQuotaService,
    AiPlatformConfigService,
    AiService,
    AiLlmClient,
    AiIntentsService,
    AiErrorLogService,
    AiChatService,
    PlatformAiUsageService,
    PlatformAiSettingsService,
  ],
  exports: [
    AiQuotaService,
    AiService,
    AiPlatformConfigService,
    AiAccessService,
    AiErrorLogService,
  ],
})
export class AiModule {}
