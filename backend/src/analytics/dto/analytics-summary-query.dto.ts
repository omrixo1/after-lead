import { Type } from 'class-transformer'
import { IsNumber, IsOptional, IsString, Min } from 'class-validator'

export class AnalyticsSummaryQueryDto {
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
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  adSpend?: number
}
