import { Type } from 'class-transformer'
import { IsInt, IsISO8601, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator'

export class ListAuditLogsDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  actorUserId?: string

  @IsOptional()
  @IsString()
  @MaxLength(80)
  action?: string

  @IsOptional()
  @IsISO8601()
  from?: string

  @IsOptional()
  @IsISO8601()
  to?: string

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number
}
