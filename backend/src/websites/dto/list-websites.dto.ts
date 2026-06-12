import { WebsiteStatus } from '@prisma/client'
import { Type } from 'class-transformer'
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator'

export class ListWebsitesDto {
  @IsOptional()
  @IsString()
  q?: string

  @IsOptional()
  @IsEnum(WebsiteStatus)
  status?: WebsiteStatus

  @IsOptional()
  @IsString()
  cursor?: string

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number

  @IsOptional()
  @IsString()
  tenantId?: string
}
