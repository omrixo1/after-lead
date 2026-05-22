import { IsString, MaxLength, MinLength } from 'class-validator'

export class CreateDeliveryReasonDto {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  label!: string
}

export class UpdateDeliveryReasonDto {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  label!: string
}
