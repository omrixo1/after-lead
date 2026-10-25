import {
  Equals,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator'

export class CompleteGoogleSignupDto {
  @IsString()
  @IsNotEmpty()
  token!: string

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  tenantName!: string

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string

  @IsBoolean()
  @Equals(true, { message: 'Vous devez accepter les conditions d’utilisation' })
  acceptedTerms!: boolean

  @IsString()
  @IsNotEmpty()
  cfTurnstileToken!: string
}
