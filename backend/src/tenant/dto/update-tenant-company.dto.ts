import { IsIn, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator'

import { DOCUMENT_LOCALES, type DocumentLocale } from '../document-locale'

/** null = champ vidé. @IsOptional ignore null et undefined. */
export class UpdateTenantCompanyDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  legalName?: string | null

  @IsOptional()
  @IsString()
  @MaxLength(160)
  tradeName?: string | null

  @IsOptional()
  @IsString()
  @MaxLength(1_500_000)
  logo?: string | null

  @IsOptional()
  @IsString()
  @MaxLength(40)
  taxId?: string | null

  @IsOptional()
  @IsString()
  @MaxLength(40)
  rne?: string | null

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string | null

  @IsOptional()
  @IsString()
  @MaxLength(160)
  email?: string | null

  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string | null

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string | null

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string | null

  @IsOptional()
  @IsString()
  @MaxLength(80)
  governorate?: string | null

  @IsOptional()
  @IsString()
  @MaxLength(20)
  postalCode?: string | null

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  vatRate?: number

  @IsOptional()
  @IsIn(DOCUMENT_LOCALES)
  documentLocale?: DocumentLocale
}
