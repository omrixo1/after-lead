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

import { CreateWebsitePageDto } from './dto/create-website-page.dto'
import { UpdateWebsitePageDto } from './dto/update-website-page.dto'
import { WebsitePagesService } from './pages.service'

@Controller('websites/:websiteId/pages')
@UseGuards(JwtAuthGuard)
export class WebsitePagesController {
  constructor(
    private readonly pages: WebsitePagesService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  listPages(
    @Param('websiteId') websiteId: string,
    @Query('tenantId') tenantIdHint: string | undefined,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.pages.listPages(tenantId, websiteId)
  }

  @Post()
  async createPage(
    @Param('websiteId') websiteId: string,
    @Body() body: CreateWebsitePageDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user)
    const page = await this.pages.createLandingPage(tenantId, websiteId, body)
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: 'website.page.create',
      description: `Page landing « ${page.name} »`,
      method: 'POST',
      path: `/websites/${websiteId}/pages`,
      entityType: 'WebsitePage',
      entityId: page.id,
      metadata: { websiteId, slug: page.slug },
    })
    return page
  }

  @Get(':pageId')
  getPage(
    @Param('websiteId') websiteId: string,
    @Param('pageId') pageId: string,
    @Query('tenantId') tenantIdHint: string | undefined,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.pages.getPage(tenantId, websiteId, pageId)
  }

  @Patch(':pageId')
  async updatePage(
    @Param('websiteId') websiteId: string,
    @Param('pageId') pageId: string,
    @Body() body: UpdateWebsitePageDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, body.tenantId)
    const page = await this.pages.updatePage(tenantId, websiteId, pageId, body)
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: body.draftContent ? 'website.page.save_draft' : 'website.page.update',
      description: `Mise à jour page « ${page.name} »`,
      method: 'PATCH',
      path: `/websites/${websiteId}/pages/${pageId}`,
      entityType: 'WebsitePage',
      entityId: page.id,
      metadata: { draftSaved: Boolean(body.draftContent) },
    })
    return page
  }

  @Post(':pageId/publish')
  async publishPage(
    @Param('websiteId') websiteId: string,
    @Param('pageId') pageId: string,
    @Query('tenantId') tenantIdHint: string | undefined,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    const page = await this.pages.publishPage(tenantId, websiteId, pageId)
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: 'website.page.publish',
      description: `Publication page « ${page.name} »`,
      method: 'POST',
      path: `/websites/${websiteId}/pages/${pageId}/publish`,
      entityType: 'WebsitePage',
      entityId: page.id,
    })
    return page
  }

  @Post(':pageId/unpublish')
  async unpublishPage(
    @Param('websiteId') websiteId: string,
    @Param('pageId') pageId: string,
    @Query('tenantId') tenantIdHint: string | undefined,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    const page = await this.pages.unpublishPage(tenantId, websiteId, pageId)
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: 'website.page.unpublish',
      description: `Dépublication page « ${page.name} »`,
      method: 'POST',
      path: `/websites/${websiteId}/pages/${pageId}/unpublish`,
      entityType: 'WebsitePage',
      entityId: page.id,
    })
    return page
  }

  @Post(':pageId/duplicate')
  async duplicatePage(
    @Param('websiteId') websiteId: string,
    @Param('pageId') pageId: string,
    @Query('tenantId') tenantIdHint: string | undefined,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    const page = await this.pages.duplicatePage(tenantId, websiteId, pageId)
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: 'website.page.duplicate',
      description: `Copie page « ${page.name} »`,
      method: 'POST',
      path: `/websites/${websiteId}/pages/${pageId}/duplicate`,
      entityType: 'WebsitePage',
      entityId: page.id,
      metadata: { sourcePageId: pageId },
    })
    return page
  }

  @Delete(':pageId')
  async deletePage(
    @Param('websiteId') websiteId: string,
    @Param('pageId') pageId: string,
    @Query('tenantId') tenantIdHint: string | undefined,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    const existing = await this.pages.getPage(tenantId, websiteId, pageId)
    await this.pages.deletePage(tenantId, websiteId, pageId)
    await this.audit.log({
      tenantId,
      userId: req.user.sub,
      userEmail: req.user.email,
      action: 'website.page.delete',
      description: `Suppression page « ${existing.name} »`,
      method: 'DELETE',
      path: `/websites/${websiteId}/pages/${pageId}`,
      entityType: 'WebsitePage',
      entityId: pageId,
    })
    return { ok: true as const }
  }
}
