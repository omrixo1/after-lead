import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator'

export class CreatePlatformTenantDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string

  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  @MaxLength(80)
  slug?: string

  @IsEmail()
  ownerEmail!: string

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  ownerFullName!: string

  @IsOptional()
  @IsString()
  @MaxLength(40)
  ownerPhone?: string

  /**
   * When set, create the OWNER user with this password (mustChangePassword=true)
   * and skip the invitation link. Never logged after the response.
   */
  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, {
    message: 'Le mot de passe doit contenir au moins une lettre et un chiffre.',
  })
  ownerPassword?: string

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  warehouseGovernorate!: string

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  warehouseCity!: string

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  warehouseAddress!: string
}

export class ResetOwnerPasswordDto {
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, {
    message: 'Le mot de passe doit contenir au moins une lettre et un chiffre.',
  })
  password!: string
}
