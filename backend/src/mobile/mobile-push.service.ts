import { Injectable } from '@nestjs/common'

import { PrismaService } from '../prisma/prisma.service'

export type PushEventType =
  | 'order_assigned'
  | 'callback_due'
  | 'pick_wave_assigned'
  | 'putaway_tasks'

@Injectable()
export class MobilePushService {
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
   * Enqueue logique (FCM réel branché plus tard).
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
    // Placeholder : log only until FCM credentials are configured.
    if (tokens.length && process.env.FCM_SERVER_KEY) {
      // Future: admin.messaging().sendEachForMulticast(...)
    }
    return { queued: tokens.length, skipped: false }
  }
}
