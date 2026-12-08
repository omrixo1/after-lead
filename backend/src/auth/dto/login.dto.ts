import { IsBoolean, IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator'

/** Connexion marchand : `email` accepte un e-mail OU un téléphone tunisien (+216 normalisé côté serveur). */
export class LoginDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(254)
  email!: string

  @IsString()
  @MinLength(8)
  password!: string

  @IsString()
  @IsNotEmpty()
  cfTurnstileToken!: string

  /** When false, auth cookies are session-only (no Max-Age). Default true. */
  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean
}

/** Console plateforme : e-mail uniquement. */
export class PlatformLoginDto {
  @IsEmail()
  email!: string

  @IsString()
  @MinLength(8)
  password!: string

  @IsString()
  @IsNotEmpty()
  cfTurnstileToken!: string
}
