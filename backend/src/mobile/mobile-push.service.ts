import { Injectable, Logger } from '@nestjs/common'

import { PrismaService } from '../prisma/prisma.service'
import {
  isFcmConfigured,
  logFcmNoopOnce,
  sendFcmHttpV1,
} from './fcm-http-v1'

export type PushEventType =
  | 'order_assigned'
  | 'callback_due'
  | 'pick_wave_assigned'
  | 'putaway_tasks'

@Injectable()
export class MobilePushService {
  private readonly logger = new Logger(MobilePushService.name)

  constructor(private readonly prisma: PrismaService) {}

  async register(args: {
    userId: string
    sessionId?: string
    token: string
    platform: string
  }) {
    await this.prisma.devicePushToken.upsert({
      where: {
        userId_token: { userId: args.userId, token: args.token },
      },
      create: {
        userId: args.userId,
        sessionId: args.sessionId,
        token: args.token,
        platform: args.platform,
      },
      update: {
        sessionId: args.sessionId,
        platform: args.platform,
      },
    })
    return { ok: true as const }
  }

  async unregister(userId: string, token: string) {
    await this.prisma.devicePushToken.deleteMany({
      where: { userId, token },
    })
    return { ok: true as const }
  }

  async listTokens(userId: string) {
    return this.prisma.devicePushToken.findMany({
      where: { userId },
      select: { id: true, platform: true, token: true, updatedAt: true },
    })
  }

  /**
   * Envoi FCM HTTP v1 (service account). No-op loggé une fois si non configuré.
   * Respecte UserPreference.notifications JSON si présent.
   */
  async notifyUser(args: {
    userId: string
    event: PushEventType
    title: string
    body: string
    data?: Record<string, string>
  }): Promise<{ queued: number; skipped: boolean }> {
    const pref = await this.prisma.userPreference.findUnique({
      where: { userId: args.userId },
      select: { notifications: true },
    })
    const map = (pref?.notifications ?? {}) as Record<string, { push?: boolean }>
    if (map[args.event]?.push === false) {
      return { queued: 0, skipped: true }
    }
    const tokens = await this.listTokens(args.userId)
    if (!tokens.length) {
      return { queued: 0, skipped: false }
    }

    if (!isFcmConfigured()) {
      logFcmNoopOnce((msg) => this.logger.warn(msg))
      return { queued: 0, skipped: false }
    }

    let sent = 0
    for (const row of tokens) {
      try {
        await sendFcmHttpV1({
          token: row.token,
          title: args.title,
          body: args.body,
          data: { event: args.event, ...(args.data ?? {}) },
        })
        sent += 1
      } catch (err) {
        this.logger.warn(
          `FCM send failed for token ${row.id}: ${err instanceof Error ? err.message : String(err)}`,
        )
      }
    }
    return { queued: sent, skipped: false }
  }
}
