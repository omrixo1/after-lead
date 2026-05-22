import { Transform, Type } from 'class-transformer'
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator'

export class ListCrmCustomersDto {
  @IsOptional()
  @IsString()
  search?: string

  @IsOptional()
  @IsIn(['all', 'ACTIVE', 'BLACKLISTED'])
  status?: 'all' | 'ACTIVE' | 'BLACKLISTED'

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  risky?: boolean

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  notRisky?: boolean

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  blacklisted?: boolean

  @IsOptional()
  @IsString()
  cursor?: string

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number

  @IsOptional()
  @IsString()
  tenantId?: string
}
