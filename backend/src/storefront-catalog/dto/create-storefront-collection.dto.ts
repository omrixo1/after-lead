import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator'

export class CreateStorefrontCollectionDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  handle?: string

  /** Catégorie parente (doit être de premier niveau). */
  @IsOptional()
  @IsString()
  @MinLength(1)
  parentId?: string | null
}
