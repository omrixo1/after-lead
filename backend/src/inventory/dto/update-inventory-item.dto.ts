import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator'

export class UpdateInventoryItemDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  designation?: string

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string
}
