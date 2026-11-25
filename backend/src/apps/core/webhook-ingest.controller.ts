import {
  BadRequestException,
  Controller,
  HttpCode,
  Logger,
  Param,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common'
import type { Request } from 'express'
import { Prisma } from '@prisma/client'

import { apiMessage } from '../../common/api-text'
import { Public } from '../../common/decorators/public.decorator'
import type { RequestWithRawBody } from '../../common/raw-body'
import { PrismaService } from '../../prisma/prisma.service'
import { AppRegistry } from './app-registry'
import { headerValue, requestHeaders } from './app-adapter.interface'
import { shopDomainMatchesConnection } from './webhook-routing'
import { beginWebhookTiming } from './webhook-timeline'
import { WebhookWorker } from './webhook-worker'

@Controller('webhooks')
export class WebhookIngestController {
  private readonly logger = new Logger(WebhookIngestController.name)

  constructor(
    private readonly registry: AppRegistry,
    private readonly prisma: PrismaService,
    private readonly worker: WebhookWorker,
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
    if (!adapter) throw new BadRequestException(apiMessage('apps.unknownProvider'))

    const rawBody = req.rawBody
    if (!rawBody?.length) throw new BadRequestException(apiMessage('apps.rawBodyMissing'))

    const headers = requestHeaders(req as Request)
    const connectionId =
      (await adapter.resolveConnection(headers, { connectionId: connectionIdParam })) ??
      connectionIdParam ??
      null

    if (!connectionId) throw new UnauthorizedException(apiMessage('inventory.connectionNotFound'))

    const connection = await this.prisma.appConnection.findUnique({ where: { id: connectionId } })
    if (!connection || connection.provider !== provider) {
      throw new UnauthorizedException(apiMessage('inventory.connectionNotFound'))
    }

    // Per-connection route: the shop-domain header (when present) must be this connection's shop.
    // The HMAC below is always checked with THIS connection's own secret — never another's.
    if (
      connectionIdParam &&
      provider === 'shopify' &&
      !shopDomainMatchesConnection(headerValue(headers, 'x-shopify-shop-domain'), connection.externalAccountId)
    ) {
      this.logger.warn(
        `Webhook rejected: shop-domain header does not match connection=${connection.id} provider=${provider}`,
      )
      throw new UnauthorizedException(apiMessage('apps.webhookSignatureInvalid'))
    }

    // APP_UNINSTALLED : accepter même si déjà DISCONNECTED (wipe token).
    const topicHint = headerValue(headers, 'x-shopify-topic').toLowerCase()
    const isUninstall = topicHint.includes('app/uninstalled') || topicHint.includes('app_uninstalled')

    if (connection.status !== 'CONNECTED' && !isUninstall) {
      this.logger.warn(
        `Webhook ignored status=${connection.status} provider=${provider} connection=${connection.id} topic=${topicHint}`,
      )
      return { ok: true, ignored: 'not_connected' }
    }

    if (!adapter.verifyWebhook(rawBody, headers, connection)) {
      throw new UnauthorizedException(apiMessage('apps.webhookSignatureInvalid'))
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
    if (!meta.eventId) throw new BadRequestException(apiMessage('apps.eventIdMissing'))

    const topic = meta.topic || headerValue(headers, 'x-shopify-topic') || 'unknown'
    let receiptId: string
    try {
      const created = await this.prisma.webhookReceipt.create({
        data: {
          connectionId: connection.id,
          eventId: meta.eventId,
          topic,
          payload: body as Prisma.InputJsonValue,
          status: 'PENDING',
        },
        select: { id: true },
      })
      receiptId = created.id
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return { ok: true, duplicate: true }
      }
      throw err
    }

    const payloadObj = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
    const topicLower = topic.toLowerCase()
    if (topicLower.includes('orders/create') || topicLower === 'order.created') {
      beginWebhookTiming({
        receiptId,
        topic,
        shopifyCreatedAt: payloadObj.created_at,
        shopifyTriggeredAt: headerValue(headers, 'x-shopify-triggered-at'),
        externalId: payloadObj.id != null ? String(payloadObj.id) : undefined,
      })
      this.logger.log(
        `Webhook received topic=${topic} ext=${payloadObj.id ?? '?'} ` +
          `triggered=${headerValue(headers, 'x-shopify-triggered-at') || 'n/a'} ` +
          `created_at=${String(payloadObj.created_at ?? 'n/a')} receipt=${receiptId}`,
      )
    }

    void this.prisma.appConnection
      .update({ where: { id: connection.id }, data: { lastWebhookAt: new Date() } })
      .catch(() => undefined)

    // Répondre 200 immédiatement ; traitement en microtask (cron 10s = fallback).
    this.worker.enqueueKick(receiptId)
    return { ok: true }
  }
}
