import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  Query,
  Req,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { FileFieldsInterceptor } from '@nestjs/platform-express'
import { Throttle } from '@nestjs/throttler'
import { BugReportAttachmentKind, MembershipRole } from '@prisma/client'
import type { Request, Response } from 'express'
import { memoryStorage } from 'multer'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { Public } from '../common/decorators/public.decorator'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { auditMetaFromRequest } from '../platform-admin/platform-audit.service'

import { BugReportsService, type BugReportFileInput } from './bug-reports.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

const ALL_MEMBERS = [
  MembershipRole.OWNER,
  MembershipRole.TENANT_ADMIN,
  MembershipRole.AGENT,
  MembershipRole.COURIER,
] as const

type UploadedBag = {
  fieldname: string
  originalname: string
  mimetype: string
  buffer: Buffer
  size: number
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

function collectFiles(
  files:
    | {
        screenshot?: UploadedBag[]
        audio?: UploadedBag[]
        attachments?: UploadedBag[]
      }
    | undefined,
): BugReportFileInput[] {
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

@Controller('support/bug-reports')
export class BugReportsController {
  constructor(
    private readonly bugReports: BugReportsService,
    private readonly tenantContext: TenantContextService,
  ) {}

  /** Lecture fichier via URL signée (pas de JWT). */
  @Public()
  @SkipTenantCheck()
  @Get('file')
  async file(
    @Query('key') key: string,
    @Query('exp') expRaw: string,
    @Query('sig') sig: string,
    @Res() res: Response,
  ) {
    const stream = this.bugReports.openSignedFile(key, Number(expRaw), sig)
    stream.pipe(res)
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...ALL_MEMBERS)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @RequirePermission('home.view')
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
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!tenantId) throw new ForbiddenException('Tenant requis')
    if (!body?.description?.trim()) throw new BadRequestException('Description requise')

    return this.bugReports.create({
      userId: req.user.sub,
      tenantId,
      description: body.description,
      contextRaw: parseContext(body.contextJson),
      requestIdHint: body.requestIdHint ?? null,
      pageUrl: body.pageUrl ?? null,
      pageTitle: body.pageTitle ?? null,
      sourceApp: 'app',
      files: collectFiles(files),
      auditMeta: auditMetaFromRequest(req),
    })
  }
}
