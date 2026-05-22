import { Type } from 'class-transformer'
import { IsArray, IsIn, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator'

const MAX_TND = 999_999_999.999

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

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(MAX_TND)
  internalDeliveryCostTnd?: number

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(MAX_TND)
  internalReturnCostTnd?: number

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(MAX_TND)
  externalDeliveryCostTnd?: number

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(MAX_TND)
  externalReturnCostTnd?: number

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(MAX_TND)
  externalPackagingFeeTnd?: number

  @IsOptional()
  @IsIn(['INCLUDED', 'SEPARATE'])
  deliveryPricingModel?: string

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(MAX_TND)
  deliveryFeeChargedTnd?: number

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(MAX_TND)
  fcHandlingFeeTnd?: number

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(MAX_TND)
  fcPackagingFeeTnd?: number

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(MAX_TND)
  fcConfirmationFeeTnd?: number

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(MAX_TND)
  fcDeliveryFeeTnd?: number

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(MAX_TND)
  fcReturnFeeTnd?: number

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(MAX_TND)
  fcStorageFeeTnd?: number
}
