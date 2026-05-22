import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator'

export class UpdateShopifyShopDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  label?: string

  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(120)
  accessToken?: string
}
