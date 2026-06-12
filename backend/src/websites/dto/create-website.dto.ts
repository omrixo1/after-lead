import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator'

export class CreateWebsiteDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  subdomain!: string

  /** Preset vitrine (copie theme + sections — pas de lien persistant). */
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  presetId?: string
}
