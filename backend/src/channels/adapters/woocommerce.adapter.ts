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
  ChannelApiEnvelope,
  ChannelOAuthCallbackResult,
  ChannelWebhookRegistrationResult,
} from '../channel-api.types'

/**
 * TODO(WooCommerce) : implémenter `ChannelApiClient` (REST `wp-json/wc/v3/...`).
 * Exemple de synchro commandes :
 * GET {siteUrl}/wp-json/wc/v3/orders?consumer_key=xxx&consumer_secret=xxx&after={updatedAtMin}&per_page=50&status=any
 */
class WooCommerceApiClientStub implements ChannelApiClient {
  async get(_path: string, _params?: Record<string, unknown>): Promise<ChannelApiEnvelope> {
    void _path
    void _params
    throw new Error('WooCommerce API client not implemented yet')
  }

  async post(_path: string, _body: unknown): Promise<ChannelApiEnvelope> {
    void _path
    void _body
    throw new Error('WooCommerce API client not implemented yet')
  }
}

@Injectable()
export class WoocommerceAdapter extends BaseChannelAdapter {
  readonly type = 'WOOCOMMERCE' as const

  private readonly apiStub = new WooCommerceApiClientStub()

  normalizeOrder(_orderPayload: Record<string, unknown>): NormalizedOrder {
    throw new Error('WooCommerce adapter normalization is not implemented yet.')
  }

  async fetchOrders(
    _integration: ChannelIntegrationForAdapter,
    _params?: Record<string, string | number | boolean | null | undefined>,
  ): Promise<Record<string, unknown>[]> {
    /*
     * TODO(WooCommerce): GET {siteUrl}/wp-json/wc/v3/orders
     *   ?consumer_key=xxx&consumer_secret=xxx
     *   &after={updatedAtMin}&per_page=50
     *   &status=any
     */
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
    return false
  }

  async handleWebhook(_args: {
    payload: Record<string, unknown>
    headers: Record<string, string | string[] | undefined>
  }): Promise<{ integrationId?: string; order: Record<string, unknown> } | null> {
    return null
  }

  getOAuthUrl(_params: ChannelOAuthUrlParams): string {
    /*
     * TODO(WooCommerce): construire l’URL d’autorisation OAuth2 / Application Passwords
     * selon la doc WooCommerce REST API.
     */
    void _params
    return ''
  }

  async handleOAuthCallback(_params: ChannelOAuthCallbackParams): Promise<ChannelOAuthCallbackResult> {
    void _params
    throw new Error('WooCommerce OAuth callback not implemented yet')
  }

  getApiClient(_integration: ChannelIntegrationForAdapter): ChannelApiClient {
    void _integration
    return this.apiStub
  }

  verifyRequest(_headers: Record<string, string>, _body: unknown): boolean {
    /*
     * TODO(WooCommerce): vérifier signature webhook Woo (ex. X-WC-Webhook-* ou secret query).
     */
    return false
  }

  async registerWebhooks(_params: {
    integration: ChannelIntegrationForAdapter
    backendPublicUrl: string
    webhookSecret: string
  }): Promise<ChannelWebhookRegistrationResult> {
    /*
     * TODO(WooCommerce): enregistrer webhooks Woo (topics: order.created, order.updated, …)
     * vers `{backendPublicUrl}/webhooks/woocommerce` (ou route unifiée).
     */
    void _params
    return { registered: [], skipped: [], failed: [] }
  }

  async getRegisteredWebhooks(_integration: ChannelIntegrationForAdapter): Promise<unknown[]> {
    void _integration
    return []
  }

  async deleteWebhook(_integration: ChannelIntegrationForAdapter, _webhookId: string): Promise<void> {
    void _integration
    void _webhookId
    return
  }
}
