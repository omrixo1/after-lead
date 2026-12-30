import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common'
import { OwnerOnly } from '../common/decorators/owner-only.decorator'
import { FileFieldsInterceptor } from '@nestjs/platform-express'
import { Throttle } from '@nestjs/throttler'
import {
  BugReportAttachmentKind,
  BugReportPriority,
  BugReportStatus,
  PlatformRole,
} from '@prisma/client'
import type { Request } from 'express'
import { memoryStorage } from 'multer'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_ADMIN } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { PlatformRoles } from '../platform-admin/decorators/platform-roles.decorator'
import { PlatformRoleGuard } from '../platform-admin/guards/platform-role.guard'
import { auditMetaFromRequest } from '../platform-admin/platform-audit.service'

import { BugReportsService, type BugReportFileInput } from './bug-reports.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

type UploadedBag = {
  originalname: string
  mimetype: string
  buffer: Buffer
}

function parseContext(raw: unknown): unknown {
  if (raw == null || raw === '') return {}
  if (typeof raw === 'object') return raw
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as unknown
    } catch {
      throw new BadRequestException('contextJson invalide')
    }
  }
  return {}
}

function collectFiles(files?: {
  screenshot?: UploadedBag[]
  audio?: UploadedBag[]
  attachments?: UploadedBag[]
}): BugReportFileInput[] {
  const out: BugReportFileInput[] = []
  for (const f of files?.screenshot ?? []) {
    out.push({
      kind: BugReportAttachmentKind.SCREENSHOT,
      fileName: f.originalname || 'screenshot.png',
      mimeType: f.mimetype,
      buffer: f.buffer,
    })
  }
  for (const f of files?.audio ?? []) {
    out.push({
      kind: BugReportAttachmentKind.AUDIO,
      fileName: f.originalname || 'voice.webm',
      mimeType: f.mimetype,
      buffer: f.buffer,
    })
  }
  for (const f of files?.attachments ?? []) {
    out.push({
      kind: BugReportAttachmentKind.EXTRA,
      fileName: f.originalname || 'attachment.png',
      mimeType: f.mimetype,
      buffer: f.buffer,
    })
  }
  return out
}

@Controller('platform/bug-reports')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_ADMIN)
@UseGuards(PlatformRoleGuard)
@PlatformRoles(PlatformRole.SUPER_ADMIN, PlatformRole.PLATFORM_ADMIN)
export class PlatformBugReportsController {
  constructor(private readonly bugReports: BugReportsService) {}

  /** Staff After Lead peut aussi signaler depuis la console. */
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @OwnerOnly('platform console')
  @Post()
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'screenshot', maxCount: 1 },
        { name: 'audio', maxCount: 1 },
        { name: 'attachments', maxCount: 5 },
      ],
      {
        storage: memoryStorage(),
        limits: { fileSize: 8 * 1024 * 1024, files: 7 },
      },
    ),
  )
  async create(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      description?: string
      contextJson?: string
      requestIdHint?: string
      pageUrl?: string
      pageTitle?: string
    },
    @UploadedFiles()
    files?: {
      screenshot?: UploadedBag[]
      audio?: UploadedBag[]
      attachments?: UploadedBag[]
    },
  ) {
    if (!body?.description?.trim()) throw new BadRequestException('Description requise')
    return this.bugReports.create({
      userId: req.user.sub,
      tenantId: null,
      description: body.description,
      contextRaw: parseContext(body.contextJson),
      requestIdHint: body.requestIdHint ?? null,
      pageUrl: body.pageUrl ?? null,
      pageTitle: body.pageTitle ?? null,
      sourceApp: 'admin',
      files: collectFiles(files),
      auditMeta: auditMetaFromRequest(req),
    })
  }

  @OwnerOnly('platform console')
  @Get()
  list(
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('tenantId') tenantId?: string,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const statusVal =
      status && (Object.values(BugReportStatus) as string[]).includes(status)
        ? (status as BugReportStatus)
        : undefined
    const priorityVal =
      priority && (Object.values(BugReportPriority) as string[]).includes(priority)
        ? (priority as BugReportPriority)
        : undefined
    return this.bugReports.list({
      status: statusVal,
      priority: priorityVal,
      tenantId,
      q,
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 25,
    })
  }

  @OwnerOnly('platform console')
  @Get(':idOrRef')
  get(@Param('idOrRef') idOrRef: string) {
    return this.bugReports.getByIdOrRef(idOrRef)
  }

  @OwnerOnly('platform console')
  @Patch(':idOrRef')
  update(
    @Param('idOrRef') idOrRef: string,
    @Req() req: AuthedRequest,
    @Body()
    body: {
      status?: BugReportStatus
      priority?: BugReportPriority
      merchantReply?: string | null
    },
  ) {
    return this.bugReports.updateStatus(idOrRef, body, req.user.sub, auditMetaFromRequest(req))
  }

  @OwnerOnly('platform console')
  @Post(':idOrRef/notes')
  addNote(
    @Param('idOrRef') idOrRef: string,
    @Req() req: AuthedRequest,
    @Body() body: { body?: string },
  ) {
    if (!body?.body?.trim()) throw new BadRequestException('Note requise')
    return this.bugReports.addNote(idOrRef, req.user.sub, body.body, auditMetaFromRequest(req))
  }
}
