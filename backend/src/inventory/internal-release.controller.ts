import { Body, Controller, Get, Param, Patch, Post, Query, Req, Res, UseGuards } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'
import type { Request, Response } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { InternalReleaseService, type InternalReleaseWrite } from './internal-release.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

const ALL_TENANT_ROLES = [
  MembershipRole.OWNER,
  MembershipRole.TENANT_ADMIN,
  MembershipRole.AGENT,
  MembershipRole.PREPARATEUR,
] as const

const VIEW = ['internal_release.create', 'internal_release.approve', 'internal_release.handover', 'inventory.view'] as const

@Controller('inventory/internal-releases')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
@TenantRoles(...ALL_TENANT_ROLES)
export class InternalReleaseController {
  constructor(
    private readonly releases: InternalReleaseService,
    private readonly tenantContext: TenantContextService,
  ) {}

  private tenantId(req: AuthedRequest) {
    return this.tenantContext.resolveTenantId(req.user)
  }

  @RequirePermission(...VIEW)
  @Get()
  async list(
    @Req() req: AuthedRequest,
    @Query('status') status?: string,
    @Query('unsigned') unsigned?: string,
    @Query('unsignedOverdue') unsignedOverdue?: string,
    @Query('q') q?: string,
  ) {
    return this.releases.list(await this.tenantId(req), { status, unsigned, unsignedOverdue, q })
  }

  @RequirePermission('internal_release.create')
  @Get('members')
  async members(@Req() req: AuthedRequest) {
    return this.releases.members(await this.tenantId(req))
  }

  @RequirePermission(...VIEW)
  @Get(':id')
  async get(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.releases.get(await this.tenantId(req), id)
  }

  @RequirePermission(...VIEW)
  @Get(':id/pdf')
  async pdf(@Req() req: AuthedRequest, @Param('id') id: string, @Res() res: Response) {
    const buf = await this.releases.pdf(await this.tenantId(req), id)
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `inline; filename="bon-de-sortie.pdf"`)
    res.send(buf)
  }

  @RequirePermission(...VIEW)
  @Get(':id/file')
  async file(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('kind') kind: string,
    @Res() res: Response,
  ) {
    const file = await this.releases.fileStream(
      await this.tenantId(req),
      id,
      kind === 'document' ? 'document' : 'signature',
    )
    res.setHeader('Content-Type', file.mime)
    file.stream.pipe(res)
  }

  @RequirePermission('internal_release.create')
  @Post()
  async create(@Req() req: AuthedRequest, @Body() body: InternalReleaseWrite) {
    return this.releases.create(await this.tenantId(req), req.user.sub, body)
  }

  @RequirePermission('internal_release.create')
  @Patch(':id')
  async update(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: InternalReleaseWrite) {
    return this.releases.update(await this.tenantId(req), id, req.user.sub, body)
  }

  @RequirePermission('internal_release.create')
  @Post(':id/submit')
  async submit(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.releases.submit(await this.tenantId(req), id)
  }

  @RequirePermission('internal_release.approve')
  @Post(':id/approve')
  async approve(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.releases.approve(await this.tenantId(req), id, req.user.sub)
  }

  @RequirePermission('internal_release.handover')
  @Post(':id/handover')
  async handover(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.releases.handover(await this.tenantId(req), id, req.user.sub)
  }

  @RequirePermission('internal_release.handover')
  @Post(':id/ship')
  async ship(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: { trackingNumber?: string }) {
    return this.releases.ship(await this.tenantId(req), id, req.user.sub, body?.trackingNumber)
  }

  @RequirePermission('internal_release.handover', 'internal_release.create')
  @Post(':id/sign')
  async sign(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { signerName?: string; mimeType?: string; contentBase64?: string },
  ) {
    return this.releases.sign(await this.tenantId(req), id, req.user.sub, body)
  }

  @RequirePermission('internal_release.handover', 'internal_release.create')
  @Post(':id/document')
  async document(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { fileName?: string; mimeType?: string; contentBase64?: string },
  ) {
    return this.releases.attachDocument(await this.tenantId(req), id, req.user.sub, body)
  }

  @RequirePermission('internal_release.create', 'internal_release.approve')
  @Post(':id/cancel')
  async cancel(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.releases.cancel(await this.tenantId(req), id, req.user.sub)
  }

  @RequirePermission('internal_release.handover')
  @Post(':id/return')
  async returnLoan(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: { condition?: string }) {
    return this.releases.returnLoan(await this.tenantId(req), id, req.user.sub, body?.condition ?? 'RESTOCK')
  }
}
