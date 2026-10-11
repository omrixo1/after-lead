import { IsBoolean, IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator'

export class UpdatePlatformUserDto {
  @IsOptional()
  @IsEmail()
  email?: string

  @IsOptional()
  @IsString()
  @MaxLength(120)
  fullName?: string

  @IsOptional()
  @IsBoolean()
  isSuperAdmin?: boolean

  @IsOptional()
  @IsString()
  @MinLength(8)
  password?: string
}
