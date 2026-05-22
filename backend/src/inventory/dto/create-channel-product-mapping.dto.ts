import { ChannelType } from '@prisma/client'
import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator'

export class CreateChannelProductMappingDto {
  @IsString()
  @MinLength(1)
  inventoryItemId!: string

  @IsEnum(ChannelType)
  channelType!: ChannelType

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  sourceVariantId!: string

  @IsOptional()
  @IsString()
  @MaxLength(200)
  sourceProductId?: string | null

  @IsOptional()
  @IsString()
  @MaxLength(200)
  channelSku?: string | null

  @IsOptional()
  @IsString()
  @MaxLength(500)
  channelName?: string | null

  @IsOptional()
  @IsBoolean()
  isActive?: boolean
}
