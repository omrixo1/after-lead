import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator'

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
}
