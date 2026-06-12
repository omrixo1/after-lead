import { WebsiteStatus } from '@prisma/client'
import { IsEnum, IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator'

export class UpdateWebsiteDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  subdomain?: string

  @IsOptional()
  @IsEnum(WebsiteStatus)
  status?: WebsiteStatus

  @IsOptional()
  @IsObject()
  theme?: Record<string, unknown>

  @IsOptional()
  @IsString()
  tenantId?: string
}
