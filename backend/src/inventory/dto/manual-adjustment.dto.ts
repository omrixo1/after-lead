import { Type } from 'class-transformer'
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator'

export class ManualAdjustmentDto {
  @Type(() => Number)
  @IsInt()
  @Min(-99_999_999)
  @Max(99_999_999)
  deltaInternal!: number

  /** Entrepôt dont on modifie le stock (obligatoire côté UI si plusieurs entrepôts). */
  @IsOptional()
  @IsString()
  warehouseId?: string
}
