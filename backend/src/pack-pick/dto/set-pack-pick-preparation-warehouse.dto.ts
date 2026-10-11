import { IsString, MinLength } from 'class-validator'

export class SetPackPickPreparationWarehouseDto {
  @IsString()
  @MinLength(1)
  warehouseId!: string
}
