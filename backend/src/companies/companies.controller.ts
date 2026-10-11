import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { memoryStorage } from 'multer'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { SuperAdminGuard } from '../common/guards/super-admin.guard'

import { CompaniesService } from './companies.service'
import { CreateCompanyDto } from './dto/create-company.dto'
import { UpdateCompanyDto } from './dto/update-company.dto'

const LOGO_MAX_BYTES = 4 * 1024 * 1024

@Controller('companies')
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class CompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  @Get()
  list(@Req() req: { user: JwtPayloadUser }) {
    return this.companies.list(req.user.sub)
  }

  @Get(':id')
  getOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: { user: JwtPayloadUser },
  ) {
    return this.companies.getOne(id, req.user.sub)
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('logo', {
      limits: { fileSize: LOGO_MAX_BYTES },
      storage: memoryStorage(),
    }),
  )
  create(
    @Req() req: { user: JwtPayloadUser },
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: CreateCompanyDto,
  ) {
    return this.companies.create(req.user.sub, dto, file)
  }

  @Patch(':id')
  @UseInterceptors(
    FileInterceptor('logo', {
      limits: { fileSize: LOGO_MAX_BYTES },
      storage: memoryStorage(),
    }),
  )
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: { user: JwtPayloadUser },
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: UpdateCompanyDto & { clearLogo?: string },
  ) {
    const clearLogo = dto.clearLogo === 'true' || dto.clearLogo === '1'
    return this.companies.update(id, req.user.sub, dto, file, clearLogo)
  }

  @Delete(':id')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: { user: JwtPayloadUser },
  ) {
    return this.companies.remove(id, req.user.sub)
  }
}
