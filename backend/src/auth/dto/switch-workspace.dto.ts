import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator'

export class SwitchWorkspaceDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  tenantId!: string
}

export class CreateWorkspaceDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string

  @IsOptional()
  @IsString()
  @MaxLength(2_000_000)
  logo?: string | null
}
