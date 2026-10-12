import { IsString, Length, Matches } from 'class-validator'

export class TotpEnableDto {
  /** Code TOTP à 6 chiffres pour confirmer l’enrôlement. */
  @IsString()
  @Length(6, 6)
  @Matches(/^\d{6}$/)
  code!: string
}

export class TotpVerifyDto {
  @IsString()
  @Length(6, 6)
  @Matches(/^\d{6}$/)
  code!: string
}
