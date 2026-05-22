import { Transform, Type } from 'class-transformer'
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator'

export const PACK_PICK_VIEWS = ['to-pack', 'ready', 'in-progress', 'completed', 'all'] as const
export type PackPickView = (typeof PACK_PICK_VIEWS)[number]

export class ListPackPickOrdersDto {
  @IsOptional()
  @IsIn(PACK_PICK_VIEWS)
  view?: PackPickView

  /** Filtre file livraison agent (LIVRAISON_INTERNE | LIVRAISON_EXTERNE). */
  @IsOptional()
  @IsIn(['LIVRAISON_INTERNE', 'LIVRAISON_EXTERNE'])
  fulfillmentType?: 'LIVRAISON_INTERNE' | 'LIVRAISON_EXTERNE'

  /** Filtre boutique (domaine Shopify), optionnel. */
  @IsOptional()
  @IsString()
  shopDomain?: string

  /** Entrepôt de préparation (`PackPickOrder.warehouseId`). */
  @IsOptional()
  @IsString()
  warehouseId?: string

  @IsOptional()
  @IsString()
  tenantId?: string

  /**
   * Si true : restreint aux commandes dont `assignedDriverId` correspond à l’utilisateur connecté
   * (vue livreur sur `/delivery`). La file Pack & Pick back-office n’envoie pas ce flag.
   */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  assignedToMe?: boolean

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number

  /** Curseur = `PackPickOrder.id` de la dernière ligne de la page précédente. */
  @IsOptional()
  @IsString()
  cursor?: string
}
