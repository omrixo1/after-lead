import { Transform, Type } from 'class-transformer'
import { IsBoolean, IsInt, IsOptional, IsString, Max, Min } from 'class-validator'

export class FinanceSummaryQueryDto {
  @IsOptional()
  @IsString()
  channelIntegrationId?: string

  /** ISO date début (inclus) */
  @IsOptional()
  @IsString()
  from?: string

  /** ISO date fin (inclus) */
  @IsOptional()
  @IsString()
  to?: string

  /** Si true : revenus / retours / pertes endommagées limités aux commandes COD (`isCod`). */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  codOnly?: boolean
}

export class FinanceOrdersQueryDto {
  @IsOptional()
  @IsString()
  channelIntegrationId?: string

  @IsOptional()
  @IsString()
  from?: string

  @IsOptional()
  @IsString()
  to?: string

  @IsOptional()
  @IsString()
  status?: string

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  isCod?: boolean

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  page?: number
}
