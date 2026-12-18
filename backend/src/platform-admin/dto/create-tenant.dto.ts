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
}
