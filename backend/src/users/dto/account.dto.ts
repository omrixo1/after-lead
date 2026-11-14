import {
  IsBoolean,
  IsEmail,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator'

export class UpdateAccountProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  fullName?: string

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string

  @IsOptional()
  @IsString()
  @MaxLength(80)
  jobTitle?: string
}

export class UpdateAvatarDto {
  /** data-URL image ou null pour supprimer. */
  @IsOptional()
  avatarDataUrl?: string | null
}

export class RequestEmailChangeDto {
  @IsEmail()
  newEmail!: string

  @IsString()
  @MinLength(1)
  currentPassword!: string
}

export class ConfirmEmailChangeDto {
  @IsString()
  @MinLength(10)
  token!: string
}

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  currentPassword!: string

  @IsString()
  @MinLength(10)
  @MaxLength(128)
  newPassword!: string

  @IsOptional()
  @IsBoolean()
  keepCurrentSession?: boolean
}

export class TotpCodeDto {
  @IsString()
  @MinLength(4)
  @MaxLength(16)
  code!: string
}

export class TotpDisableDto {
  @IsString()
  @MinLength(1)
  password!: string

  @IsString()
  @MinLength(4)
  @MaxLength(16)
  code!: string
}

export class UpdateNotificationsDto {
  @IsObject()
  notifications!: Record<string, unknown>
}

export class UpdateWorkspaceSecurityDto {
  @IsOptional()
  @IsBoolean()
  requireTwoFactorForAdmins?: boolean

  @IsOptional()
  @IsBoolean()
  singleSessionPerUser?: boolean
}

export class TransferOwnershipDto {
  @IsString()
  @MinLength(1)
  targetUserId!: string
}
