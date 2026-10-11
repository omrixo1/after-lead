import { Type } from 'class-transformer'
import {
  ArrayMinSize,
  IsArray,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator'

import { CartLineDto } from './cart-line.dto'

export class PublicCheckoutCustomerDto {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  name!: string

  @IsString()
  @MinLength(8)
  @MaxLength(60)
  phone!: string

  @IsOptional()
  @IsString()
  @MaxLength(255)
  email?: string

  @IsString()
  @MinLength(3)
  @MaxLength(500)
  address!: string

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  city!: string

  @IsOptional()
  @IsString()
  @MaxLength(32)
  zip?: string
}

export class PublicCheckoutDto {
  @ValidateNested()
  @Type(() => PublicCheckoutCustomerDto)
  customer!: PublicCheckoutCustomerDto

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CartLineDto)
  items!: CartLineDto[]

  @IsOptional()
  @IsString()
  @MaxLength(600)
  notes?: string

  /** Honeypot — doit rester vide (bots). */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  _honeypot?: string

  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  idempotencyKey?: string

  @IsOptional()
  @IsString()
  @MaxLength(120)
  utmSource?: string

  @IsOptional()
  @IsString()
  @MaxLength(120)
  utmMedium?: string

  @IsOptional()
  @IsString()
  @MaxLength(120)
  utmCampaign?: string

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  cfTurnstileToken?: string

  /** Ignoré — anti-tampering. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  clientTotal?: number
}
