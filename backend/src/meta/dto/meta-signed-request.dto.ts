import { IsString, MinLength } from 'class-validator'

export class MetaSignedRequestDto {
  @IsString()
  @MinLength(1)
  signed_request!: string
}
