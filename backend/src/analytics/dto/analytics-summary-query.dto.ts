import { Type } from 'class-transformer'
import { IsIn, IsNumber, IsOptional, IsString, Min } from 'class-validator'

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

  /** Devise d’affichage des KPI monétaires (USD = Meta/Shopify, TND = reporting local). */
  @IsOptional()
  @IsIn(['USD', 'TND'])
  reportingCurrency?: 'USD' | 'TND'
}
