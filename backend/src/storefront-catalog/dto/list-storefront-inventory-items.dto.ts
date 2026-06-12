import { Type } from 'class-transformer'
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator'

export class ListStorefrontInventoryItemsDto {
  @IsOptional()
  @IsString()
  websiteId?: string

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
