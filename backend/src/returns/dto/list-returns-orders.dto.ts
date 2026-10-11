import { Type } from 'class-transformer'
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator'

export class ListReturnsOrdersDto {
  @IsOptional()
  @IsString()
  shopDomain?: string

  @IsOptional()
  @IsString()
  warehouseId?: string

  @IsOptional()
  @IsString()
  search?: string

  /** pending = en attente réception entrepôt ; received = stock réintégré. */
  @IsOptional()
  @IsIn(['pending', 'received', 'all'])
  received?: 'pending' | 'received' | 'all'

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  page?: number = 0

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 40
}
