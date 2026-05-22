import { IsOptional, IsString, MaxLength } from 'class-validator'

export class PatchShopifyOAuthSettingsDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  shopifyClientId?: string

  @IsOptional()
  @IsString()
  @MaxLength(256)
  shopifyClientSecret?: string
}
