import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { AuditService } from '../audit/audit.service'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { CreateWebsiteDto } from './dto/create-website.dto'
import { ListWebsitesDto } from './dto/list-websites.dto'
import { UpdateWebsiteThemeDto } from './dto/update-website-theme.dto'
import { UpdateWebsiteDto } from './dto/update-website.dto'
import { WebsitesService } from './websites.service'

@Controller('websites')
@UseGuards(JwtAuthGuard)
export class WebsitesController {
  constructor(
    private readonly websites: WebsitesService,
    private readonly audit: AuditService,
  ) {}

  @Get('presets')
  listWebsitePresets() {
    return this.websites.listWebsitePresets()
  }

  @Get()
  listWebsites(
    @Query() query: ListWebsitesDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, query.tenantId)
    return this.websites.listWebsites(tenantId, {
      q: query.q,
      status: query.status,
      cursor: query.cursor,
      limit: query.limit,
    })
  }

  @Post()
  async createWebsite(
    @Body() body: CreateWebsiteDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user)
    const website = await this.websites.createWebsite(tenantId, body)
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: 'website.create',
      description: `Site « ${website.name} » (${website.subdomain})`,
      method: 'POST',
      path: '/websites',
      entityType: 'Website',
      entityId: website.id,
      metadata: {
        subdomain: website.subdomain,
        pageCount: website.pageCount,
        presetId: body.presetId ?? null,
      },
    })
    return website
  }

  @Get(':id')
  getWebsite(
    @Param('id') id: string,
    @Query('tenantId') tenantIdHint: string | undefined,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.websites.getWebsite(tenantId, id)
  }

  @Patch(':id/theme')
  async updateTheme(
    @Param('id') id: string,
    @Body() body: UpdateWebsiteThemeDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, body.tenantId)
    const website = await this.websites.updateWebsiteTheme(tenantId, id, body.theme)
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: 'website.theme.update',
      description: `Thème site « ${website.name} »`,
      method: 'PATCH',
      path: `/websites/${id}/theme`,
      entityType: 'Website',
      entityId: website.id,
    })
    return website
  }

  @Post(':id/duplicate')
  async duplicateWebsite(
    @Param('id') id: string,
    @Query('tenantId') tenantIdHint: string | undefined,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    const website = await this.websites.duplicateWebsite(tenantId, id)
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: 'website.duplicate',
      description: `Copie site « ${website.name} »`,
      method: 'POST',
      path: `/websites/${id}/duplicate`,
      entityType: 'Website',
      entityId: website.id,
      metadata: { sourceWebsiteId: id, pageCount: website.pageCount },
    })
    return website
  }

  @Patch(':id')
  async updateWebsite(
    @Param('id') id: string,
    @Body() body: UpdateWebsiteDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, body.tenantId)
    const website = await this.websites.updateWebsite(tenantId, id, body)
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: 'website.update',
      description: `Mise à jour site « ${website.name} »`,
      method: 'PATCH',
      path: `/websites/${id}`,
      entityType: 'Website',
      entityId: website.id,
    })
    return website
  }

  @Delete(':id')
  async deleteWebsite(
    @Param('id') id: string,
    @Query('tenantId') tenantIdHint: string | undefined,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    const existing = await this.websites.getWebsite(tenantId, id)
    await this.websites.deleteWebsite(tenantId, id)
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: 'website.delete',
      description: `Suppression site « ${existing.name} »`,
      method: 'DELETE',
      path: `/websites/${id}`,
      entityType: 'Website',
      entityId: id,
    })
    return { ok: true as const }
  }
}
