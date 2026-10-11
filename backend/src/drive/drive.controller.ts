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
  CreateDriveFolderDto,
  UpdateDriveFolderDto,
  UpdateDriveFileDto,
} from './dto/drive.dto'
import { DriveService } from './drive.service'

const FILE_MAX_BYTES = 50 * 1024 * 1024

@Controller('drive')
@UseGuards(JwtAuthGuard)
export class DriveController {
  constructor(private readonly drive: DriveService) {}

  @Get('workspace')
  getWorkspace(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.drive.getWorkspace(t, req.user.sub)
  }

  @Get('trash')
  getTrash(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.drive.getTrash(t, req.user.sub)
  }

  @Post('folders')
  createFolder(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Body() dto: CreateDriveFolderDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.drive.createFolder(t, req.user.sub, dto)
  }

  @Patch('folders/:id')
  updateFolder(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Body() dto: UpdateDriveFolderDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.drive.updateFolder(t, req.user.sub, id, dto)
  }

  @Delete('folders/:id')
  removeFolder(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.drive.removeFolder(t, req.user.sub, id)
  }

  @Post('folders/:id/restore')
  restoreFolder(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.drive.restoreFolder(t, req.user.sub, id)
  }

  @Delete('folders/:id/permanent')
  purgeFolder(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.drive.purgeFolderPermanently(t, req.user.sub, id)
  }

  @Post('files')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: FILE_MAX_BYTES },
      storage: memoryStorage(),
    }),
  )
  uploadFile(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query('folderId') folderId: string | undefined,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.drive.uploadFile(t, req.user.sub, file!, folderId)
  }

  @Patch('files/:id')
  updateFile(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Body() dto: UpdateDriveFileDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.drive.updateFile(t, req.user.sub, id, dto)
  }

  @Delete('files/:id')
  removeFile(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.drive.removeFile(t, req.user.sub, id)
  }

  @Post('files/:id/restore')
  restoreFile(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.drive.restoreFile(t, req.user.sub, id)
  }

  @Delete('files/:id/permanent')
  purgeFile(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.drive.purgeFilePermanently(t, req.user.sub, id)
  }

  @Get('files/:id/content')
  async fileContent(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const t = resolveRequestTenantId(req.user, tenantId)
    const { stream, mime, name } = await this.drive.getFileStream(req.user, t, id)
    res.setHeader('Content-Type', mime)
    res.setHeader('Cache-Control', 'private, max-age=3600')
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(name)}"`,
    )
    return new StreamableFile(stream as Readable)
  }
}
