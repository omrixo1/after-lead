import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator'

export class UpdateCompanyDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string

  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  email?: string

  @IsOptional()
  @IsString()
  @MaxLength(80)
  taxId?: string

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
