import { Injectable, Logger, NotFoundException } from '@nestjs/common'
import { createHash, randomBytes } from 'crypto'

import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import { LotHandoverService } from './lot-handover.service'
import { ManifestShippingService } from './manifest-shipping.service'
import { ShipmentLotsService } from './shipment-lots.service'

export type ExpeditionJobStatus = 'queued' | 'running' | 'done' | 'failed'

export type HandoverJob = {
  id: string
  kind: 'handover'
  tenantId: string
  lotId: string
  status: ExpeditionJobStatus
  handedOver: number
  failed: Array<{ orderId: string; error?: string }>
  missing: Array<{ id: string; ref: string | null; customerName: string }>
  error: string | null
  createdAt: number
  finishedAt: number | null
}

export type ManifestPdfJob = {
  id: string
  kind: 'manifest-pdf'
  tenantId: string
  lotId: string
  manifestId: string
  status: ExpeditionJobStatus
  error: string | null
  downloadPath: string | null
  createdAt: number
  finishedAt: number | null
}

type PdfCacheEntry = { key: string; buf: Buffer; at: number }

const JOB_TTL_MS = 30 * 60_000
const PDF_CACHE_TTL_MS = 15 * 60_000

function newId(prefix: string) {
  return `${prefix}_${randomBytes(10).toString('hex')}`
}

/**
 * Expédition scale jobs: lot handover + async manifest PDF (in-process; no new tables).
 * One HTTP starts the work — never N client calls per parcel.
 */
@Injectable()
export class ExpeditionJobsService {
  private readonly logger = new Logger(ExpeditionJobsService.name)
  private readonly jobs = new Map<string, HandoverJob | ManifestPdfJob>()
  private readonly pdfCache = new Map<string, PdfCacheEntry>()

  constructor(
    private readonly prisma: PrismaService,
    private readonly handover: LotHandoverService,
    private readonly manifests: ManifestShippingService,
    private readonly lots: ShipmentLotsService,
  ) {}

  getJob(tenantId: string, jobId: string): HandoverJob | ManifestPdfJob {
    const job = this.jobs.get(jobId)
    if (!job || job.tenantId !== tenantId) throw new NotFoundException(apiMessage('shipping.lotNotFound'))
    return job
  }

  async wait(tenantId: string, jobId: string, timeoutMs = 180_000): Promise<HandoverJob | ManifestPdfJob> {
    const started = Date.now()
    for (;;) {
      const job = this.getJob(tenantId, jobId)
      if (job.status === 'done' || job.status === 'failed') return job
      if (Date.now() - started > timeoutMs) return job
      await new Promise((r) => setTimeout(r, 40))
    }
  }

  /**
   * Optional contrôle-à-la-remise (`scannedOrderIds` + `detachMissing`) then hand over.
   * `asyncMode`: return job id immediately; otherwise wait until done (compat for FE toast / e2e).
   */
  async startHandover(
    tenantId: string,
    actorUserId: string,
    lotId: string,
    opts?: { scannedOrderIds?: string[]; detachMissing?: boolean; asyncMode?: boolean },
  ): Promise<HandoverJob> {
    const job: HandoverJob = {
      id: newId('hand'),
      kind: 'handover',
      tenantId,
      lotId,
      status: 'queued',
      handedOver: 0,
      failed: [],
      missing: [],
      error: null,
      createdAt: Date.now(),
      finishedAt: null,
    }
    this.jobs.set(job.id, job)
    const run = this.runHandover(job, actorUserId, opts)
    if (opts?.asyncMode) {
      void run
      this.gc()
      return job
    }
    await run
    this.gc()
    return job
  }

  private async runHandover(
    job: HandoverJob,
    actorUserId: string,
    opts?: { scannedOrderIds?: string[]; detachMissing?: boolean },
  ) {
    job.status = 'running'
    try {
      if (opts?.scannedOrderIds?.length) {
        const verified = await this.lots.verifyContents(job.tenantId, job.lotId, opts.scannedOrderIds, {
          detachMissing: opts.detachMissing === true,
          actorUserId,
        })
        job.missing = verified.missing
      }
      const result = await this.handover.handOver(job.tenantId, actorUserId, job.lotId)
      job.handedOver = result.handedOver
      job.failed = result.failed.map((f) => ({ orderId: f.orderId, error: f.error }))
      job.status = 'done'
      job.finishedAt = Date.now()
    } catch (e) {
      job.status = 'failed'
      job.error = e instanceof Error ? e.message : String(e)
      job.finishedAt = Date.now()
      this.logger.warn(`handover job ${job.id} failed: ${job.error}`)
    }
  }

  async startManifestPdf(
    tenantId: string,
    actorUserId: string,
    lotId: string,
    opts?: { asyncMode?: boolean },
  ): Promise<ManifestPdfJob> {
    const job: ManifestPdfJob = {
      id: newId('mpdf'),
      kind: 'manifest-pdf',
      tenantId,
      lotId,
      manifestId: '',
      status: 'queued',
      error: null,
      downloadPath: null,
      createdAt: Date.now(),
      finishedAt: null,
    }
    this.jobs.set(job.id, job)
    const run = this.runPdf(job)
    if (opts?.asyncMode) {
      void run
      this.gc()
      return job
    }
    await run
    this.gc()
    return job
  }

  private async runPdf(job: ManifestPdfJob) {
    job.status = 'running'
    try {
      const { manifestId } = await this.handover.manifestOf(job.tenantId, job.lotId)
      job.manifestId = manifestId
      const cacheKey = await this.cacheKeyFor(job.tenantId, manifestId)
      let buf = this.pdfCache.get(cacheKey)?.buf
      if (!buf) {
        buf = await this.manifests.pdf(job.tenantId, manifestId)
        this.pdfCache.set(cacheKey, { key: cacheKey, buf, at: Date.now() })
      }
      this.pdfCache.set(`job:${job.id}`, { key: cacheKey, buf, at: Date.now() })
      job.downloadPath = `/shipping/expedition-jobs/${job.id}/pdf`
      job.status = 'done'
      job.finishedAt = Date.now()
    } catch (e) {
      job.status = 'failed'
      job.error = e instanceof Error ? e.message : String(e)
      job.finishedAt = Date.now()
      this.logger.warn(`manifest-pdf job ${job.id} failed: ${job.error}`)
    }
  }

  getPdfBuffer(tenantId: string, jobId: string): Buffer {
    const job = this.getJob(tenantId, jobId)
    if (job.kind !== 'manifest-pdf' || job.status !== 'done') {
      throw new NotFoundException(apiMessage('shipping.lotNotFound'))
    }
    const entry = this.pdfCache.get(`job:${jobId}`)
    if (!entry) throw new NotFoundException(apiMessage('shipping.lotNotFound'))
    return entry.buf
  }

  private async cacheKeyFor(tenantId: string, manifestId: string): Promise<string> {
    const m = await this.prisma.shippingManifest.findFirst({
      where: { id: manifestId, tenantId },
      select: {
        id: true,
        updatedAt: true,
        _count: { select: { items: true } },
      },
    })
    if (!m) throw new NotFoundException(apiMessage('shipping.manifestNotFound'))
    const raw = `${m.id}|${m.updatedAt.toISOString()}|${m._count.items}`
    return createHash('sha1').update(raw).digest('hex')
  }

  private gc() {
    const now = Date.now()
    for (const [id, job] of this.jobs) {
      if (now - job.createdAt > JOB_TTL_MS) this.jobs.delete(id)
    }
    for (const [k, e] of this.pdfCache) {
      if (now - e.at > PDF_CACHE_TTL_MS) this.pdfCache.delete(k)
    }
  }
}
