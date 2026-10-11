import { Type } from 'class-transformer'
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator'

const FULFILLMENT_TYPES = [
  'LIVRAISON_INTERNE',
  'LIVRAISON_EXTERNE',
  'FULFILLMENT_CENTER',
] as const

export class ConfirmationKpisQueryDto {
  @IsOptional()
  @IsString()
  channelIntegrationId?: string

  @IsOptional()
  @IsString()
  from?: string

  @IsOptional()
  @IsString()
  to?: string

  @IsIn(['interne', 'externe'])
  scope!: 'interne' | 'externe'

  /** Dernière mise à jour par l’agent de confirmation (`updatedById`). */
  @IsOptional()
  @IsString()
  agentUserId?: string

  @IsOptional()
  @IsIn(FULFILLMENT_TYPES)
  fulfillmentType?: (typeof FULFILLMENT_TYPES)[number]
}

export class ConfirmationKpiFiltersQueryDto {
  @IsOptional()
  @IsString()
  channelIntegrationId?: string

  @IsOptional()
  @IsString()
  from?: string

  @IsOptional()
  @IsString()
  to?: string

  @IsIn(['interne', 'externe'])
  scope!: 'interne' | 'externe'
}

export class ConfirmationKpisTrendsQueryDto extends ConfirmationKpisQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2)
  @Max(12)
  buckets?: number
}
