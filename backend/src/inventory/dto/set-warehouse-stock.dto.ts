import { Type } from 'class-transformer'
import { ArrayMaxSize, IsArray, IsInt, IsString, Min, ValidateNested } from 'class-validator'

export class WarehouseStockAssignmentDto {
  @IsString()
  inventoryItemId!: string

  @IsInt()
  @Min(0)
  quantity!: number
}

export class SetWarehouseStockDto {
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => WarehouseStockAssignmentDto)
  assignments!: WarehouseStockAssignmentDto[]
}
