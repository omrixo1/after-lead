import { IsNotEmpty, IsOptional, IsString } from 'class-validator'

export class SelectMetaAccountDto {
  @IsString()
  @IsNotEmpty()
  adAccountId!: string

  @IsString()
  @IsNotEmpty()
  adAccountName!: string

  @IsOptional()
  @IsString()
  adAccountCurrency?: string

  @IsOptional()
  @IsString()
  businessId?: string

  @IsOptional()
  @IsString()
  businessName?: string
}
