import { IsEmail, IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator'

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
