import { Type } from 'class-transformer'
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator'

/** Aligné sur `isValidCodSettingsValueSlug` (backend). */
const COD_VALUE_SLUG_RE = /^[a-z][a-z0-9_]{0,62}$/

export class CodMarkMenuItemDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  id!: string

  @IsString()
  @Matches(COD_VALUE_SLUG_RE)
  value!: string

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  label!: string
}

export class CodDisqualReasonItemDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  id!: string

  @IsString()
  @Matches(COD_VALUE_SLUG_RE)
  slug!: string

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  label!: string
}

export class CodPurchaseReasonOptionDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  id!: string

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  label!: string
}

export class PatchCodSettingsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(999)
  codMaxCallAttempts?: number

  /** Remplace la liste (libellés + ordre). Sinon utiliser `codEnabledMarkStatuses` (legacy). */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CodMarkMenuItemDto)
  codMarkMenuItems?: CodMarkMenuItemDto[]

  /** Au moins un code statut (format slug). */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  @Matches(COD_VALUE_SLUG_RE, { each: true })
  codEnabledMarkStatuses?: string[]

  /** Remplace la liste (libellés + ordre). Sinon `codDisqualificationReasonSlugs` (legacy). */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CodDisqualReasonItemDto)
  codDisqualReasonItems?: CodDisqualReasonItemDto[]

  /** Au moins un slug motif (format identique aux lignes `codDisqualReasonItems`). */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  @Matches(COD_VALUE_SLUG_RE, { each: true })
  codDisqualificationReasonSlugs?: string[]

  /** Motifs proposés dans la modale « Confirmer la commande » (`[]` = champ masqué). */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CodPurchaseReasonOptionDto)
  codPurchaseReasons?: CodPurchaseReasonOptionDto[]

  /** Libellés « source » pour les commandes manuelles (liste déroulante Orders). */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(120, { each: true })
  codManualOrderSources?: string[]

  /** Frais de livraison par défaut (TND) pour le formulaire commande manuelle. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(999_999_999.999)
  codManualOrderDefaultDeliveryFeeTnd?: number

  /** Frais de retour par défaut (TND) pour le total suggéré commande manuelle. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(999_999_999.999)
  codManualOrderDefaultReturnFeeTnd?: number
}
