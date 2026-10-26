import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import {
  BugReportAttachmentKind,
  BugReportPriority,
  BugReportStatus,
  Prisma,
} from '@prisma/client'

import { PlatformAuditService } from '../platform-admin/platform-audit.service'
import { NotificationsService } from '../apps/core/notifications.service'
import { PrismaService } from '../prisma/prisma.service'

import {
  BUG_REPORT_LIMITS,
  sanitizeBugContext,
} from './bug-report-context.util'
import { BugReportStorageService } from './bug-report-storage.service'

export type BugReportFileInput = {
  kind: BugReportAttachmentKind
  fileName: string
  mimeType: string
  buffer: Buffer
}

@Injectable()
export class BugReportsService {
  private readonly logger = new Logger(BugReportsService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: BugReportStorageService,
    private readonly audit: PlatformAuditService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
  ) {}

  async assertRateLimit(userId: string) {
    const since = new Date(Date.now() - 60 * 60_000)
    const count = await this.prisma.bugReport.count({
      where: { userId, createdAt: { gte: since } },
    })
    if (count >= BUG_REPORT_LIMITS.maxReportsPerHour) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Trop de signalements — réessayez dans une heure.',
          retryAfter: 3600,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      )
    }
  }

  private validateFiles(files: BugReportFileInput[]) {
    const extras = files.filter((f) => f.kind === BugReportAttachmentKind.EXTRA)
    if (extras.length > BUG_REPORT_LIMITS.maxExtraAttachments) {
      throw new BadRequestException(
        `Maximum ${BUG_REPORT_LIMITS.maxExtraAttachments} pièces jointes images`,
      )
    }
    for (const f of files) {
      const max =
        f.kind === BugReportAttachmentKind.AUDIO
          ? BUG_REPORT_LIMITS.maxAudioBytes
          : BUG_REPORT_LIMITS.maxFileBytes
      if (f.buffer.length > max) {
        throw new BadRequestException(
          `Fichier trop volumineux (${f.fileName}, max ${Math.round(max / 1024 / 1024)} Mo)`,
        )
      }
      if (f.kind === BugReportAttachmentKind.AUDIO) {
        if (!BUG_REPORT_LIMITS.allowedAudioMimes.has(f.mimeType)) {
          throw new BadRequestException(`Type audio non supporté: ${f.mimeType}`)
        }
      } else if (!BUG_REPORT_LIMITS.allowedImageMimes.has(f.mimeType)) {
        throw new BadRequestException(`Type image non supporté: ${f.mimeType}`)
      }
    }
  }

  private async nextRef(): Promise<string> {
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.bugReportSeq.upsert({
        where: { id: 1 },
        create: { id: 1, value: 1 },
        update: { value: { increment: 1 } },
      })
      return tx.bugReportSeq.findUniqueOrThrow({ where: { id: 1 } })
    })
    return `BUG-${String(updated.value).padStart(4, '0')}`
  }

  async create(args: {
    userId: string
    tenantId: string | null
    description: string
    contextRaw?: unknown
    requestIdHint?: string | null
    pageUrl?: string | null
    pageTitle?: string | null
    sourceApp: 'app' | 'admin'
    files: BugReportFileInput[]
    auditMeta?: { ip?: string | null; userAgent?: string | null }
  }) {
    const description = (args.description || '').trim()
    if (!description) throw new BadRequestException('Description requise')
    if (description.length > BUG_REPORT_LIMITS.maxDescriptionChars) {
      throw new BadRequestException('Description trop longue')
    }

    await this.assertRateLimit(args.userId)
    this.validateFiles(args.files)

    const contextJson = sanitizeBugContext(args.contextRaw) as Prisma.InputJsonValue
    const ref = await this.nextRef()
    const scope = args.tenantId || `user-${args.userId}`

    const stored: Array<{
      kind: BugReportAttachmentKind
      fileName: string
      mimeType: string
      storageKey: string
      sizeBytes: number
    }> = []
    for (const f of args.files) {
      const put = await this.storage.putPrivate({
        scope,
        fileName: f.fileName,
        mimeType: f.mimeType,
        buffer: f.buffer,
      })
      stored.push({
        kind: f.kind,
        fileName: f.fileName.slice(0, 180),
        mimeType: f.mimeType,
        storageKey: put.storageKey,
        sizeBytes: put.sizeBytes,
      })
    }

    const report = await this.prisma.bugReport.create({
      data: {
        ref,
        tenantId: args.tenantId,
        userId: args.userId,
        description,
        contextJson,
        requestIdHint: args.requestIdHint?.slice(0, 64) || null,
        pageUrl: args.pageUrl?.slice(0, 1000) || null,
        pageTitle: args.pageTitle?.slice(0, 300) || null,
        sourceApp: args.sourceApp,
        attachments: { create: stored },
      },
      include: { attachments: true },
    })

    await this.audit.record({
      actorUserId: args.userId,
      tenantId: args.tenantId,
      action: 'BUG_REPORT_CREATED',
      targetType: 'BugReport',
      targetId: report.id,
      description: `Signalement ${ref}`,
      metadata: {
        ref,
        attachmentCount: stored.length,
        sourceApp: args.sourceApp,
      },
      ip: args.auditMeta?.ip,
      userAgent: args.auditMeta?.userAgent,
    })

    void this.notifyNewReport(report.ref, args.tenantId, description).catch((err) =>
      this.logger.warn(`notify new bug report failed: ${err instanceof Error ? err.message : err}`),
    )

    return {
      id: report.id,
      ref: report.ref,
      status: report.status,
      createdAt: report.createdAt,
    }
  }

  private async notifyNewReport(ref: string, tenantId: string | null, description: string) {
    await this.notifications.notifyPlatformAdmins({
      type: 'bug_report',
      title: `Nouveau signalement ${ref}`,
      body: description.slice(0, 280),
      href: `/bug-reports/${ref}`,
      emailSubject: `[After Lead] ${ref} — nouveau signalement`,
      meta: { ref, tenantId },
    })

    const webhook = this.config.get<string>('BUG_REPORT_WEBHOOK_URL')?.trim()
    if (webhook) {
      try {
        await fetch(webhook, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            type: 'bug_report.new',
            ref,
            tenantId,
            preview: description.slice(0, 200),
          }),
        })
      } catch (err) {
        this.logger.warn(`BUG_REPORT_WEBHOOK_URL failed: ${err instanceof Error ? err.message : err}`)
      }
    }
  }

  async list(query: {
    status?: BugReportStatus
    priority?: BugReportPriority
    tenantId?: string
    page?: number
    pageSize?: number
    q?: string
  }) {
    const page = Math.max(1, query.page ?? 1)
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25))
    const where: Prisma.BugReportWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.tenantId ? { tenantId: query.tenantId } : {}),
      ...(query.q?.trim()
        ? {
            OR: [
              { ref: { contains: query.q.trim(), mode: 'insensitive' } },
              { description: { contains: query.q.trim(), mode: 'insensitive' } },
              { pageUrl: { contains: query.q.trim(), mode: 'insensitive' } },
              { user: { email: { contains: query.q.trim(), mode: 'insensitive' } } },
            ],
          }
        : {}),
    }

    const [total, rows] = await Promise.all([
      this.prisma.bugReport.count({ where }),
      this.prisma.bugReport.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          ref: true,
          status: true,
          priority: true,
          pageUrl: true,
          pageTitle: true,
          description: true,
          sourceApp: true,
          createdAt: true,
          tenantId: true,
          tenant: { select: { id: true, name: true, slug: true } },
          user: { select: { id: true, email: true, fullName: true } },
        },
      }),
    ])

    return { total, page, pageSize, rows }
  }

  async getByIdOrRef(idOrRef: string) {
    const report = await this.prisma.bugReport.findFirst({
      where: {
        OR: [{ id: idOrRef }, { ref: idOrRef.toUpperCase() }],
      },
      include: {
        tenant: { select: { id: true, name: true, slug: true } },
        user: { select: { id: true, email: true, fullName: true, platformRole: true } },
        attachments: { orderBy: { createdAt: 'asc' } },
        notes: {
          orderBy: { createdAt: 'asc' },
          include: { author: { select: { id: true, email: true, fullName: true } } },
        },
      },
    })
    if (!report) throw new NotFoundException('Signalement introuvable')

    const requestIds = new Set<string>()
    if (report.requestIdHint) requestIds.add(report.requestIdHint)
    const ctx = report.contextJson as { apiCalls?: Array<{ requestId?: string | null }> } | null
    for (const c of ctx?.apiCalls ?? []) {
      if (c.requestId) requestIds.add(c.requestId)
    }

    const linkedErrors =
      requestIds.size > 0
        ? await this.prisma.aiErrorEvent.findMany({
            where: { requestId: { in: [...requestIds] } },
            orderBy: { createdAt: 'desc' },
            take: 20,
            select: {
              id: true,
              requestId: true,
              code: true,
              message: true,
              feature: true,
              createdAt: true,
              tenantId: true,
            },
          })
        : []

    return {
      ...report,
      attachments: report.attachments.map((a) => ({
        ...a,
        url: this.storage.signedUrl(a.storageKey),
      })),
      linkedApiErrors: linkedErrors,
    }
  }

  async updateStatus(
    idOrRef: string,
    data: {
      status?: BugReportStatus
      priority?: BugReportPriority
      merchantReply?: string | null
    },
    actorUserId: string,
    auditMeta?: { ip?: string | null; userAgent?: string | null },
  ) {
    const existing = await this.prisma.bugReport.findFirst({
      where: { OR: [{ id: idOrRef }, { ref: idOrRef.toUpperCase() }] },
    })
    if (!existing) throw new NotFoundException('Signalement introuvable')

    const status = data.status
    const becomingResolved = status === BugReportStatus.RESOLVED && existing.status !== BugReportStatus.RESOLVED

    const updated = await this.prisma.bugReport.update({
      where: { id: existing.id },
      data: {
        ...(status ? { status } : {}),
        ...(data.priority ? { priority: data.priority } : {}),
        ...(data.merchantReply !== undefined
          ? { merchantReply: data.merchantReply?.trim() || null }
          : {}),
        ...(becomingResolved ? { resolvedAt: new Date() } : {}),
        ...(status && status !== BugReportStatus.RESOLVED ? { resolvedAt: null } : {}),
      },
    })

    await this.audit.record({
      actorUserId,
      tenantId: existing.tenantId,
      action: 'BUG_REPORT_UPDATED',
      targetType: 'BugReport',
      targetId: existing.id,
      description: `Mise à jour ${existing.ref}`,
      metadata: { status: updated.status, priority: updated.priority },
      ip: auditMeta?.ip,
      userAgent: auditMeta?.userAgent,
    })

    if (becomingResolved || (data.merchantReply && data.merchantReply.trim())) {
      const reply = (data.merchantReply ?? existing.merchantReply ?? '').trim()
      const title = becomingResolved
        ? `Votre signalement ${existing.ref} a été résolu`
        : `Réponse à votre signalement ${existing.ref}`
      const body =
        reply ||
        (becomingResolved
          ? `Notre équipe a traité votre signalement ${existing.ref}.`
          : `Mise à jour concernant ${existing.ref}.`)

      await this.notifications.notifyUser(
        existing.userId,
        existing.sourceApp === 'admin' ? 'admin' : 'app',
        {
          type: 'bug_report_reply',
          title,
          body: body.slice(0, 500),
          emailSubject: title,
          meta: { ref: existing.ref, status: updated.status },
        },
      )
    }

    return updated
  }

  async addNote(
    idOrRef: string,
    authorUserId: string,
    body: string,
    auditMeta?: { ip?: string | null; userAgent?: string | null },
  ) {
    const text = body.trim()
    if (!text) throw new BadRequestException('Note requise')
    if (text.length > 4000) throw new BadRequestException('Note trop longue')

    const existing = await this.prisma.bugReport.findFirst({
      where: { OR: [{ id: idOrRef }, { ref: idOrRef.toUpperCase() }] },
    })
    if (!existing) throw new NotFoundException('Signalement introuvable')

    const note = await this.prisma.bugReportNote.create({
      data: {
        bugReportId: existing.id,
        authorUserId,
        body: text,
      },
      include: { author: { select: { id: true, email: true, fullName: true } } },
    })

    await this.audit.record({
      actorUserId: authorUserId,
      tenantId: existing.tenantId,
      action: 'BUG_REPORT_NOTE_ADDED',
      targetType: 'BugReport',
      targetId: existing.id,
      description: `Note interne ${existing.ref}`,
      ip: auditMeta?.ip,
      userAgent: auditMeta?.userAgent,
    })

    return note
  }

  openSignedFile(key: string, exp: number, sig: string) {
    if (!key || !this.storage.verifySigned(key, exp, sig)) {
      throw new HttpException('Lien expiré ou invalide', HttpStatus.FORBIDDEN)
    }
    return this.storage.openStream(key)
  }
}
