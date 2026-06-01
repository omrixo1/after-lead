import { WalletTransactionDirection } from '@prisma/client'
import { IsEnum, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator'

export class AdjustUserWalletDto {
  @IsEnum(WalletTransactionDirection)
  direction!: WalletTransactionDirection

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  amountTnd!: number

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string
}
