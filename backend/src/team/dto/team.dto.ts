import { MembershipRole } from '@prisma/client'
import { IsArray, IsBoolean, IsEmail, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator'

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

/** « Ajouter un employé » : compte créé directement, sans invitation. */
export class CreateEmployeeDto {
  @IsString()
  @MaxLength(120)
  fullName!: string

  /** Téléphone tunisien (8 chiffres, +216 accepté) : identifiant de connexion. */
  @IsString()
  @MaxLength(32)
  phone!: string

  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string

  @IsArray()
  @IsString({ each: true })
  teamIds!: string[]

  @IsOptional()
  @IsEnum(MembershipRole)
  role?: MembershipRole

  /** Défaut : true. */
  @IsOptional()
  @IsBoolean()
  mustChangePassword?: boolean
}

/** Réinitialisation par un admin : mot de passe choisi, sinon généré. */
export class ResetMemberPasswordDto {
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password?: string

  /** Défaut : true. */
  @IsOptional()
  @IsBoolean()
  mustChangePassword?: boolean
}

/** Donne un accès application à un préparateur sans compte (garde l’historique). */
export class GrantMemberAccessDto {
  @IsString()
  @MaxLength(32)
  phone!: string

  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string

  @IsOptional()
  @IsBoolean()
  mustChangePassword?: boolean
}
