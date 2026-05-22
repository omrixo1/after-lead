import { WalletTransactionDirection, WalletTransactionType } from '@prisma/client'
import { IsEnum, IsNumber, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator'

export class CreateWalletTransactionDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  tenantId?: string

  @IsEnum(WalletTransactionDirection)
  direction!: WalletTransactionDirection

  @IsEnum(WalletTransactionType)
  type!: WalletTransactionType

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  amountTnd!: number

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string
}
