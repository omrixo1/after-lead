import { Transform, Type } from 'class-transformer'
import {
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator'

export class UpdateWorkPurchaseDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  motive?: string

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string

  @IsOptional()
  @Transform(({ value }) => (value === '' || value == null ? undefined : value))
  @IsISO8601()
  spentAt?: string

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.01)
  amountTnd?: number
}
