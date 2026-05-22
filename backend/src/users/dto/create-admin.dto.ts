import { Type } from 'class-transformer'
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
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

export class CreateAdminDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  fullName?: string

  @IsEmail()
  email!: string

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string

  /** Montant en TND (optionnel) — voir `salaryPaymentType`. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(99_999_999)
  salaryTnd?: number

  /** monthly | weekly | per_task — défaut `monthly` si `salaryTnd` est fourni. */
  @IsOptional()
  @IsIn(['monthly', 'weekly', 'per_task'])
  salaryPaymentType?: 'monthly' | 'weekly' | 'per_task'

  /** Si `false`, le compte est créé sans connexion ERP possible (mot de passe interne aléatoire). */
  @IsOptional()
  @IsBoolean()
  dashboardAccess?: boolean

  @ValidateIf((o: CreateAdminDto) => o.dashboardAccess !== false)
  @IsString()
  @MinLength(8)
  password?: string

  /** IDs des rôles (modules) à attribuer à la création */
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  roleIds?: string[]

  /** Routes/modules frontend autorisés (ex. /delivery, /pack-pick). */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MinLength(1, { each: true })
  moduleAccess?: string[]

  /** IDs des boutiques Shopify (cuid) — au moins une boutique requise. */
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  @MinLength(1, { each: true })
  shopifyStoreIds!: string[]
}
