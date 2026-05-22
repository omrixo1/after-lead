import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator'

export class StartShopifyOAuthDto {
  /** Domaine Shopify géré, ex: stectz-ne.myshopify.com */
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  shopDomain!: string

  /** Super-admin sans tenant sur le JWT : passer l’identifiant du tenant cible. */
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(64)
  tenantId?: string
}
