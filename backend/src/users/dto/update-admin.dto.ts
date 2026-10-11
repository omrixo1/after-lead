import { Transform } from 'class-transformer'
import {
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator'

export class UpdateAdminDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  fullName?: string

  @IsOptional()
  @IsEmail()
  email?: string

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string

  /** Montant en TND ; `null` pour effacer (efface aussi le type). */
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined) return undefined
    if (value === null || value === '') return null
    const n = typeof value === 'number' ? value : Number(String(value).replace(',', '.'))
    return Number.isFinite(n) ? n : value
  })
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(99_999_999)
  salaryTnd?: number | null

  /** monthly | weekly | per_task — `null` avec `salaryTnd` null. */
  @IsOptional()
  @IsIn(['monthly', 'weekly', 'per_task'])
  salaryPaymentType?: 'monthly' | 'weekly' | 'per_task' | null

  /** Si fourni, remplace le mot de passe (min. 8 caractères). */
  @IsOptional()
  @IsString()
  @MinLength(8)
  password?: string

  /** Si fourni, remplace les modules attribués (liste complète). */
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  roleIds?: string[]

  /** Si fourni, remplace les accès modules frontend. */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MinLength(1, { each: true })
  moduleAccess?: string[]

  /** Si fourni, remplace les boutiques autorisées (au moins une). */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  @MinLength(1, { each: true })
  shopifyStoreIds?: string[]
}
