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

/**
 * « Ajouter un employé » / « Ajouter un préparateur » : compte créé directement, sans invitation ni e-mail envoyé.
 * Avec `password` : accès à l’application (téléphone requis). Sans `password` : préparateur plateau sans accès.
 */
export class CreateEmployeeDto {
  @IsString()
  @MaxLength(120)
  fullName!: string

  /** Téléphone tunisien (8 chiffres, +216 accepté) : identifiant de connexion. */
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string

  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string

  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password?: string

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  teamIds?: string[]

  @IsOptional()
  @IsEnum(MembershipRole)
  role?: MembershipRole

  /** Défaut : true (avec mot de passe). */
  @IsOptional()
  @IsBoolean()
  mustChangePassword?: boolean
}

/** « Modifier » un employé : nom, téléphone, e-mail (vide = aucun), équipes. */
export class UpdateEmployeeDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  fullName?: string

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string | null

  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string | null

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  teamIds?: string[]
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
