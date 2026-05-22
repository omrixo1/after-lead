import { IsBoolean, IsOptional, IsString } from 'class-validator'

export class PatchCrmCustomerBlacklistDto {
  @IsBoolean()
  blacklisted!: boolean

  @IsOptional()
  @IsString()
  tenantId?: string
}
