import { Type } from 'class-transformer'
import { ArrayMinSize, IsArray, IsNumber, IsOptional, ValidateNested } from 'class-validator'

import { CartLineDto } from './cart-line.dto'

export class ValidateCartDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CartLineDto)
  items!: CartLineDto[]

  /** Ignoré — totaux recalculés côté serveur (anti-tampering). */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  clientTotal?: number
}
