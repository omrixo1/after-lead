import { Controller, HttpCode, Param, Post, Req, UnauthorizedException } from '@nestjs/common'
import type { Request } from 'express'

import { Public } from '../../common/decorators/public.decorator'
import type { RequestWithRawBody } from '../../common/raw-body'
import { ShipperService } from './shipper.service'

@Controller('webhooks/fulfillment/shipper')
export class ShipperWebhookController {
  constructor(private readonly shipper: ShipperService) {}

  @Public()
  @Post(':accountId')
  @HttpCode(200)
  async ingest(@Param('accountId') accountId: string, @Req() req: RequestWithRawBody) {
    const raw = req.rawBody
    if (!raw?.length) throw new UnauthorizedException('Signature invalide')
    const signature = (req as Request).header('x-shipper-signature') ?? undefined
    const result = await this.shipper.ingestWebhook(accountId, raw, signature)
    if (!result.accepted) throw new UnauthorizedException('Signature invalide')
    return { ok: true }
  }
}
