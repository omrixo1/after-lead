import { IsArray, IsOptional, IsString, MaxLength } from 'class-validator'

export class PatchFulfillmentSettingsDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  fulfillmentActiveModes?: string[]

  @IsOptional()
  @IsString()
  @MaxLength(120)
  fulfillmentCenterPartner?: string

  @IsOptional()
  @IsString()
  @MaxLength(40)
  fulfillmentCenterConfirmationMode?: string

  @IsOptional()
  @IsString()
  @MaxLength(120)
  deliveryCompanyPartner?: string
}
