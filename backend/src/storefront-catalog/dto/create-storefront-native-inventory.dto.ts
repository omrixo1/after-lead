import { Type } from 'class-transformer'
import {
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator'

import { OpeningStockByWarehouseDto } from './opening-stock-by-warehouse.dto'

export class CreateStorefrontNativeInventoryDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  designation?: string

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  sku?: string

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(99_999_999)
  openingQty!: number

  @IsOptional()
  @IsString()
  warehouseId?: string

  /** Répartition multi-entrepôt — prioritaire sur `warehouseId` + `openingQty`. */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OpeningStockByWarehouseDto)
  openingStockByWarehouse?: OpeningStockByWarehouseDto[]
}
