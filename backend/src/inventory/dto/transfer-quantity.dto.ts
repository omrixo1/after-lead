import { Type } from 'class-transformer'
import { IsInt, Max, Min } from 'class-validator'

export class TransferQuantityDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(99_999_999)
  quantity!: number
}
