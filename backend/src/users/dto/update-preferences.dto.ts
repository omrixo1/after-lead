import { IsBoolean, IsIn, IsObject, IsOptional, IsString, MaxLength } from 'class-validator'

export class UpdatePreferencesDto {
  @IsOptional()
  @IsBoolean()
  weeklyDigest?: boolean

  @IsOptional()
  @IsBoolean()
  securityAlerts?: boolean

  @IsOptional()
  @IsString()
  @IsIn(['fr', 'en', 'ar'])
  locale?: string

  @IsOptional()
  @IsString()
  @MaxLength(120)
  timezone?: string

  @IsOptional()
  @IsString()
  @IsIn(['small', 'normal', 'large'])
  fontScale?: string

  @IsOptional()
  @IsString()
  @IsIn(['compact', 'comfortable'])
  cardDensity?: string

  @IsOptional()
  @IsString()
  @IsIn(['small', 'normal', 'wide'])
  sidebarSize?: string

  @IsOptional()
  @IsString()
  @IsIn(['compact', 'wide', 'full'])
  contentWidth?: string

  /** Apparence personnelle (objet partiel, assaini côté service). */
  @IsOptional()
  @IsObject()
  appearance?: Record<string, unknown>

  /** Groupes de navigation ouverts/repliés (assaini côté service). */
  @IsOptional()
  @IsObject()
  navState?: Record<string, unknown>

  /** Préférences UI côté client (colonnes, KPI, sidebar, vues, onglets). */
  @IsOptional()
  @IsObject()
  clientPrefs?: Record<string, unknown>

  /** Filtre marque global (null = toutes les marques). Empty string clears. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  selectedBoutiqueId?: string | null
}
