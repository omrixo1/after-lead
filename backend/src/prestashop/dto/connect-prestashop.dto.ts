import { IsString, IsUUID, MaxLength, MinLength } from 'class-validator'

export class ConnectPrestaShopDto {
  @IsString()
  @MinLength(4)
  @MaxLength(512)
  siteUrl!: string

  @IsString()
  @MinLength(16)
  @MaxLength(256)
  apiKey!: string
}

export class DisconnectPrestaShopDto {
  @IsUUID()
  integrationId!: string
}
