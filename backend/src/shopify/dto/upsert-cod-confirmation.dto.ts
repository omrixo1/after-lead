import {
  Allow,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  NotEquals,
  ValidateIf,
} from 'class-validator'

/** Statut COD : codes historiques + entrées configurées dans le menu « Marquer » (slug). */
const COD_STATUS_SLUG_RE = /^[a-z][a-z0-9_]{0,62}$/
const COD_DISQUAL_SLUG_RE = /^[a-z][a-z0-9_]{0,62}$/

export class UpsertCodConfirmationDto {
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  shopDomain!: string

  @IsInt()
  @NotEquals(0)
  orderId!: number

  @IsString()
  @Matches(COD_STATUS_SLUG_RE)
  status!: string

  @IsOptional()
  @IsString()
  @MaxLength(120)
  customerName?: string

  @IsOptional()
  @IsString()
  @MaxLength(60)
  customerPhone?: string

  @IsOptional()
  @IsString()
  @MaxLength(60)
  secondaryPhone?: string

  @IsOptional()
  @IsString()
  @MaxLength(500)
  addressLine2?: string

  @IsOptional()
  @IsString()
  @MaxLength(600)
  notes?: string

  /** Facultatif pour statut `confirmed` ; `null` pour effacer le motif enregistré. */
  @IsOptional()
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(200)
  purchaseReason?: string | null

  /** null = effacer le choix (report Pack & Pick) ; omis = ne pas modifier. */
  @IsOptional()
  @Allow()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsIn(['internal', 'shipper'])
  deliveryType?: 'internal' | 'shipper' | null

  /** Disponibilité client (livraison interne), ex. 09:00 — ignoré / effacé côté service si deliveryType ≠ internal. */
  @IsOptional()
  @IsString()
  @MaxLength(8)
  deliveryAvailableFrom?: string | null

  @IsOptional()
  @IsString()
  @MaxLength(8)
  deliveryAvailableTo?: string | null

  @IsOptional()
  @IsString()
  @MaxLength(500)
  deliveryAvailableNote?: string | null

  @IsOptional()
  @IsIn(['pending', 'scheduled', 'out_for_delivery', 'delivered', 'returned', 'cancelled', 'failed'])
  internalDeliveryStatus?:
    | 'pending'
    | 'scheduled'
    | 'out_for_delivery'
    | 'delivered'
    | 'returned'
    | 'cancelled'
    | 'failed'

  /** Si vrai avec `status: called` ou `callback_scheduled`, force un nouvel incrément des tentatives même si le statut était déjà le même (nouvel enregistrement). */
  @IsOptional()
  @IsBoolean()
  bumpCallAttempt?: boolean

  /** ISO 8601 — obligatoire lors du passage en `callback_scheduled` ; ignoré pour les autres statuts (effacé en base). */
  @IsOptional()
  @IsDateString()
  scheduledCallAt?: string

  /** ISO 8601 — obligatoire lors du passage en livraison interne `scheduled`. */
  @IsOptional()
  @IsDateString()
  scheduledDeliveryAt?: string

  /** Slug motif — requis pour passage manuel en `disqualified`, et pour révoquer une confirmation (`cancelled`). */
  @IsOptional()
  @IsString()
  @Matches(COD_DISQUAL_SLUG_RE)
  @MaxLength(64)
  disqualifiedReasonSlug?: string

  /** When both LIVRAISON_EXTERNE and FULFILLMENT_CENTER are active, required for shipper confirmations (matches COD UI). */
  @IsOptional()
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsIn(['internal', 'externe', 'fulfillment'])
  deliveryUiOption?: 'internal' | 'externe' | 'fulfillment' | null

  /** Confirmation malgré client blacklisté (409 sinon) — réservé aux comptes autorisés côté UI. */
  @IsOptional()
  @IsBoolean()
  force?: boolean

  /** Livraison interne : entrepôt de préparation (requis si plusieurs entrepôts éligibles). */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  warehouseId?: string | null
}
