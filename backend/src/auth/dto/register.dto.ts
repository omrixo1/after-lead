import { IsBoolean, IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator'

export class RegisterDto {
  @IsEmail()
  email!: string

  @IsString()
  @MinLength(8)
  password!: string

  /** Display name / company shown in the ERP. */
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  tenantName!: string

  /** Optional; if omitted, derived from tenantName with uniqueness retries. */
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  tenantSlug?: string

  /** Optional profile name for the registering user. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  fullName?: string

  @IsString()
  @IsNotEmpty()
  cfTurnstileToken!: string

  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean
}
