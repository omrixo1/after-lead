import { Injectable } from '@nestjs/common'

import {
  BaseChannelAdapter,
  type ChannelIntegrationForAdapter,
  type ChannelOAuthCallbackParams,
  type ChannelOAuthUrlParams,
  type NormalizedOrder,
} from '../base-channel.adapter'
import type {
  ChannelApiClient,
  ChannelOAuthCallbackResult,
  ChannelWebhookRegistrationResult,
} from '../channel-api.types'

/** Client no-op : le canal MANUAL n’expose pas d’API REST externe. */
class ManualChannelApiClient implements ChannelApiClient {
  async get(): Promise<never> {
    throw new Error('MANUAL channel has no REST API client')
  }

  async post(): Promise<never> {
    throw new Error('MANUAL channel has no REST API client')
  }
}

@Injectable()
export class ManualAdapter extends BaseChannelAdapter {
  readonly type = 'MANUAL' as const

  private readonly noopClient = new ManualChannelApiClient()

  normalizeOrder(_orderPayload: Record<string, unknown>): NormalizedOrder {
    throw new Error('Manual adapter normalization is not implemented yet.')
  }

  async fetchOrders(
    _integration: ChannelIntegrationForAdapter,
    _params?: Record<string, string | number | boolean | null | undefined>,
  ): Promise<Record<string, unknown>[]> {
    return []
  }

  async fetchOne(
    _integration: ChannelIntegrationForAdapter,
    _sourceOrderId: string,
  ): Promise<Record<string, unknown> | null> {
    return null
  }

  verifyWebhookSignature(
    _payload: Record<string, unknown>,
    _headers: Record<string, string | string[] | undefined>,
    _integration?: { webhookSecret?: string | null } | null,
    _rawBody?: string | Buffer,
  ): boolean {
    // MANUAL webhooks are rejected at ChannelsController; never accept unsigned payloads.
    return false
  }

  async handleWebhook(args: {
    payload: Record<string, unknown>
    headers: Record<string, string | string[] | undefined>
  }): Promise<{ integrationId?: string; order: Record<string, unknown> } | null> {
    return { order: args.payload }
  }

  getOAuthUrl(_params: ChannelOAuthUrlParams): string {
    return ''
  }

  async handleOAuthCallback(_params: ChannelOAuthCallbackParams): Promise<ChannelOAuthCallbackResult> {
    throw new Error('MANUAL channel does not support OAuth callbacks')
  }

  getApiClient(_integration: ChannelIntegrationForAdapter): ChannelApiClient {
    return this.noopClient
  }

  verifyRequest(_headers: Record<string, string>, _body: unknown): boolean {
    return true
  }

  async registerWebhooks(_params: {
    integration: ChannelIntegrationForAdapter
    backendPublicUrl: string
    webhookSecret: string
  }): Promise<ChannelWebhookRegistrationResult> {
    void _params
    return { registered: [], skipped: [], failed: [] }
  }

  async getRegisteredWebhooks(_integration: ChannelIntegrationForAdapter): Promise<unknown[]> {
    void _integration
    return []
  }

  async deleteWebhook(_integration: ChannelIntegrationForAdapter, _webhookId: string): Promise<void> {
    return
  }
}
