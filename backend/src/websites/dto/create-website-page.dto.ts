import { IsString, MaxLength, MinLength } from 'class-validator'

export class CreateWebsitePageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  slug!: string
}
