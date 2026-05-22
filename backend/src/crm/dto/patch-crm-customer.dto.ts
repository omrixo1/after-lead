import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator'

export class PatchCrmCustomerDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string | null

  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  email?: string | null

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  notes?: string | null

  @IsOptional()
  @IsString()
  tenantId?: string
}
