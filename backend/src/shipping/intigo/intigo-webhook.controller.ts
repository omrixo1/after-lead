import { Controller, HttpCode, Param, Post, Req, UnauthorizedException } from '@nestjs/common'
import type { Request } from 'express'

import { Public } from '../../common/decorators/public.decorator'
import type { RequestWithRawBody } from '../../common/raw-body'
import { IntigoWebhookService } from './intigo-webhook.service'

@Controller('webhooks/shipping/intigo')
export class IntigoWebhookController {
  constructor(private readonly webhooks: IntigoWebhookService) {}

  @Public()
  @Post(':accountId')
  @HttpCode(200)
  async ingest(@Param('accountId') accountId: string, @Req() req: RequestWithRawBody) {
    const raw = req.rawBody
    if (!raw?.length) throw new UnauthorizedException('Signature invalide')
    const signature = (req as Request).header('x-webhook-signature') ?? undefined
    // Partner V3.4: Intigo retries up to 3× — dedupe on nid + X-Webhook-Timestamp.
    const webhookTimestamp =
      (req as Request).header('x-webhook-timestamp') ??
      (req as Request).header('X-Webhook-Timestamp') ??
      undefined
    const result = await this.webhooks.ingest(accountId, raw, signature, webhookTimestamp)
    if (!result.accepted) throw new UnauthorizedException('Signature invalide')
    return { ok: true }
  }
}
