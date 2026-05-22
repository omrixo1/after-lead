import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator'

export class UpdateProfileDto {
  @IsOptional()
  @IsEmail()
  email?: string

  @IsOptional()
  @IsString()
  fullName?: string

  @IsString()
  @MinLength(1)
  currentPassword!: string
}
