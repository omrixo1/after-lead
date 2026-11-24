import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'

import { backgroundJobsEnabled } from '../common/background-jobs'
import { jobTenantIdFilter, jobTenantIds } from '../common/jobs-scope'
import { runScheduledJob } from '../common/run-job'
import { AgentPresenceStatus, OrderStatus } from '@prisma/client'
import { EventEmitter } from 'events'

import { PrismaService } from '../prisma/prisma.service'

export type OrderAvailablePayload = {
  type: 'order.available'
  tenantId: string
  orderId?: string
  reason: 'created' | 'callback_due' | 'lock_released' | 'eligible'
  at: string
}

export type PresencePayload = {
  type: 'agent.presence'
  tenantId: string
  userId: string
  status: AgentPresenceStatus | string
  at: string
}

export type SupervisorPayload =
  | OrderAvailablePayload
  | PresencePayload
  | { type: 'lock.changed'; tenantId: string; at: string }
  | { type: 'queue.stats'; tenantId: string; at: string }

type Listener = (payload: SupervisorPayload) => void

/**
 * Bus in-process pour SSE file d’appels + supervision.
 * Les clients appellent toujours GET /confirmation/next pour prendre le lock
 * (pas d’attribution d’orderId via SSE → multi-agent safe).
 */
@Injectable()
export class ConfirmationQueueEventsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ConfirmationQueueEventsService.name)
  private readonly bus = new EventEmitter()
  private dueTimer: ReturnType<typeof setInterval> | null = null
  private readonly lastDueEmit = new Map<string, number>()

  constructor(private readonly prisma: PrismaService) {
    this.bus.setMaxListeners(200)
  }

  onModuleInit() {
    if (!backgroundJobsEnabled()) return
    // 30s — was 15s; setInterval (not Nest Schedule) so must self-guard via runScheduledJob.
    this.dueTimer = setInterval(() => {
      void runScheduledJob('confirmation.scanDue', async () => {
        await this.scanDueCallbacks().catch((err) =>
          this.logger.warn(`scanDueCallbacks: ${err instanceof Error ? err.message : String(err)}`),
        )
      })
    }, 30_000)
  }

  onModuleDestroy() {
    if (this.dueTimer) clearInterval(this.dueTimer)
    this.bus.removeAllListeners()
  }

  notifyOrderAvailable(
    tenantId: string,
    opts?: { orderId?: string; reason?: OrderAvailablePayload['reason'] },
  ) {
    const payload: OrderAvailablePayload = {
      type: 'order.available',
      tenantId,
      orderId: opts?.orderId,
      reason: opts?.reason ?? 'eligible',
      at: new Date().toISOString(),
    }
    this.bus.emit(this.key(tenantId), payload)
    this.bus.emit(this.supervisorKey(tenantId), payload)
    this.bus.emit(this.supervisorKey(tenantId), {
      type: 'lock.changed',
      tenantId,
      at: payload.at,
    })
  }

  notifyPresence(
    tenantId: string,
    opts: { userId: string; status: AgentPresenceStatus | string },
  ) {
    const payload: PresencePayload = {
      type: 'agent.presence',
      tenantId,
      userId: opts.userId,
      status: opts.status,
      at: new Date().toISOString(),
    }
    this.bus.emit(this.supervisorKey(tenantId), payload)
  }

  subscribe(tenantId: string, listener: Listener): () => void {
    const k = this.key(tenantId)
    this.bus.on(k, listener)
    return () => this.bus.off(k, listener)
  }

  subscribeSupervisor(tenantId: string, listener: Listener): () => void {
    const k = this.supervisorKey(tenantId)
    this.bus.on(k, listener)
    return () => this.bus.off(k, listener)
  }

  private key(tenantId: string) {
    return `tenant:${tenantId}`
  }

  private supervisorKey(tenantId: string) {
    return `supervisor:${tenantId}`
  }

  /** Rappels dus (POSTPONED + callbackAt ≤ now) → ping tenants concernés. */
  private async scanDueCallbacks() {
    const now = new Date()
    // Dev machines: only JOBS_TENANT_ALLOWLIST tenants (see jobs-scope).
    const tenantIds = await jobTenantIds(this.prisma)
    if (tenantIds && !tenantIds.length) return
    const rows = await this.prisma.order.findMany({
      where: {
        isCod: true,
        unreachableAt: null,
        status: OrderStatus.POSTPONED,
        callbackAt: { lte: now },
        ...jobTenantIdFilter(tenantIds),
      },
      select: { tenantId: true, id: true },
      take: 200,
      orderBy: { callbackAt: 'asc' },
    })
    const byTenant = new Map<string, string>()
    for (const r of rows) {
      if (!byTenant.has(r.tenantId)) byTenant.set(r.tenantId, r.id)
    }
    const t = Date.now()
    for (const [tenantId, orderId] of byTenant) {
      const prev = this.lastDueEmit.get(tenantId) ?? 0
      if (t - prev < 10_000) continue
      this.lastDueEmit.set(tenantId, t)
      this.notifyOrderAvailable(tenantId, { orderId, reason: 'callback_due' })
    }
  }
}
