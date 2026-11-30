import {
  FulfillmentConfirmationBy,
  FulfillmentSendTrigger,
  FulfillmentServiceMode,
} from '@prisma/client'
import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator'

export class PatchShipperSettingsDto {
  @IsOptional()
  @IsBoolean()
  preferWhenStock?: boolean

  @IsOptional()
  @IsEnum(FulfillmentServiceMode)
  serviceMode?: FulfillmentServiceMode

  @IsOptional()
  @IsEnum(FulfillmentConfirmationBy)
  confirmationBy?: FulfillmentConfirmationBy

  @IsOptional()
  @IsEnum(FulfillmentSendTrigger)
  sendTrigger?: FulfillmentSendTrigger

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  sendStageId?: string | null

  @IsOptional()
  @IsBoolean()
  autoFulfill?: boolean

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(80)
  storeName?: string | null

  /** Delivery only: send ONE generic parcel (« Colis After Lead ») instead of the order's real products. */
  @IsOptional()
  @IsBoolean()
  genericParcel?: boolean

  /** Manual override when GET /products cannot find « Colis After Lead » yet. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(80)
  deliveryProductExternalId?: string | null
}
