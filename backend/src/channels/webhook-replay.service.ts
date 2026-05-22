import { Injectable, Logger } from '@nestjs/common'

const TTL_MS = 5 * 60 * 1000

type ReplayEntry = { seenAt: number }

/**
 * Anti-replay webhook (mémoire process) — remplacer par Redis en multi-instance.
 */
@Injectable()
export class WebhookReplayService {
  private readonly logger = new Logger(WebhookReplayService.name)
  private readonly seen = new Map<string, ReplayEntry>()

  /** true si l’ID a déjà été traité récemment (ne pas retraiter). */
  isDuplicate(webhookId: string): boolean {
    this.prune()
    const key = webhookId.trim()
    if (!key) return false
    return this.seen.has(key)
  }

  markProcessed(webhookId: string): void {
    const key = webhookId.trim()
    if (!key) return
    this.seen.set(key, { seenAt: Date.now() })
  }

  private prune(): void {
    const cutoff = Date.now() - TTL_MS
    for (const [id, entry] of this.seen) {
      if (entry.seenAt < cutoff) this.seen.delete(id)
    }
  }

  logDuplicate(webhookId: string, channel: string): void {
    this.logger.warn(
      `[WEBHOOK] Duplicate ${channel} webhook id=${webhookId} — ack 200 without reprocessing`,
    )
  }
}
