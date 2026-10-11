import { Type } from 'class-transformer'
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator'

export class ListPublicProductsDto {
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
  @Max(100)
  limit?: number

  /** Ignoré — résolution host-only. */
  @IsOptional()
  @IsString()
  tenantId?: string

  /** Ignoré — résolution host-only. */
  @IsOptional()
  @IsString()
  websiteId?: string
}
