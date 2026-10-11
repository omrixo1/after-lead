import { Type } from 'class-transformer'
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator'
import { StorefrontProductStatus } from '@prisma/client'

export class ListStorefrontProductsDto {
  @IsOptional()
  @IsString()
  websiteId?: string

  @IsOptional()
  @IsEnum(StorefrontProductStatus)
  status?: StorefrontProductStatus

  @IsOptional()
  @IsString()
  collectionId?: string

  @IsOptional()
  @IsString()
  q?: string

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
