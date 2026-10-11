import { IsObject, IsOptional, IsString } from 'class-validator'

export class UpdateWebsiteThemeDto {
  @IsObject()
  theme!: Record<string, unknown>

  @IsOptional()
  @IsString()
  tenantId?: string
}
