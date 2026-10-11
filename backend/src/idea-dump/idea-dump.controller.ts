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
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { memoryStorage } from 'multer'
import type { Response } from 'express'
import type { Readable } from 'stream'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import {
  CreateIdeaDumpFolderDto,
  CreateIdeaDumpNoteDto,
  ImportIdeaDumpWorkspaceDto,
  UpdateIdeaDumpFolderDto,
  UpdateIdeaDumpNoteDto,
} from './dto/idea-dump.dto'
import { IdeaDumpService } from './idea-dump.service'

const IMAGE_MAX_BYTES = 4 * 1024 * 1024

@Controller('idea-dump')
@UseGuards(JwtAuthGuard)
export class IdeaDumpController {
  constructor(private readonly ideaDump: IdeaDumpService) {}

  @Get('storage')
  getStorage(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.ideaDump.getStorageUsedBytes(t, req.user.sub).then((usedBytes) => ({
      usedBytes,
    }))
  }

  @Get('workspace')
  getWorkspace(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.ideaDump.getWorkspace(t, req.user.sub)
  }

  @Post('workspace/import')
  importWorkspace(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Body() dto: ImportIdeaDumpWorkspaceDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.ideaDump.importWorkspace(t, req.user.sub, dto)
  }

  @Post('folders')
  createFolder(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Body() dto: CreateIdeaDumpFolderDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.ideaDump.createFolder(t, req.user.sub, dto)
  }

  @Patch('folders/:id')
  updateFolder(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Body() dto: UpdateIdeaDumpFolderDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.ideaDump.updateFolder(t, req.user.sub, id, dto)
  }

  @Get('trash')
  getTrash(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.ideaDump.getTrash(t, req.user.sub)
  }

  @Delete('folders/:id')
  removeFolder(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.ideaDump.removeFolder(t, req.user.sub, id)
  }

  @Post('folders/:id/restore')
  restoreFolder(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.ideaDump.restoreFolder(t, req.user.sub, id)
  }

  @Delete('folders/:id/permanent')
  purgeFolder(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.ideaDump.purgeFolderPermanently(t, req.user.sub, id)
  }

  @Post('notes')
  createNote(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Body() dto: CreateIdeaDumpNoteDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.ideaDump.createNote(t, req.user.sub, dto)
  }

  @Patch('notes/:id')
  updateNote(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Body() dto: UpdateIdeaDumpNoteDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.ideaDump.updateNote(t, req.user.sub, id, dto)
  }

  @Delete('notes/:id')
  removeNote(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.ideaDump.removeNote(t, req.user.sub, id)
  }

  @Post('notes/:id/restore')
  restoreNote(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.ideaDump.restoreNote(t, req.user.sub, id)
  }

  @Delete('notes/:id/permanent')
  purgeNote(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.ideaDump.purgeNotePermanently(t, req.user.sub, id)
  }

  @Post('images')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: IMAGE_MAX_BYTES },
      storage: memoryStorage(),
    }),
  )
  uploadImage(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query('noteId') noteId: string | undefined,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.ideaDump.uploadImage(t, req.user.sub, file!, noteId)
  }

  @Delete('assets/:id')
  removeAsset(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.ideaDump.removeAsset(t, req.user.sub, id)
  }

  @Get('assets/:id/content')
  async assetContent(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const t = resolveRequestTenantId(req.user, tenantId)
    const { stream, mime } = await this.ideaDump.getAssetStream(req.user, t, id)
    res.setHeader('Content-Type', mime)
    res.setHeader('Cache-Control', 'private, max-age=3600')
    return new StreamableFile(stream as Readable)
  }
}
