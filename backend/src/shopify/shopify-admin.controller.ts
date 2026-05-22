import { Controller, Post, UseGuards } from '@nestjs/common'

import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { SuperAdminGuard } from '../common/guards/super-admin.guard'

import { ShopifyWebhookRegistrationService } from './shopify-webhook-registration.service'

@Controller('admin/shopify')
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class ShopifyAdminController {
  constructor(private readonly webhookRegistration: ShopifyWebhookRegistrationService) {}

  @Post('register-webhooks')
  registerWebhooks() {
    return this.webhookRegistration.syncWebhooksForAllStores()
  }
}
