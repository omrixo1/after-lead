import {
  Controller,
  Get,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common'
import { ParseIntPipe } from '@nestjs/common'
import type { Response } from 'express'
import { FileInterceptor } from '@nestjs/platform-express'
import { memoryStorage } from 'multer'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { StorefrontMediaService } from './storefront-media.service'

const IMAGE_MAX_BYTES = 4 * 1024 * 1024

@Controller('storefront')
@UseGuards(JwtAuthGuard)
export class StorefrontMediaController {
  constructor(private readonly media: StorefrontMediaService) {}

  @Post('product-images')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: IMAGE_MAX_BYTES },
      storage: memoryStorage(),
    }),
  )
  uploadProductImage(
    @Req() req: { user: JwtPayloadUser },
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    const tenantId = resolveRequestTenantId(req.user)
    return this.media.uploadProductImage(tenantId, file!)
  }

  @Get('stock-images')
  stockImagesStatus() {
    return { enabled: this.media.isStockImageSearchEnabled() }
  }

  @Get('stock-images/search')
  searchStockImages(
    @Query('q') query: string | undefined,
    @Query('page', new ParseIntPipe({ optional: true })) page?: number,
  ) {
    return this.media.searchStockImages(query ?? '', page)
  }

  @Get('product-images/serve')
  async serveProductImage(
    @Req() req: { user: JwtPayloadUser },
    @Query('key') key: string | undefined,
    @Res() res: Response,
  ) {
    const tenantId = resolveRequestTenantId(req.user)
    const objectKey = key?.trim()
    if (!objectKey) {
      res.status(400).json({ message: 'Clé image requise.' })
      return
    }
    await this.media.streamImageToResponse(tenantId, objectKey, res)
  }
}
