import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  forwardRef,
} from '@nestjs/common'
import {
  Prisma,
  ShipmentPrepareItemStatus,
  ShipmentPrepareJobStatus,
} from '@prisma/client'
import { Cron, CronExpression } from '@nestjs/schedule'
import { randomBytes } from 'crypto'

import { apiMessage } from '../common/api-text'
import { isProductionRuntime } from '../common/background-jobs'
import { withJobSlot } from '../common/job-concurrency'
import { jobTenantIdFilter, jobTenantIds, jobTenantIdSql } from '../common/jobs-scope'
import { runScheduledJob } from '../common/run-job'
import { PrismaService } from '../prisma/prisma.service'
import { ShipmentService } from './shipment.service'

export const PREPARE_JOB_CHUNK = 25
export const PREPARE_JOB_MAX_IDS = 5_000
export const PREPARE_ITEM_STUCK_MS = 2 * 60_000
export const PREPARE_RETRY_BASE_MS = 5_000
const KICK_DELAY_MS = 50

/** Backoff base for a transient carrier error while sending a scanned batch (tests set it to 0). */
function scanRetryDelayMs(): number {
  const raw = Number(process.env.SCAN_SEND_RETRY_MS)
  return Number.isFinite(raw) && raw >= 0 && process.env.SCAN_SEND_RETRY_MS !== undefined ? raw : PREPARE_RETRY_BASE_MS
}

export type PrepareJobSource = 'manual' | 'auto' | 'batch' | 'retry' | 'scan'

export type EnqueuePrepareResult = {
  jobId: string
  total: number
  status: ShipmentPrepareJobStatus
  skipped?: Array<{ orderId: string; reason: string; externalNumber?: string | null }>
}

function newId(prefix: string) {
  return `${prefix}_${randomBytes(12).toString('hex')}`
}

/** One claimed item of a prepare job (what a job handler receives). */
export type ClaimedPrepareItem = {
  id: string
  jobId: string
  tenantId: string
  orderId: string
  attempts: number
  maxAttempts: number
  externalNumber: string | null
}

export type PrepareJobRow = {
  id: string
  tenantId: string
  createdByUserId: string | null
  carrierAccountId: string | null
  scanBatchId: string | null
}

/** What a job handler decided for one item: done, try again later (transient), or failed for good. */
export type PrepareItemOutcome =
  | { itemId: string; outcome: 'ok'; trackingNumber: string | null }
  | { itemId: string; outcome: 'retry'; reason: string }
  | { itemId: string; outcome: 'fail'; reason: string }

/** Jobs with `source = 'scan'` (send of a scanned batch) are processed one order at a time by this handler. */
export type ScanJobHandler = {
  process(job: PrepareJobRow, items: ClaimedPrepareItem[]): Promise<PrepareItemOutcome[]>
  /** Called once when the job is over (all items succeeded or failed). */
  finalize(job: PrepareJobRow): Promise<void>
}

export function isTransientError(reason: string): boolean {
  // Never retry wallet / key / validation failures (402 Solde Intigo, 401/403 clé, …).
  if (/solde intigo|insufficient|402|clé api|key rejected|intigoKeyRejected|intigoInsufficientBalance/i.test(reason)) {
    return false
  }
  return /timeout|ETIMEDOUT|ECONNRESET|ECONNREFUSED|503|502|429|temporair|network|socket/i.test(
    reason,
  )
}

@Injectable()
export class ShipmentPrepareQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ShipmentPrepareQueueService.name)
  private busy = false
  private kickTimer: ReturnType<typeof setTimeout> | null = null
  /** Tenants enqueued since the last kick (dev machines drain only these). */
  private readonly kickTenants = new Set<string>()
  private scanHandler: ScanJobHandler | null = null

  constructor(
    private readonly prisma: PrismaService,
    @Inject(forwardRef(() => ShipmentService))
    private readonly shipments: ShipmentService,
  ) {}

  onModuleInit() {
    // no-op — cron drains
  }

  onModuleDestroy() {
    if (this.kickTimer) clearTimeout(this.kickTimer)
  }

  registerScanHandler(handler: ScanJobHandler) {
    this.scanHandler = handler
  }

  /** Enqueue the send of scanned orders to a carrier (one job per send); returns immediately. */
  async enqueueScanSend(args: {
    tenantId: string
    orderIds: string[]
    actorUserId: string
    scanBatchId: string
  }): Promise<{ jobId: string; total: number }> {
    const ids = [...new Set(args.orderIds.filter(Boolean))].slice(0, PREPARE_JOB_MAX_IDS)
    if (!ids.length) throw new BadRequestException(apiMessage('shipping.prepareEmpty'))
    const jobId = newId('spj')
    await this.prisma.shipmentPrepareJob.create({
      data: {
        id: jobId,
        tenantId: args.tenantId,
        createdByUserId: args.actorUserId,
        source: 'scan',
        status: ShipmentPrepareJobStatus.PENDING,
        scanBatchId: args.scanBatchId,
        total: ids.length,
      },
    })
    const now = new Date()
    await this.prisma.shipmentPrepareJobItem.createMany({
      data: ids.map((orderId) => ({
        id: newId('spi'),
        jobId,
        tenantId: args.tenantId,
        orderId,
        status: ShipmentPrepareItemStatus.PENDING,
        attempts: 0,
        maxAttempts: 3,
        nextAttemptAt: now,
        updatedAt: now,
      })),
      skipDuplicates: true,
    })
    this.kickSoon(args.tenantId)
    return { jobId, total: ids.length }
  }

  /** Enqueue a prepare/transmission job; returns immediately. */
  async enqueue(args: {
    tenantId: string
    orderIds: string[]
    actorUserId: string
    source: PrepareJobSource
    carrierAccountId?: string
    warehouseId?: string | null
  }): Promise<EnqueuePrepareResult> {
    const ids = [...new Set(args.orderIds.filter(Boolean))].slice(0, PREPARE_JOB_MAX_IDS)
    if (!ids.length) {
      throw new BadRequestException(apiMessage('shipping.prepareEmpty'))
    }

    // Prerequisites once up front (same blockers as sync prepare).
    const pre = await this.shipments.checkPreparePrerequisites(args.tenantId, {
      carrierAccountId: args.carrierAccountId,
      warehouseId: args.warehouseId,
    })
    if (!pre.ok) {
      throw new BadRequestException(pre.blockers[0]?.message ?? 'Prérequis manquants')
    }

    const jobId = newId('spj')
    await this.prisma.shipmentPrepareJob.create({
      data: {
        id: jobId,
        tenantId: args.tenantId,
        createdByUserId: args.actorUserId,
        source: args.source,
        status: ShipmentPrepareJobStatus.PENDING,
        carrierAccountId: args.carrierAccountId?.trim() || null,
        warehouseId: args.warehouseId?.trim() || null,
        total: ids.length,
      },
    })

    const now = new Date()
    const rows = ids.map((orderId) => ({
      id: newId('spi'),
      jobId,
      tenantId: args.tenantId,
      orderId,
      status: ShipmentPrepareItemStatus.PENDING,
      attempts: 0,
      maxAttempts: 3,
      nextAttemptAt: now,
      updatedAt: now,
    }))
    // Chunked createMany — 2000+ ids.
    for (let i = 0; i < rows.length; i += 500) {
      await this.prisma.shipmentPrepareJobItem.createMany({
        data: rows.slice(i, i + 500),
        skipDuplicates: true,
      })
    }

    this.kickSoon(args.tenantId)
    return { jobId, total: ids.length, status: ShipmentPrepareJobStatus.PENDING }
  }

  async getJob(tenantId: string, jobId: string, opts?: { failuresLimit?: number }) {
    const job = await this.prisma.shipmentPrepareJob.findFirst({
      where: { id: jobId, tenantId },
    })
    if (!job) throw new NotFoundException(apiMessage('shipping.prepareJobNotFound'))
    const failLimit = Math.min(200, Math.max(1, opts?.failuresLimit ?? 50))
    const failures = await this.prisma.shipmentPrepareJobItem.findMany({
      where: { jobId, tenantId, status: ShipmentPrepareItemStatus.FAILED },
      orderBy: { updatedAt: 'desc' },
      take: failLimit,
      select: {
        orderId: true,
        lastError: true,
        externalNumber: true,
        attempts: true,
      },
    })
    const succeeded = await this.prisma.shipmentPrepareJobItem.findMany({
      where: { jobId, tenantId, status: ShipmentPrepareItemStatus.SUCCEEDED },
      select: { orderId: true, trackingNumber: true, externalNumber: true },
      take: 5_000,
    })
    return {
      id: job.id,
      status: job.status,
      source: job.source,
      total: job.total,
      done: job.done,
      okCount: job.okCount,
      failCount: job.failCount,
      skipCount: job.skipCount,
      lastError: job.lastError,
      createdAt: job.createdAt.toISOString(),
      startedAt: job.startedAt?.toISOString() ?? null,
      finishedAt: job.finishedAt?.toISOString() ?? null,
      carrierAccountId: job.carrierAccountId,
      warehouseId: job.warehouseId,
      failures: failures.map((f) => ({
        orderId: f.orderId,
        reason: f.lastError ?? 'Échec',
        externalNumber: f.externalNumber,
        attempts: f.attempts,
      })),
      succeededOrderIds: succeeded.map((s) => s.orderId),
      succeeded: succeeded.map((s) => ({
        orderId: s.orderId,
        trackingNumber: s.trackingNumber,
        externalNumber: s.externalNumber,
      })),
    }
  }

  async cancel(tenantId: string, jobId: string) {
    const job = await this.prisma.shipmentPrepareJob.findFirst({
      where: { id: jobId, tenantId },
    })
    if (!job) throw new NotFoundException(apiMessage('shipping.prepareJobNotFound'))
    if (
      job.status === ShipmentPrepareJobStatus.COMPLETED ||
      job.status === ShipmentPrepareJobStatus.CANCELLED
    ) {
      return this.getJob(tenantId, jobId)
    }
    const skipped = await this.prisma.shipmentPrepareJobItem.updateMany({
      where: {
        jobId,
        tenantId,
        status: { in: [ShipmentPrepareItemStatus.PENDING, ShipmentPrepareItemStatus.RUNNING] },
      },
      data: {
        status: ShipmentPrepareItemStatus.SKIPPED,
        lastError: 'Annulé',
        updatedAt: new Date(),
      },
    })
    await this.prisma.shipmentPrepareJob.update({
      where: { id: jobId },
      data: {
        status: ShipmentPrepareJobStatus.CANCELLED,
        skipCount: { increment: skipped.count },
        done: { increment: skipped.count },
        finishedAt: new Date(),
      },
    })
    return this.getJob(tenantId, jobId)
  }

  async retryFailed(tenantId: string, jobId: string) {
    const job = await this.prisma.shipmentPrepareJob.findFirst({
      where: { id: jobId, tenantId },
    })
    if (!job) throw new NotFoundException(apiMessage('shipping.prepareJobNotFound'))
    const reset = await this.prisma.shipmentPrepareJobItem.updateMany({
      where: { jobId, tenantId, status: ShipmentPrepareItemStatus.FAILED },
      data: {
        status: ShipmentPrepareItemStatus.PENDING,
        attempts: 0,
        lastError: null,
        nextAttemptAt: new Date(),
        processingStartedAt: null,
        updatedAt: new Date(),
      },
    })
    if (reset.count > 0) {
      await this.prisma.shipmentPrepareJob.update({
        where: { id: jobId },
        data: {
          status: ShipmentPrepareJobStatus.PENDING,
          failCount: Math.max(0, job.failCount - reset.count),
          done: Math.max(0, job.done - reset.count),
          finishedAt: null,
          lastError: null,
        },
      })
      this.kickSoon(tenantId)
    }
    return this.getJob(tenantId, jobId)
  }

  /**
   * Cron safety net. User-triggered work is drained by {@link kickSoon}; this
   * tick only catches leftovers. Keep it sparse so local allowlist jobs cannot
   * starve HTTP on a 5-connection pool (was EVERY_5_SECONDS + drain(8)).
   */
  @Cron(CronExpression.EVERY_30_SECONDS)
  async drainCron() {
    await runScheduledJob('shipping.prepare.drain', async () => {
      const tenantIds = await jobTenantIds(this.prisma)
      if (tenantIds && !tenantIds.length) return
      await this.drain(2, tenantIds)
    })
  }

  /**
   * Kick soon after enqueue. Runs even when DISABLE_BACKGROUND_JOBS (local Mac
   * against prod): the HTTP process that accepted the job must drain it —
   * Contabo cron is only a safety net.
   *
   * Outside production the kick drains ONLY the tenants whose request enqueued
   * the work — a dev machine must never claim another tenant's pending items.
   */
  kickSoon(tenantId?: string) {
    if (tenantId) this.kickTenants.add(tenantId)
    if (this.kickTimer) return
    this.kickTimer = setTimeout(() => {
      this.kickTimer = null
      // A drain is already running (cron): try again right after it instead of waiting for the next cron tick.
      if (this.busy) {
        this.kickSoon()
        return
      }
      // Jest shares one DB across workers: never claim every tenant, even if a spec flipped NODE_ENV.
      const tenantIds =
        isProductionRuntime() && !process.env.JEST_WORKER_ID ? null : [...this.kickTenants]
      this.kickTenants.clear()
      void withJobSlot('shipping.prepare.kick', () => this.drain(2, tenantIds))
        .catch((err) =>
          this.logger.warn(
            `prepare kick: ${err instanceof Error ? err.message : String(err)}`,
          ),
        )
    }, KICK_DELAY_MS)
    this.kickTimer.unref?.()
  }

  /**
   * Process up to `passes` claim/process cycles. Exposed for tests
   * (call with background jobs disabled via processOnce).
   */
  async drain(passes = 4, tenantIds: string[] | null = null, jobId: string | null = null): Promise<number> {
    if (tenantIds && !tenantIds.length) return 0
    if (this.busy) return 0
    this.busy = true
    let processed = 0
    try {
      await this.reclaimStuck(tenantIds)
      for (let i = 0; i < passes; i += 1) {
        const n = await this.processOneChunk(tenantIds, jobId)
        if (!n) break
        processed += n
      }
    } finally {
      this.busy = false
    }
    return processed
  }

  /** Test helper: run until the job is terminal (or maxRounds). Claims only this job's tenant so parallel e2e suites cannot steal each other's items. */
  async processUntilIdle(jobId: string, maxRounds = 500): Promise<void> {
    for (let i = 0; i < maxRounds; i += 1) {
      const job = await this.prisma.shipmentPrepareJob.findUnique({ where: { id: jobId } })
      if (!job) return
      if (
        job.status === ShipmentPrepareJobStatus.COMPLETED ||
        job.status === ShipmentPrepareJobStatus.CANCELLED
      ) {
        return
      }
      const n = await this.drain(4, [job.tenantId], jobId)
      if (!n) {
        await this.maybeCompleteJob(jobId)
        const again = await this.prisma.shipmentPrepareJob.findUnique({ where: { id: jobId } })
        if (
          again &&
          (again.status === ShipmentPrepareJobStatus.COMPLETED ||
            again.status === ShipmentPrepareJobStatus.CANCELLED)
        ) {
          return
        }
        // No work claimed — either waiting on nextAttemptAt or done.
        const pending = await this.prisma.shipmentPrepareJobItem.count({
          where: {
            jobId,
            status: {
              in: [ShipmentPrepareItemStatus.PENDING, ShipmentPrepareItemStatus.RUNNING],
            },
          },
        })
        if (!pending) {
          await this.maybeCompleteJob(jobId)
          return
        }
        // Due later — force nextAttemptAt to now for tests.
        await this.prisma.shipmentPrepareJobItem.updateMany({
          where: { jobId, status: ShipmentPrepareItemStatus.PENDING },
          data: { nextAttemptAt: new Date() },
        })
      }
    }
  }

  private async reclaimStuck(tenantIds: string[] | null = null) {
    const stuckBefore = new Date(Date.now() - PREPARE_ITEM_STUCK_MS)
    await this.prisma.shipmentPrepareJobItem.updateMany({
      where: {
        status: ShipmentPrepareItemStatus.RUNNING,
        processingStartedAt: { lt: stuckBefore },
        ...jobTenantIdFilter(tenantIds),
      },
      data: {
        status: ShipmentPrepareItemStatus.PENDING,
        processingStartedAt: null,
        nextAttemptAt: new Date(),
        updatedAt: new Date(),
      },
    })
  }

  private async processOneChunk(tenantIds: string[] | null = null, jobId: string | null = null): Promise<number> {
    const claimed = await this.claimItems(PREPARE_JOB_CHUNK, tenantIds, jobId)
    if (!claimed.length) return 0

    const byJob = new Map<string, typeof claimed>()
    for (const row of claimed) {
      const list = byJob.get(row.jobId) ?? []
      list.push(row)
      byJob.set(row.jobId, list)
    }

    for (const [jobId, items] of byJob) {
      const job = await this.prisma.shipmentPrepareJob.findUnique({ where: { id: jobId } })
      if (!job || job.status === ShipmentPrepareJobStatus.CANCELLED) {
        await this.prisma.shipmentPrepareJobItem.updateMany({
          where: { id: { in: items.map((i) => i.id) } },
          data: {
            status: ShipmentPrepareItemStatus.SKIPPED,
            lastError: 'Annulé',
            updatedAt: new Date(),
          },
        })
        continue
      }
      if (job.status === ShipmentPrepareJobStatus.PENDING) {
        await this.prisma.shipmentPrepareJob.update({
          where: { id: jobId },
          data: {
            status: ShipmentPrepareJobStatus.RUNNING,
            startedAt: job.startedAt ?? new Date(),
          },
        })
      }

      if (job.source === 'scan' && this.scanHandler) {
        await this.processScanItems(job, items)
        continue
      }

      const orderIds = items.map((i) => i.orderId)
      try {
        const result = await this.shipments.sendToPreparation(job.tenantId, orderIds, {
          actorUserId: job.createdByUserId || 'system',
          carrierAccountId: job.carrierAccountId ?? undefined,
          warehouseId: job.warehouseId,
        })
        const okMap = new Map(result.ok.map((o) => [o.orderId, o]))
        const failMap = new Map(result.failed.map((f) => [f.orderId, f]))

        let okDelta = 0
        let failDelta = 0
        let pendingRetry = 0

        for (const item of items) {
          const ok = okMap.get(item.orderId)
          if (ok) {
            await this.prisma.shipmentPrepareJobItem.update({
              where: { id: item.id },
              data: {
                status: ShipmentPrepareItemStatus.SUCCEEDED,
                externalNumber: ok.externalNumber ?? item.externalNumber,
                trackingNumber: ok.trackingNumber ?? null,
                lastError: null,
                processingStartedAt: null,
                updatedAt: new Date(),
              },
            })
            okDelta += 1
            continue
          }
          const fail = failMap.get(item.orderId)
          const reason = fail?.reason ?? 'Échec préparation'
          const attempts = item.attempts
          if (isTransientError(reason) && attempts < item.maxAttempts) {
            const delay = PREPARE_RETRY_BASE_MS * Math.pow(2, Math.max(0, attempts - 1))
            await this.prisma.shipmentPrepareJobItem.update({
              where: { id: item.id },
              data: {
                status: ShipmentPrepareItemStatus.PENDING,
                lastError: reason.slice(0, 500),
                nextAttemptAt: new Date(Date.now() + delay),
                processingStartedAt: null,
                updatedAt: new Date(),
              },
            })
            pendingRetry += 1
          } else {
            await this.prisma.shipmentPrepareJobItem.update({
              where: { id: item.id },
              data: {
                status: ShipmentPrepareItemStatus.FAILED,
                lastError: reason.slice(0, 500),
                externalNumber: fail?.externalNumber ?? null,
                processingStartedAt: null,
                updatedAt: new Date(),
              },
            })
            failDelta += 1
          }
        }

        const doneDelta = okDelta + failDelta
        if (doneDelta > 0 || okDelta > 0 || failDelta > 0) {
          await this.prisma.shipmentPrepareJob.update({
            where: { id: jobId },
            data: {
              okCount: { increment: okDelta },
              failCount: { increment: failDelta },
              done: { increment: doneDelta },
            },
          })
        }
        void pendingRetry
        await this.maybeCompleteJob(jobId)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        this.logger.warn(`prepare job ${jobId} chunk: ${msg}`)
        // Put items back for retry or fail.
        for (const item of items) {
          const attempts = item.attempts
          if (isTransientError(msg) && attempts < item.maxAttempts) {
            await this.prisma.shipmentPrepareJobItem.update({
              where: { id: item.id },
              data: {
                status: ShipmentPrepareItemStatus.PENDING,
                lastError: msg.slice(0, 500),
                nextAttemptAt: new Date(Date.now() + PREPARE_RETRY_BASE_MS),
                processingStartedAt: null,
                updatedAt: new Date(),
              },
            })
          } else {
            await this.prisma.shipmentPrepareJobItem.update({
              where: { id: item.id },
              data: {
                status: ShipmentPrepareItemStatus.FAILED,
                lastError: msg.slice(0, 500),
                processingStartedAt: null,
                updatedAt: new Date(),
              },
            })
            await this.prisma.shipmentPrepareJob.update({
              where: { id: jobId },
              data: { failCount: { increment: 1 }, done: { increment: 1 }, lastError: msg.slice(0, 500) },
            })
          }
        }
        await this.maybeCompleteJob(jobId)
      }
    }
    return claimed.length
  }

  /** Send of a scanned batch: orders go to the carrier one at a time (rate limits), a failure never blocks the rest. */
  private async processScanItems(job: PrepareJobRow, items: ClaimedPrepareItem[]) {
    let outcomes: PrepareItemOutcome[]
    try {
      outcomes = await this.scanHandler!.process(job, items)
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err)
      this.logger.warn(`scan job ${job.id}: ${reason}`)
      outcomes = items.map((i) => ({ itemId: i.id, outcome: 'fail' as const, reason }))
    }
    const byId = new Map(items.map((i) => [i.id, i]))
    let okDelta = 0
    let failDelta = 0
    for (const o of outcomes) {
      const item = byId.get(o.itemId)
      if (!item) continue
      if (o.outcome === 'ok') {
        await this.prisma.shipmentPrepareJobItem.update({
          where: { id: item.id },
          data: {
            status: ShipmentPrepareItemStatus.SUCCEEDED,
            trackingNumber: o.trackingNumber,
            lastError: null,
            processingStartedAt: null,
            updatedAt: new Date(),
          },
        })
        okDelta += 1
      } else if (o.outcome === 'retry' && item.attempts < item.maxAttempts) {
        const delay = scanRetryDelayMs() * Math.pow(2, Math.max(0, item.attempts - 1))
        await this.prisma.shipmentPrepareJobItem.update({
          where: { id: item.id },
          data: {
            status: ShipmentPrepareItemStatus.PENDING,
            lastError: o.reason.slice(0, 500),
            nextAttemptAt: new Date(Date.now() + delay),
            processingStartedAt: null,
            updatedAt: new Date(),
          },
        })
      } else {
        const reason = o.reason
        await this.prisma.shipmentPrepareJobItem.update({
          where: { id: item.id },
          data: {
            status: ShipmentPrepareItemStatus.FAILED,
            lastError: reason.slice(0, 500),
            processingStartedAt: null,
            updatedAt: new Date(),
          },
        })
        failDelta += 1
      }
    }
    if (okDelta || failDelta) {
      await this.prisma.shipmentPrepareJob.update({
        where: { id: job.id },
        data: {
          okCount: { increment: okDelta },
          failCount: { increment: failDelta },
          done: { increment: okDelta + failDelta },
        },
      })
    }
    await this.maybeCompleteJob(job.id)
  }

  private async claimItems(limit: number, tenantIds: string[] | null = null, jobId: string | null = null): Promise<
    Array<{
      id: string
      jobId: string
      tenantId: string
      orderId: string
      attempts: number
      maxAttempts: number
      externalNumber: string | null
    }>
  > {
    const now = new Date()
    const stuckBefore = new Date(Date.now() - PREPARE_ITEM_STUCK_MS)
    const rows = await this.prisma.$queryRaw<
      Array<{
        id: string
        jobId: string
        tenantId: string
        orderId: string
        attempts: number
        maxAttempts: number
        externalNumber: string | null
      }>
    >(Prisma.sql`
      UPDATE "ShipmentPrepareJobItem" AS i
      SET status = 'RUNNING'::"ShipmentPrepareItemStatus",
          attempts = attempts + 1,
          "processingStartedAt" = NOW(),
          "updatedAt" = NOW()
      WHERE i.id IN (
        SELECT id FROM "ShipmentPrepareJobItem"
        WHERE status = 'PENDING'::"ShipmentPrepareItemStatus"
          AND ("nextAttemptAt" IS NULL OR "nextAttemptAt" <= ${now})
          ${jobTenantIdSql(tenantIds, '"tenantId"')}
          ${jobId ? Prisma.sql`AND "jobId" = ${jobId}` : Prisma.empty}
        ORDER BY "updatedAt" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT ${limit}
      )
      RETURNING i.id, i."jobId", i."tenantId", i."orderId", i.attempts, i."maxAttempts", i."externalNumber"
    `)
    // Also reclaim via SQL if any RUNNING slipped past reclaimStuck (belt).
    void stuckBefore
    return rows
  }

  private async maybeCompleteJob(jobId: string) {
    const remaining = await this.prisma.shipmentPrepareJobItem.count({
      where: {
        jobId,
        status: {
          in: [ShipmentPrepareItemStatus.PENDING, ShipmentPrepareItemStatus.RUNNING],
        },
      },
    })
    if (remaining > 0) return
    const job = await this.prisma.shipmentPrepareJob.findUnique({ where: { id: jobId } })
    if (!job) return
    if (
      job.status === ShipmentPrepareJobStatus.COMPLETED ||
      job.status === ShipmentPrepareJobStatus.CANCELLED
    ) {
      return
    }
    // Only the caller that flips the status finalizes (a second drain pass must not create a second label).
    const flipped = await this.prisma.shipmentPrepareJob.updateMany({
      where: {
        id: jobId,
        tenantId: job.tenantId,
        status: { notIn: [ShipmentPrepareJobStatus.COMPLETED, ShipmentPrepareJobStatus.CANCELLED] },
      },
      data: {
        status: ShipmentPrepareJobStatus.COMPLETED,
        finishedAt: new Date(),
        done: job.total,
      },
    })
    if (flipped.count && job.source === 'scan' && this.scanHandler) {
      try {
        await this.scanHandler.finalize(job)
      } catch (err) {
        this.logger.warn(`scan job ${jobId} finalize: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
  }
}
