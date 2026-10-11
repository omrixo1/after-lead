import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator'

export class UpdateStorefrontCollectionDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  handle?: string

  @IsOptional()
  @IsString()
  parentId?: string | null

  @IsOptional()
  @IsString()
  tenantId?: string
}
