import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'

import { PatchUserFulfillmentPartnerCredentialDto } from './dto/patch-user-fulfillment-partner-credential.dto'
import { UserFulfillmentPartnerCredentialsService } from './user-fulfillment-partner-credentials.service'

@Controller('users/me/fulfillment-partner-credentials')
@UseGuards(JwtAuthGuard)
export class MeFulfillmentPartnerCredentialsController {
  constructor(
    private readonly credentials: UserFulfillmentPartnerCredentialsService,
  ) {}

  @Get(':partnerId')
  getOne(
    @Req() req: { user: JwtPayloadUser },
    @Param('partnerId') partnerId: string,
  ) {
    const id = this.credentials.normalizePartnerId(partnerId)
    return this.credentials.getMeta(req.user.sub, id)
  }

  @Patch(':partnerId')
  patchOne(
    @Req() req: { user: JwtPayloadUser },
    @Param('partnerId') partnerId: string,
    @Body() dto: PatchUserFulfillmentPartnerCredentialDto,
  ) {
    const id = this.credentials.normalizePartnerId(partnerId)
    return this.credentials.upsert(req.user.sub, id, dto.apiKey, dto.apiBaseUrl)
  }

  @Delete(':partnerId')
  @HttpCode(HttpStatus.OK)
  clearOne(
    @Req() req: { user: JwtPayloadUser },
    @Param('partnerId') partnerId: string,
  ) {
    const id = this.credentials.normalizePartnerId(partnerId)
    return this.credentials.clear(req.user.sub, id)
  }
}
