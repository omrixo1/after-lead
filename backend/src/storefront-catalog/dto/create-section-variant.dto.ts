import { IsArray, IsObject, IsOptional, IsString, MaxLength } from 'class-validator'

export class CreateSectionVariantDto {
  @IsString()
  @MaxLength(64)
  sectionType!: string

  @IsString()
  @MaxLength(120)
  label!: string

  @IsOptional()
  @IsString()
  @MaxLength(512)
  thumbnail?: string

  @IsObject()
  props!: Record<string, unknown>

  @IsOptional()
  @IsArray()
  blocks?: Array<{ type: string; props: Record<string, unknown> }>
}
