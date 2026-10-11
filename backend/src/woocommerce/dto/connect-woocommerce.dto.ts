import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator'

export class ConnectWooCommerceDto {
  @IsString()
  @MinLength(4)
  @MaxLength(512)
  siteUrl!: string

  @IsString()
  @MinLength(8)
  @MaxLength(256)
  consumerKey!: string

  @IsString()
  @MinLength(8)
  @MaxLength(256)
  consumerSecret!: string
}

export class DisconnectWooCommerceDto {
  @IsUUID()
  integrationId!: string
}
