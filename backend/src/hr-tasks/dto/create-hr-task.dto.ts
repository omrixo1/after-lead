import { Type } from 'class-transformer'
import { IsNumber, IsString, Max, MaxLength, Min, MinLength } from 'class-validator'

export class CreateHrTaskDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(99_999_999)
  priceTnd!: number
}
