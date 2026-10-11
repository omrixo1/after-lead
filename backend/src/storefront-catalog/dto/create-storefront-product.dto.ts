import { StorefrontProductStatus } from '@prisma/client'
import { Type } from 'class-transformer'
import {
  IsArray,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator'

import { CreateStorefrontNativeInventoryDto } from './create-storefront-native-inventory.dto'

export class CreateStorefrontProductDto {
  @IsString()
  @MinLength(1)
  websiteId!: string

  @ValidateIf((dto: CreateStorefrontProductDto) => dto.createInventory == null)
  @IsString()
  @MinLength(1)
  inventoryItemId?: string

  @ValidateIf((dto: CreateStorefrontProductDto) => !dto.inventoryItemId?.trim())
  @ValidateNested()
  @Type(() => CreateStorefrontNativeInventoryDto)
  createInventory?: CreateStorefrontNativeInventoryDto

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  handle?: string

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  description?: string

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  salePrice!: number

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  compareAtPrice?: number

  @IsOptional()
  @IsString()
  @MaxLength(8)
  currency?: string

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  images?: string[]

  @IsOptional()
  @IsEnum(StorefrontProductStatus)
  status?: StorefrontProductStatus
}
