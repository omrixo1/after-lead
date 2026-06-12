import { IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator'

export class UpdateWebsitePageDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  slug?: string

  @IsOptional()
  @IsObject()
  draftContent?: Record<string, unknown>

  @IsOptional()
  @IsString()
  tenantId?: string
}
