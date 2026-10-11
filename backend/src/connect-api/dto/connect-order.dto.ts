import { Type } from 'class-transformer'
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator'

function str(v: unknown): string {
  if (v == null) return ''
  return String(v).trim()
}

export class ConnectShippingAddressDto {
  @IsOptional()
  @IsString()
  @MaxLength(256)
  name?: string

  @IsOptional()
  @IsString()
  @MaxLength(256)
  address1?: string

  @IsOptional()
  @IsString()
  @MaxLength(256)
  address2?: string

  @IsOptional()
  @IsString()
  @MaxLength(128)
  city?: string

  @IsOptional()
  @IsString()
  @MaxLength(32)
  zip?: string

  @IsOptional()
  @IsString()
  @MaxLength(64)
  country?: string

  @IsOptional()
  @IsString()
  @MaxLength(64)
  phone?: string

  /** Gouvernorat / région (format Shipper : division_1). */
  @IsOptional()
  @IsString()
  @MaxLength(128)
  division1?: string

  /** Ville / délégation (format Shipper : division_2). */
  @IsOptional()
  @IsString()
  @MaxLength(128)
  division2?: string
}

export class ConnectOrderLineDto {
  @ValidateIf((o: ConnectOrderLineDto) => !str(o.sourceVariantId))
  @IsString()
  @MinLength(1)
  @MaxLength(512)
  name?: string

  @IsInt()
  @Min(1)
  quantity!: number

  @IsOptional()
  @IsString()
  @MaxLength(128)
  sourceVariantId?: string

  @IsOptional()
  @IsString()
  @MaxLength(128)
  sourceProductId?: string

  @IsOptional()
  @IsString()
  @MaxLength(128)
  sku?: string

  @IsOptional()
  @IsNumber()
  price?: number
}

export class UpsertConnectOrderDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  id!: string

  @IsOptional()
  @IsString()
  @MaxLength(128)
  orderNumber?: string

  @IsOptional()
  @IsIn(['OPEN', 'CONFIRMED', 'SHIPPED', 'CANCELLED', 'RETURNED', 'PENDING'])
  status?: string

  @IsOptional()
  @IsString()
  @MaxLength(64)
  fulfillmentStatus?: string

  @IsOptional()
  @IsString()
  @MaxLength(64)
  financialStatus?: string

  @IsOptional()
  @IsString()
  @MaxLength(256)
  customerName?: string

  @IsOptional()
  @IsString()
  @MaxLength(64)
  customerPhone?: string

  @IsOptional()
  @IsString()
  @MaxLength(256)
  customerEmail?: string

  @IsOptional()
  @ValidateNested()
  @Type(() => ConnectShippingAddressDto)
  shippingAddress?: ConnectShippingAddressDto

  @IsOptional()
  @IsNumber()
  totalPrice?: number

  @IsOptional()
  @IsString()
  @MaxLength(8)
  currency?: string

  @IsOptional()
  @IsString()
  @MaxLength(64)
  paymentMethod?: string

  @IsOptional()
  @IsBoolean()
  isCod?: boolean

  @IsOptional()
  @IsString()
  @MaxLength(128)
  utmSource?: string

  @IsOptional()
  @IsString()
  @MaxLength(128)
  utmMedium?: string

  @IsOptional()
  @IsString()
  @MaxLength(128)
  utmCampaign?: string

  @IsOptional()
  @IsString()
  createdAt?: string

  @IsOptional()
  @IsString()
  updatedAt?: string

  @IsOptional()
  @IsNumber()
  @Min(0)
  shippingTotal?: number

  @IsOptional()
  @IsBoolean()
  autoFulfill?: boolean

  @IsOptional()
  @IsBoolean()
  withConfirmation?: boolean

  @IsOptional()
  @IsString()
  @MaxLength(128)
  storeName?: string

  @IsOptional()
  @IsString()
  @MaxLength(512)
  externalOrderUrl?: string

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ConnectOrderLineDto)
  lineItems!: ConnectOrderLineDto[]
}
