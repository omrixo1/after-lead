import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator'

export class PatchUserFulfillmentPartnerCredentialDto {
  @IsString()
  @MinLength(8)
  @MaxLength(512)
  apiKey!: string

  @IsOptional()
  @IsString()
  @MaxLength(512)
  apiBaseUrl?: string
}
