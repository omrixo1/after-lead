import { Transform, Type } from 'class-transformer'
import { IsIn, IsInt, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator'

import { parseStringArrayQuery } from '../analytics-query.util'

const FULFILLMENT_TYPES = [
  'LIVRAISON_INTERNE',
  'LIVRAISON_EXTERNE',
  'FULFILLMENT_CENTER',
] as const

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

  /** Meta campaign IDs — scopes spend and UTM-matched orders. */
  @IsOptional()
  @Transform(({ value }) => parseStringArrayQuery(value))
  @IsString({ each: true })
  campaignIds?: string[]

  /** Inventory SKUs — scopes orders and line-item revenue. */
  @IsOptional()
  @Transform(({ value }) => parseStringArrayQuery(value))
  @IsString({ each: true })
  skus?: string[]

  /** Filter KPIs to orders with this execution fulfillment type. */
  @IsOptional()
  @IsIn(FULFILLMENT_TYPES)
  fulfillmentType?: (typeof FULFILLMENT_TYPES)[number]
}

export class AnalyticsTrendsQueryDto extends AnalyticsSummaryQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2)
  @Max(12)
  buckets?: number
}

export class AnalyticsProductsQueryDto {
  @IsOptional()
  @IsString()
  from?: string

  @IsOptional()
  @IsString()
  to?: string

  @IsOptional()
  @IsString()
  channelIntegrationId?: string

  @IsOptional()
  @IsIn(['USD', 'TND'])
  reportingCurrency?: 'USD' | 'TND'
}
