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
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator'

export class ManualCodLineItemDto {
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  title!: string

  @IsInt()
  @Min(1)
  quantity!: number

  /** Variante canal (ex. gid Shopify ou ID variant) — requis pour réserver le stock inventaire. */
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  sourceVariantId?: string
}

export class CreateManualCodOrderDto {
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  shopDomain!: string

  @IsOptional()
  @IsString()
  @MaxLength(120)
  sourceLabel?: string

  @IsOptional()
  @IsString()
  @MaxLength(120)
  customerFirstName?: string

  @IsOptional()
  @IsString()
  @MaxLength(120)
  customerLastName?: string

  @IsOptional()
  @IsString()
  @MaxLength(255)
  email?: string

  @IsOptional()
  @IsString()
  @MaxLength(60)
  customerPhone?: string

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address1?: string

  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string

  @IsOptional()
  @IsString()
  @MaxLength(32)
  zip?: string

  @IsOptional()
  @IsString()
  @MaxLength(600)
  notes?: string

  /** Si vrai : COD créée en « confirmée » (pas de passage par la file appels). Motif d’achat requis si paramétré. */
  @IsOptional()
  @IsBoolean()
  preConfirmed?: boolean

  /** Libellé motif d’achat (si `preConfirmed` et motifs configurés en admin). */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  purchaseReason?: string

  /** Livraison : équipe interne ou transporteur tiers (comme la colonne COD). */
  @IsOptional()
  @IsIn(['internal', 'shipper'])
  deliveryType?: 'internal' | 'shipper'

  @IsNumber()
  @Min(0.001)
  @Max(999_999_999.999)
  totalPriceTnd!: number

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ManualCodLineItemDto)
  lineItems!: ManualCodLineItemDto[]
}
