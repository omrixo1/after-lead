import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator'

export class SetPackPickDeliveryModeDto {
  @IsIn(['LIVRAISON_INTERNE', 'LIVRAISON_EXTERNE'])
  fulfillmentType!: 'LIVRAISON_INTERNE' | 'LIVRAISON_EXTERNE'

  /** Préremplit le transporteur (livraison externe). */
  @IsOptional()
  @IsString()
  @MaxLength(160)
  carrierName?: string
}
