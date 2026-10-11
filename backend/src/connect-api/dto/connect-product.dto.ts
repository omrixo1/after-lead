import { Type } from 'class-transformer'
import {
  ArrayMinSize,
  IsArray,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator'

export class ConnectProductVariantDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  sourceVariantId!: string

  @IsOptional()
  @IsString()
  @MaxLength(128)
  sourceProductId?: string

  @IsOptional()
  @IsString()
  @MaxLength(128)
  sku?: string

  @IsString()
  @MinLength(1)
  @MaxLength(512)
  name!: string

  @IsOptional()
  @IsNumber()
  price?: number

  @IsOptional()
  @IsNumber()
  inventoryQuantity?: number
}

export class UpsertConnectProductsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ConnectProductVariantDto)
  products!: ConnectProductVariantDto[]
}
