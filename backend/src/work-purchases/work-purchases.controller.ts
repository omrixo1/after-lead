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

import { CreateWorkPurchaseDto } from './dto/create-work-purchase.dto'
import { ListWorkPurchasesDto } from './dto/list-work-purchases.dto'
import { UpdateWorkPurchaseDto } from './dto/update-work-purchase.dto'
import { WorkPurchasesService } from './work-purchases.service'

const RECEIPT_MAX_BYTES = 6 * 1024 * 1024

// Guards: JwtAuthGuard + TenantGuard
// Achats filtrés par utilisateur (req.user).

@Controller('work-purchases')
@UseGuards(JwtAuthGuard)
export class WorkPurchasesController {
  constructor(private readonly workPurchases: WorkPurchasesService) {}

  @Get()
  list(@Query() query: ListWorkPurchasesDto, @Req() req: { user: JwtPayloadUser }) {
    const paginated = query.limit != null || query.cursor != null
    return this.workPurchases.list(
      req.user,
      paginated
        ? {
            limit: query.limit,
            cursor: query.cursor?.trim() || undefined,
          }
        : undefined,
    )
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('receipt', {
      limits: { fileSize: RECEIPT_MAX_BYTES },
      storage: memoryStorage(),
    }),
  )
  create(
    @Req() req: { user: JwtPayloadUser },
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: CreateWorkPurchaseDto,
  ) {
    return this.workPurchases.create(req.user, dto, file)
  }

  @Patch(':id')
  @UseInterceptors(
    FileInterceptor('receipt', {
      limits: { fileSize: RECEIPT_MAX_BYTES },
      storage: memoryStorage(),
    }),
  )
  update(
    @Req() req: { user: JwtPayloadUser },
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: UpdateWorkPurchaseDto,
  ) {
    return this.workPurchases.update(req.user, id, dto, file)
  }

  @Get(':id/receipt')
  async receipt(
    @Req() req: { user: JwtPayloadUser },
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { stream, mime } = await this.workPurchases.getReceiptStream(req.user, id)
    res.setHeader('Content-Type', mime)
    res.setHeader('Cache-Control', 'private, max-age=3600')
    return new StreamableFile(stream as Readable)
  }

  @Delete(':id')
  remove(@Req() req: { user: JwtPayloadUser }, @Param('id') id: string) {
    return this.workPurchases.remove(req.user, id)
  }
}
