import { Type } from 'class-transformer'
import { IsInt, IsString, Max, Min, MinLength } from 'class-validator'

export class CartLineDto {
  @IsString()
  @MinLength(1)
  storefrontProductId!: string

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(999)
  qty!: number
}
