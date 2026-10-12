import { IsEmail, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator'

export class UpdatePlatformCompanyDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  legalName?: string

  @IsOptional()
  @ValidateIf((_, value) => typeof value === 'string' && value.trim().length > 0)
  @IsEmail()
  @MaxLength(160)
  email?: string

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone2?: string

  @IsOptional()
  @IsString()
  @MaxLength(40)
  taxId?: string

  @IsOptional()
  @IsString()
  @MaxLength(8)
  vatRate?: string

  @IsOptional()
  @IsString()
  @MaxLength(8)
  currency?: string

  @IsOptional()
  @IsString()
  @MaxLength(200)
  addressLine?: string

  @IsOptional()
  @IsString()
  @MaxLength(20)
  postalCode?: string

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string

  @IsOptional()
  @IsString()
  @MaxLength(80)
  country?: string

  @IsOptional()
  @IsString()
  @MaxLength(1_500_000)
  logo?: string
}
