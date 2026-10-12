import {
  BadRequestException,
  Controller,
  HttpCode,
  Param,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common'
import type { Request } from 'express'
import { Prisma } from '@prisma/client'

import { Public } from '../../common/decorators/public.decorator'
import type { RequestWithRawBody } from '../../common/raw-body'
import { PrismaService } from '../../prisma/prisma.service'
import { AppRegistry } from './app-registry'
import { headerValue, requestHeaders } from './app-adapter.interface'

@Controller('webhooks')
export class WebhookIngestController {
  constructor(
    private readonly registry: AppRegistry,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Post(':provider')
  @HttpCode(200)
  ingestProvider(
    @Param('provider') provider: string,
    @Req() req: RequestWithRawBody,
  ) {
    return this.ingest(provider, undefined, req)
  }

  @Public()
  @Post(':provider/:connectionId')
  @HttpCode(200)
  ingestWithConnection(
    @Param('provider') provider: string,
    @Param('connectionId') connectionId: string,
    @Req() req: RequestWithRawBody,
  ) {
    return this.ingest(provider, connectionId, req)
  }

  private async ingest(provider: string, connectionIdParam: string | undefined, req: RequestWithRawBody) {
    const adapter = this.registry.tryGet(provider)
    if (!adapter) throw new BadRequestException('Provider inconnu')

    const rawBody = req.rawBody
    if (!rawBody?.length) throw new BadRequestException('Raw body manquant')

    const headers = requestHeaders(req as Request)
    const connectionId =
      (await adapter.resolveConnection(headers, { connectionId: connectionIdParam })) ??
      connectionIdParam ??
      null

    if (!connectionId) throw new UnauthorizedException('Connexion introuvable')

    const connection = await this.prisma.appConnection.findUnique({ where: { id: connectionId } })
    if (!connection || connection.provider !== provider) {
      throw new UnauthorizedException('Connexion introuvable')
    }

    if (!adapter.verifyWebhook(rawBody, headers, connection)) {
      throw new UnauthorizedException('Signature webhook invalide')
    }

    let body: unknown = req.body
    if (body == null) {
      try {
        body = JSON.parse(rawBody.toString('utf8'))
      } catch {
        body = {}
      }
    }

    if (
      provider === 'woocommerce' &&
      body &&
      typeof body === 'object' &&
      'webhook_id' in (body as object) &&
      !('id' in (body as object))
    ) {
      return { ok: true, ignored: 'ping' }
    }

    const meta = adapter.getEventMeta(headers, body)
    if (!meta.eventId) throw new BadRequestException('eventId manquant')

    try {
      await this.prisma.webhookReceipt.create({
        data: {
          connectionId: connection.id,
          eventId: meta.eventId,
          topic: meta.topic || headerValue(headers, 'x-shopify-topic') || 'unknown',
          payload: body as Prisma.InputJsonValue,
          status: 'PENDING',
        },
      })
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return { ok: true, duplicate: true }
      }
      throw err
    }

    return { ok: true }
  }
}
