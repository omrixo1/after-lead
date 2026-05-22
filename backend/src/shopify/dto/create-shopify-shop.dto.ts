import { IsString, MaxLength, MinLength } from 'class-validator'

export class CreateShopifyShopDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  label!: string

  /** Sous-domaine ou xxx.myshopify.com */
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  shop!: string

  /** Jeton Admin API (shpat_…) depuis Develop apps */
  @IsString()
  @MinLength(8)
  @MaxLength(120)
  accessToken!: string
}
