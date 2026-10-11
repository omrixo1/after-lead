import { Type } from 'class-transformer'
import { IsInt, IsString, Max, Min, MinLength } from 'class-validator'

export class OpeningStockByWarehouseDto {
  @IsString()
  @MinLength(1)
  warehouseId!: string

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(99_999_999)
  qty!: number
}
