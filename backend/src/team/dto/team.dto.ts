import { MembershipRole } from '@prisma/client'
import { IsArray, IsEmail, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator'

export class CreateTenantInvitationDto {
  @IsEmail()
  email!: string

  @IsEnum(MembershipRole)
  role!: MembershipRole

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  teamIds?: string[]
}

export class UpdateMembershipRoleDto {
  @IsEnum(MembershipRole)
  role!: MembershipRole

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  teamIds?: string[]
}

export class AcceptTenantInvitationDto {
  @IsString()
  @MinLength(20)
  token!: string

  @IsOptional()
  @IsString()
  @MaxLength(160)
  fullName?: string

  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password?: string
}
