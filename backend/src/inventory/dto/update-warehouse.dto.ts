import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator'

export class UpdateWarehouseDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name?: string

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean

  @IsOptional()
  @IsString()
  @MaxLength(300)
  addressLine1?: string

  @IsOptional()
  @IsString()
  @MaxLength(300)
  addressLine2?: string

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
  @MaxLength(120)
  province?: string

  @IsOptional()
  @IsString()
  @MaxLength(120)
  country?: string
}
