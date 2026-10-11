import { IsBoolean, IsOptional, IsString, MinLength } from 'class-validator'

export class PatchCrmBlacklistDto {
  @IsString()
  @MinLength(3)
  phone!: string

  @IsBoolean()
  blacklisted!: boolean

  @IsOptional()
  @IsString()
  tenantId?: string
}
