import { BadRequestException } from '@nestjs/common'
import type { AppConnection } from '@prisma/client'

import { apiMessage } from '../../../common/api-text'
import type {
  AppAdapter,
  AppCatalogMeta,
  AppAuthType,
  AppCategory,
  ConnectInput,
  ConnectResult,
  HeadersMap,
  WebhookEventMeta,
} from '../../core/app-adapter.interface'
import { EMPTY_CAPABILITIES } from '../../core/app-adapter.interface'
import type { NormalizedOrder } from '../../core/normalized-order'

export abstract class ComingSoonAdapter implements AppAdapter {
  abstract readonly key: string
  abstract readonly displayName: string
  abstract readonly logo: string
  abstract readonly category: AppCategory
  readonly section = 'store' as const
  readonly group = 'channel' as const
  abstract readonly authType: AppAuthType
  abstract readonly description: string
  readonly comingSoon = true
  readonly capabilities = EMPTY_CAPABILITIES

  catalogMeta(): AppCatalogMeta {
    return {
      key: this.key,
      displayName: this.displayName,
      logo: this.logo,
      category: this.category,
      section: this.section ?? 'store',
      group: this.group ?? 'channel',
      authType: this.authType,
      description: this.description,
      comingSoon: true,
      capabilities: this.capabilities,
    }
  }

  connect(_input: ConnectInput): Promise<ConnectResult> {
    throw new BadRequestException(apiMessage('apps.comingSoon', { name: this.displayName }))
  }

  async disconnect(_connection: AppConnection): Promise<void> {}

  verifyWebhook(_rawBody: Buffer, _headers: HeadersMap, _connection: AppConnection): boolean {
    return false
  }

  async resolveConnection(_headers: HeadersMap, _params: { connectionId?: string }): Promise<string | null> {
    return null
  }

  getEventMeta(_headers: HeadersMap): WebhookEventMeta {
    return { eventId: '', topic: '' }
  }

  normalizeOrder(_payload: unknown): NormalizedOrder {
    throw new BadRequestException(apiMessage('apps.comingSoon', { name: this.displayName }))
  }
}
