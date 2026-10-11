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

export class CreateWorkPurchaseDto {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  motive!: string

  @IsOptional()
  @Transform(({ value }) => (value === '' || value == null ? undefined : value))
  @IsString()
  @MaxLength(4000)
  description?: string

  /** ISO 8601 (ex. saisie datetime-local convertie côté client). */
  @IsOptional()
  @Transform(({ value }) => (value === '' || value == null ? undefined : value))
  @IsISO8601()
  spentAt?: string

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.01)
  amountTnd!: number
}
