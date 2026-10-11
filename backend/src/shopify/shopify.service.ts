import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  forwardRef,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { HrTaskEventType } from '@prisma/client'
import type { ChannelType, FulfillmentType, ManualCodOrder } from '@prisma/client'
import { Prisma } from '@prisma/client'
import * as crypto from 'crypto'

import { AppSettingsService } from '../app-settings/app-settings.service'
import {
  isPrismaMissingColumn,
  UNIVERSAL_ORDER_COD_LIFECYCLE_INCLUDE,
} from '../common/prisma-compat'
import { resolveBackendPublicUrl } from '../common/backend-public-url'
import type { NormalizedOrderLineItem } from '../channels/base-channel.adapter'
import type { ChannelIntegrationForAdapter } from '../channels/channel-api.types'
import { CrmService } from '../crm/crm.service'
import { ChannelService } from '../channels/channel.service'
import { HrEarningsService } from '../hr-earnings/hr-earnings.service'
import { InventoryService } from '../inventory/inventory.service'
import {
  codConfirmationScopedWhere,
  findCodOrderConfirmation,
  upsertCodOrderConfirmation,
  type CodConfirmationKey,
} from '../cod/cod-order-confirmation.repository'
import { PrismaService } from '../prisma/prisma.service'
import { FulfillmentCenterDispatchService } from '../fulfillment-centers/fulfillment-center-dispatch.service'
import { PackPickService } from '../pack-pick/pack-pick.service'
import { OrderLifecycleService } from '../orders/order-lifecycle.service'
import { pickCodApiChannelMode, resolveCodTableChannelIntegrationRef } from '../orders/cod-channel-resolution.util'
import {
  filterCodScopedOrderIds,
  isCodScopedOrderId,
} from '../orders/cod-scoped-order-id.util'
import { runWithManualSyntheticOrderIdRetry } from '../orders/manual-synthetic-order-id-retry.util'
import {
  decodeCodTableMergeCursor,
  encodeCodTableMergeCursor,
  paginateCodTableMergedOrders,
} from '../orders/cod-table-page-merge.util'
import { shouldShowFulfillmentConfigBadges } from '../orders/fulfillment-config-badges.util'
import { resolveOrderDeliveryStatus } from '../orders/order-delivery-status.util'
import {
  badCod,
  COD_FULFILLMENT_ERROR_CODES,
  defaultPackPickExecutionWhenDeferred,
  buildFulfillmentModesSnapshot,
  effectiveFulfillmentTypeFromOrder,
  executionFulfillmentTypeAtCodConfirm,
  fulfillmentConfigTypeForApi,
  fulfillmentModesForUniversalOrder,
  inferPreviewCodDeliveryWhenUnset,
  isBadRequestWithCodCode,
  normalizeFulfillmentModesFromConfig,
  resolveExecutionFulfillmentType,
  type CodDeliveryUiOption,
} from '../orders/resolve-execution-fulfillment-type'

import {
  type CodTableShopifyOrder,
  type ConfLite,
  codCandidate,
  computeCodOrderDoublonFlags,
  matchesFinancialFilter,
  orderInCreatedRange,
  orderMatchesCodSearch,
  sortCodOrdersLikeFrontend,
} from '../orders/cod-orders-table.util'
import type { CreateManualCodOrderDto } from '../orders/dto/create-manual-cod-order.dto'
import type { ListCodOrdersTableDto } from '../orders/dto/list-cod-orders-table.dto'
import {
  extractStorefrontWebsiteIdFromShopDomain,
  websiteStorefrontShopDomain,
} from '../websites/website-channel.service'

const FETCH_TIMEOUT_MS = 25_000
const MAX_RETRIES = 2

/** Gap between `/orders.json` ID chunk requests (COD status ≠ `all`) to avoid REST burst limits. */
const COD_ORDERS_BY_IDS_CHUNK_GAP_MS = 500
/** Extra backoff when `X-Shopify-Shop-Api-Call-Limit` shows bucket nearly full (`used/max`). */
const COD_ORDERS_BY_IDS_NEAR_LIMIT_GAP_MS = 2000
/** If `used >= max - headroom`, wait `COD_ORDERS_BY_IDS_NEAR_LIMIT_GAP_MS` instead of the base gap. */
const COD_ORDERS_BY_IDS_NEAR_LIMIT_HEADROOM = 2
/** Avoid re-fetching full COD candidate set on every small UI refresh/filter tweak. */
const COD_TABLE_CANDIDATES_CACHE_TTL_MS = 20_000
/** If COD open-order scan has no date bounds, only pull recent orders (avoids multi-minute requests → proxy 502). */
const COD_OPEN_ORDER_SCAN_DEFAULT_LOOKBACK_MS = 120 * 24 * 60 * 60 * 1000
/** Hard cap on REST pages when walking open orders (~250/page). */
const MAX_COD_CANDIDATE_ORDER_PAGES = 120
const COD_DOUBLON_WINDOW_MS = 7 * 24 * 60 * 60 * 1000
/** Clés de tri merge COD (scan fenêtre 120j) — hydratation complète réservée à la page courante. */
const COD_TABLE_UO_MERGE_SELECT = {
  id: true,
  sourceOrderId: true,
  firstSeenAt: true,
} as const satisfies Prisma.UniversalOrderSelect
const COD_TABLE_UO_PAGE_SELECT = {
  id: true,
  sourceOrderId: true,
  sourceOrderNumber: true,
  status: true,
  customerEmail: true,
  customerName: true,
  customerPhone: true,
  shippingAddress: true,
  financialStatus: true,
  fulfillmentStatus: true,
  currency: true,
  totalPrice: true,
  firstSeenAt: true,
  lastSeenAt: true,
  utmSource: true,
  utmMedium: true,
  utmCampaign: true,
  paymentMethod: true,
  isCod: true,
  blacklistedCustomer: true,
  warehouseId: true,
  executionFulfillmentType: true,
  fulfillmentActiveModesSnapshot: true,
  lineItems: true,
  fulfillmentConfig: {
    select: { type: true, fulfillmentActiveModes: true },
  },
  warehouse: { select: { name: true } },
} as const satisfies Prisma.UniversalOrderSelect

type CodUniversalOrderResolved = Prisma.UniversalOrderGetPayload<{
  include: typeof UNIVERSAL_ORDER_COD_LIFECYCLE_INCLUDE
}>

export interface ShopifyOrdersQuery {
  limit?: number
  page_info?: string
  cursor?: string
  status?: 'open' | 'closed' | 'cancelled' | 'any'
  financial_status?: string
  fulfillment_status?: string
  /** Filtre sur `FulfillmentConfig.type` lié à la commande (ERP). */
  fulfillment_type?: 'FULFILLMENT_CENTER' | 'LIVRAISON_INTERNE' | 'LIVRAISON_EXTERNE'
  /** ISO 8601 (ex. `2026-05-01T00:00:00Z`). Ignored when using `page_info`. */
  created_at_min?: string
  /** ISO 8601 (ex. `2026-05-02T23:59:59Z`). Ignored when using `page_info`. */
  created_at_max?: string
  /** Inclure les métadonnées COD (join `CodOrderConfirmation`) : plus coûteux. */
  include_cod?: boolean
}

export interface ShopifyAddress {
  first_name?: string | null
  last_name?: string | null
  phone?: string | null
  address1?: string | null
  address2?: string | null
  city?: string | null
  zip?: string | null
  province?: string | null
  country?: string | null
}

export interface ShopifyCustomer {
  id?: number
  first_name?: string | null
  last_name?: string | null
  email?: string | null
}

export interface ShopifyLineItem {
  id: number
  title: string
  quantity: number
  sku?: string | null
}

export interface ShopifyOrder {
  id: number
  name: string
  email?: string | null
  created_at: string
  updated_at?: string
  cancelled_at?: string | null
  closed_at?: string | null
  financial_status: string | null
  fulfillment_status: string | null
  currency: string
  total_price: string
  subtotal_price?: string | null
  customer?: ShopifyCustomer | null
  shipping_address?: ShopifyAddress | null
  billing_address?: ShopifyAddress | null
  line_items: ShopifyLineItem[]
  utmSource?: string | null
  utmMedium?: string | null
  utmCampaign?: string | null
  paymentMethod?: string | null
  isCod?: boolean
  /** Type logistique de la config ERP liée à la commande (si jointure disponible). */
  fulfillmentConfigType?: 'FULFILLMENT_CENTER' | 'LIVRAISON_INTERNE' | 'LIVRAISON_EXTERNE' | null
  /** Chemin logistique figé après confirmation (source de vérité pour libellés). */
  executionFulfillmentType?: 'FULFILLMENT_CENTER' | 'LIVRAISON_INTERNE' | 'LIVRAISON_EXTERNE' | null
  /** Modes fulfillment figés à la création (évite conflit si la config boutique change). */
  fulfillmentActiveModesSnapshot?: string[] | null
  /** Modes actifs live sur la config liée (repli si snapshot absent). */
  fulfillmentActiveModes?: string[]
  /** Doublon téléphone détecté (autre commande récente même phone1 normalisé). */
  is_doublon?: boolean
  /** Commande saisie hors Shopify (réseaux sociaux, etc.) : identifiant négatif. */
  manual_source_label?: string | null
  /** Client présent sur liste noire CRM / commande. */
  blacklisted_customer?: boolean
  /** Client à risque (≥2 retours ou ≥3 annulations CRM). */
  risky_customer?: boolean
  /** Entrepôt unique ERP (`UniversalOrder`) si défini avant/après confirmation. */
  warehouseId?: string | null
  warehouseName?: string | null
  /** Confirmée en interne sans entrepôt unique (stock réparti). */
  warehouseUnresolvedSplit?: boolean
  /** Statut ERP (`UniversalOrder.status`). */
  erp_order_status?: string | null
  erp_universal_order_id?: string | null
  /** Livraison résolue côté ERP (source de vérité pipeline interne). */
  delivery?: {
    code: string
    label: string
    source: 'pack_pick' | 'cod' | 'erp' | 'channel' | 'fc'
    channelFulfillmentStatus: string | null
  }
}

export interface ShopifyOrdersResponse {
  orders: ShopifyOrder[]
  nextPageInfo: string | null
  nextCursor?: string | null
  hasMore?: boolean
  /** Vrai si le tenant a plusieurs lignes `FulfillmentConfig` (badges utiles). */
  showFulfillmentConfigBadges?: boolean
}

export type CodDeliveryType = 'internal' | 'shipper'

export type CodInternalDeliveryStatus =
  | 'pending'
  | 'scheduled'
  | 'out_for_delivery'
  | 'delivered'
  | 'returned'
  | 'cancelled'
  | 'failed'

export interface CodOrderConfirmation {
  id: string
  shopDomain: string
  orderId: string
  status:
    | 'pending'
    | 'called'
    | 'unreachable'
    | 'busy'
    | 'wrong_number'
    | 'other'
    | 'disqualified'
    | 'duplicate'
    | 'confirmed'
    | 'cancelled'
    | 'no_answer'
    | 'callback_scheduled'
    | 'returned'
    | 'shipped'
  deliveryType: CodDeliveryType | null
  internalDeliveryStatus: CodInternalDeliveryStatus | null
  customerName: string | null
  customerPhone: string | null
  secondaryPhone: string | null
  addressLine2: string | null
  notes: string | null
  /** Motif d’achat (libellé) si paramétré à la confirmation. */
  purchaseReason: string | null
  /** HH:MM — livraison interne uniquement. */
  deliveryAvailableFrom: string | null
  deliveryAvailableTo: string | null
  deliveryAvailableNote: string | null
  scheduledDeliveryAt: string | null
  calledAt: string | null
  scheduledCallAt: string | null
  confirmedAt: string | null
  updatedById: string | null
  updatedByName: string | null
  /** Passages enregistrés vers le statut « appelé ». */
  callAttempts: number
  /** Détail horodaté de chaque enregistrement « appelé » (le plus ancien en premier). */
  callHistory: { at: string; byName: string }[]
  /** Changements de statut COD (ancien → récent). */
  statusHistory: { at: string; byName: string; status: string }[]
  /** Motif si statut « annulée » (automatique ou choisi). */
  disqualifiedReasonSlug: string | null
  /** Commande manuelle saisie déjà « confirmée » : masquée de la table Confirmation COD. */
  excludeFromCodConfirmationList: boolean
  /** SKUs / variantes sans mapping inventaire actif après confirmation. */
  unmappedSkus?: string[]
  createdAt: string
  updatedAt: string
}

/** Contexte JWT pour vérifier l’accès boutique (hors super admin). */
export type ShopAccessContext = {
  userId: string
  isSuperAdmin: boolean
  /** Obligatoire pour COD / motifs paramétrés ; facultatif pour accès Boutique seul (webhooks). */
  tenantId?: string | null
}


@Injectable()
export class ShopifyService {
  private readonly logger = new Logger(ShopifyService.name)
  private readonly codTableCandidatesCache = new Map<
    string,
    { expiresAt: number; candidates: ShopifyOrder[] }
  >()

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly appSettings: AppSettingsService,
    private readonly orderLifecycle: OrderLifecycleService,
    private readonly channelService: ChannelService,
    private readonly inventoryService: InventoryService,
    private readonly crm: CrmService,
    private readonly hrEarnings: HrEarningsService,
    @Inject(forwardRef(() => PackPickService))
    private readonly packPick: PackPickService,
    private readonly fulfillmentCenterDispatch: FulfillmentCenterDispatchService,
  ) {}

  /** Modes logistiques effectifs pour une commande (snapshot figé à la création). */
  private requireTenant(access: ShopAccessContext | undefined): string {
    const t = access?.tenantId?.trim()
    if (!t) {
      throw new ForbiddenException('Contexte tenant requis.')
    }
    return t
  }

  /** Complète tenantId après callback OAuth (state ou boutique déjà reliée ou tenant unique legacy). */
  async resolveOAuthCompletionTenant(
    canonicalShopDomain: string,
    statePayload: { shop: string; tenantId?: string },
  ): Promise<string> {
    const fromState = statePayload.tenantId?.trim()
    if (fromState) return fromState
    const store = await this.prisma.shopifyStore.findUnique({
      where: { shopDomain: canonicalShopDomain },
      select: { tenantId: true },
    })
    if (store?.tenantId) return store.tenantId
    const only = await this.prisma.tenant.findFirst({
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    })
    if (only?.id) return only.id
    throw new BadRequestException(
      'Tenant ERP introuvable pour finaliser Shopify OAuth — associez d’abord un tenant au compte ou repassez par « Démarrer OAuth » depuis l’ERP.',
    )
  }

  private get apiVersion(): string {
    /** Stable récente (voir https://shopify.dev/docs/api/usage/versioning ) */
    return (
      this.config.get<string>('SHOPIFY_API_VERSION')?.trim() || '2026-04'
    ).replace(/^['"]|['"]$/g, '')
  }

  /** DB AppSettings en priorité, sinon variables d’environnement. */
  private async getResolvedOAuthClientId(
    tenantId: string,
  ): Promise<string | undefined> {
    const stored = await this.appSettings.getShopifyOAuthStored(tenantId)
    if (stored.clientId) return stored.clientId
    return this.config.get<string>('SHOPIFY_CLIENT_ID')?.trim()
  }

  private async getResolvedOAuthClientSecret(
    tenantId: string,
  ): Promise<string | undefined> {
    const stored = await this.appSettings.getShopifyOAuthStored(tenantId)
    if (stored.clientSecret) return stored.clientSecret
    return this.config.get<string>('SHOPIFY_CLIENT_SECRET')?.trim()
  }

  private get oauthScopes(): string {
    return (
      this.config.get<string>('SHOPIFY_SCOPES')?.trim() ||
      'read_orders,write_orders,read_products,read_inventory,read_all_orders,write_webhooks'
    )
  }

  private get backendPublicUrl(): string {
    return resolveBackendPublicUrl(this.config)
  }

  private get frontendPublicUrl(): string {
    return (
      this.config.get<string>('FRONTEND_PUBLIC_URL')?.trim() ||
      'http://localhost:3003'
    ).replace(/\/$/, '')
  }

  private get stateSecret(): string {
    return (
      this.config.get<string>('SHOPIFY_OAUTH_STATE_SECRET')?.trim() ||
      this.config.getOrThrow<string>('JWT_SECRET')
    )
  }

  normalizeShopDomain(input: string): string {
    let s = input.trim().toLowerCase().replace(/^https?:\/\//, '')
    s = s.split('/')[0] ?? s
    if (!s.endsWith('.myshopify.com')) {
      if (!s.includes('.')) s = `${s}.myshopify.com`
    }
    if (!s.endsWith('.myshopify.com')) {
      throw new BadRequestException(
        'Le domaine boutique doit être au format *.myshopify.com (Paramètres Shopify → Domaines). Les domaines personnalisés (ex. boutique.com) ne fonctionnent pas pour l’Admin API.',
      )
    }
    return s
  }

  /** Clé pour retrouver `ChannelIntegration` (tous canaux ; sans contrainte *.myshopify.com). */
  private normalizeCodIntegrationShopDomain(input: string): string {
    let s = input.trim().toLowerCase().replace(/^https?:\/\//, '')
    s = s.split('/')[0] ?? s
    return s
  }

  private normalizeCodDeliveryType(raw: string | null): CodDeliveryType | null {
    if (raw === 'internal' || raw === 'shipper') return raw
    return null
  }

  private safeDateToIso(d: unknown): string | null {
    if (d == null) return null
    if (d instanceof Date) {
      const t = d.getTime()
      return Number.isNaN(t) ? null : d.toISOString()
    }
    if (typeof d === 'string' || typeof d === 'number') {
      const x = new Date(d)
      return Number.isNaN(x.getTime()) ? null : x.toISOString()
    }
    return null
  }

  private safeDateToIsoRequired(d: unknown): string {
    return this.safeDateToIso(d) ?? new Date(0).toISOString()
  }

  /** Prisma peut parfois exposer un `DateTime` comme chaîne : normaliser pour `.getTime()` côté tri. */
  private async oauthConfigured(tenantId: string): Promise<boolean> {
    const id = await this.getResolvedOAuthClientId(tenantId)
    const secret = await this.getResolvedOAuthClientSecret(tenantId)
    return !!(id && secret)
  }

  private oauthNotConfiguredMessage(): string {
    return (
      'La connexion Shopify n’est pas disponible pour le moment. Contactez l’administrateur de votre ERP.'
    )
  }

  private async getClientConfiguredOrThrow(tenantId: string): Promise<{
    clientId: string
    clientSecret: string
  }> {
    const clientId = await this.getResolvedOAuthClientId(tenantId)
    const clientSecret = await this.getResolvedOAuthClientSecret(tenantId)
    if (!clientId || !clientSecret) {
      throw new ServiceUnavailableException(this.oauthNotConfiguredMessage())
    }
    return { clientId, clientSecret }
  }

  /**
   * Vérifie l’accès boutique puis retourne le contexte d’intégration pour `ShopifyAdapter.getApiClient()`.
   */
  private async getShopifyChannelIntegrationForApi(
    shopDomain: string,
    access?: ShopAccessContext,
  ): Promise<ChannelIntegrationForAdapter> {
    const normalized = this.normalizeShopDomain(shopDomain)
    const row = await this.prisma.shopifyStore.findFirst({
      where: { shopDomain: normalized, isActive: true },
      select: {
        id: true,
        shopDomain: true,
        accessToken: true,
        storeName: true,
        tenantId: true,
      },
    })
    if (!row) {
      throw new NotFoundException(
        'La boutique sélectionnée n’est pas disponible pour cet espace. Ouvrez Settings → Boutique pour la connecter ou la sélectionner.',
      )
    }
    const requestTenantId = access?.tenantId?.trim()
    if (requestTenantId && row.tenantId && row.tenantId !== requestTenantId) {
      throw new ForbiddenException('Accès à cette boutique non autorisé.')
    }
    if (access && !access.isSuperAdmin) {
      const ok = await this.prisma.userShopifyStore.findUnique({
        where: {
          userId_shopifyStoreId: {
            userId: access.userId,
            shopifyStoreId: row.id,
          },
        },
        select: { userId: true },
      })
      if (!ok) {
        throw new ForbiddenException('Accès à cette boutique non autorisé.')
      }
    }
    const integrationTenantId = row.tenantId?.trim() ?? requestTenantId
    if (!integrationTenantId) {
      throw new ForbiddenException('Contexte tenant requis pour cette boutique.')
    }
    const ci = await this.prisma.channelIntegration.findFirst({
      where: {
        type: 'SHOPIFY',
        shopDomain: normalized,
        tenantId: integrationTenantId,
      },
      select: {
        id: true,
        tenantId: true,
        shopDomain: true,
        accessToken: true,
        webhookSecret: true,
      },
    })
    if (ci) {
      return {
        id: ci.id,
        tenantId: ci.tenantId,
        type: 'SHOPIFY',
        shopDomain: ci.shopDomain,
        accessToken: row.accessToken,
        webhookSecret: ci.webhookSecret,
      }
    }
    const tenantId = row.tenantId ?? access?.tenantId?.trim()
    if (!tenantId) {
      throw new ForbiddenException('Contexte tenant requis pour cette boutique.')
    }
    return {
      id: `shopify-store:${row.id}`,
      tenantId,
      type: 'SHOPIFY',
      shopDomain: normalized,
      accessToken: row.accessToken,
      webhookSecret: null,
    }
  }

  private async hasActiveShopifyStore(shopDomain: string): Promise<boolean> {
    const normalized = this.normalizeShopDomain(shopDomain)
    const row = await this.prisma.shopifyStore.findFirst({
      where: { shopDomain: normalized, isActive: true },
      select: { id: true },
    })
    return row != null
  }

  /**
   * Résout une intégration MANUAL / vitrine quand aucune boutique Shopify n’est connectée
   * sur ce domaine (canal vitrine native, etc.).
   */
  private async resolveNonShopifyChannelIntegrationForCod(
    shopDomain: string,
    access: ShopAccessContext,
  ): Promise<ChannelIntegrationForAdapter> {
    const normalized = this.normalizeShopDomain(shopDomain)
    const tenantId = this.requireTenant(access)

    const websiteId = extractStorefrontWebsiteIdFromShopDomain(normalized)
    if (websiteId) {
      const website = await this.prisma.website.findFirst({
        where: { id: websiteId, tenantId },
        select: {
          channelIntegration: {
            select: {
              id: true,
              tenantId: true,
              type: true,
              shopDomain: true,
              webhookSecret: true,
            },
          },
        },
      })
      const ci = website?.channelIntegration
      if (ci?.type === 'MANUAL') {
        return {
          id: ci.id,
          tenantId: ci.tenantId,
          type: 'MANUAL',
          shopDomain: ci.shopDomain ?? normalized,
          accessToken: null,
          webhookSecret: ci.webhookSecret,
        }
      }
    }

    const manual = await this.prisma.channelIntegration.findFirst({
      where: {
        tenantId,
        type: 'MANUAL',
        OR: [
          { shopDomain: normalized },
          { shopDomain: this.normalizeCodIntegrationShopDomain(normalized) },
        ],
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        tenantId: true,
        shopDomain: true,
        webhookSecret: true,
      },
    })
    if (manual) {
      return {
        id: manual.id,
        tenantId: manual.tenantId,
        type: 'MANUAL',
        shopDomain: manual.shopDomain ?? normalized,
        accessToken: null,
        webhookSecret: manual.webhookSecret,
      }
    }

    throw new NotFoundException(
      'Aucun canal COD trouvé pour cette source (boutique ou vitrine).',
    )
  }

  /**
   * Contexte canal pour les opérations COD : boutique Shopify si disponible,
   * sinon repli sur le canal MANUAL lié (vitrine native).
   */
  private async getChannelIntegrationForCodApi(
    shopDomain: string,
    access: ShopAccessContext,
  ): Promise<ChannelIntegrationForAdapter> {
    const mode = pickCodApiChannelMode(await this.hasActiveShopifyStore(shopDomain))
    if (mode === 'shopify') {
      return this.getShopifyChannelIntegrationForApi(shopDomain, access)
    }
    return this.resolveNonShopifyChannelIntegrationForCod(shopDomain, access)
  }

  /** Intégration pour la table Confirmation : Shopify ou canal MANUAL vitrine. */
  private signOAuthState(shop: string, tenantId: string): string {
    const payload = Buffer.from(
      JSON.stringify({ shop, tenantId, t: Date.now() }),
      'utf8',
    ).toString('base64url')
    const sig = crypto
      .createHmac('sha256', this.stateSecret)
      .update(payload)
      .digest('base64url')
    return `${payload}.${sig}`
  }

  verifyOAuthState(state: string): { shop: string; t: number; tenantId?: string } {
    const [payload, sig] = state.split('.')
    if (!payload || !sig) throw new BadRequestException('state OAuth invalide')
    const expected = crypto
      .createHmac('sha256', this.stateSecret)
      .update(payload)
      .digest('base64url')
    const a = Buffer.from(sig)
    const b = Buffer.from(expected)
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new BadRequestException('signature state OAuth invalide')
    }
    let data: { shop: string; t: number; tenantId?: string }
    try {
      data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    } catch {
      throw new BadRequestException('payload state OAuth invalide')
    }
    if (Date.now() - data.t > 15 * 60_000) {
      throw new BadRequestException('session OAuth expirée — recommencez')
    }
    return data
  }

  async buildAuthorizeUrl(shopInput: string, tenantId: string): Promise<string> {
    if (!(await this.oauthConfigured(tenantId))) {
      throw new ServiceUnavailableException(this.oauthNotConfiguredMessage())
    }
    const shop = this.normalizeShopDomain(shopInput)
    const existing = await this.prisma.shopifyStore.findUnique({
      where: { shopDomain: shop },
      select: { tenantId: true, isActive: true },
    })
    if (existing?.isActive) {
      if (existing.tenantId === tenantId) {
        throw new ConflictException('Cette boutique Shopify est déjà connectée.')
      }
      throw new ConflictException(
        'Cette boutique Shopify est déjà reliée à un autre espace ERP. Désactivez-la sur l’autre espace avant de la rattacher ici.',
      )
    }
    const redirectUri = `${this.backendPublicUrl}/shopify/oauth/callback`
    const state = this.signOAuthState(shop, tenantId)
    const { clientId } = await this.getClientConfiguredOrThrow(tenantId)
    const adapter = this.channelService.resolveAdapter('SHOPIFY')
    return adapter.getOAuthUrl({
      tenantId,
      redirectUri,
      state,
      shopDomain: shop,
      clientId,
    })
  }

  async verifyShopifyHmac(
    query: Record<string, string>,
    tenantId: string,
  ): Promise<boolean> {
    const hmac = query.hmac
    const secret = await this.getResolvedOAuthClientSecret(tenantId)
    if (!hmac || !secret) return false
    const entries = Object.entries(query).filter(
      ([k]) => k !== 'hmac' && k !== 'signature',
    )
    entries.sort(([a], [b]) => a.localeCompare(b))
    const message = entries.map(([k, v]) => `${k}=${v}`).join('&')
    const digest = crypto.createHmac('sha256', secret).update(message).digest('hex')
    try {
      const a = Buffer.from(digest, 'hex')
      const b = Buffer.from(hmac, 'hex')
      return a.length === b.length && crypto.timingSafeEqual(a, b)
    } catch {
      return false
    }
  }

  async exchangeCodeForToken(
    shopDomain: string,
    code: string,
    tenantId: string,
  ): Promise<{
    accessToken: string
    scope: string
  }> {
    const { clientId, clientSecret } = await this.getClientConfiguredOrThrow(tenantId)
    const normalized = this.normalizeShopDomain(shopDomain)
    const url = `https://${normalized}/admin/oauth/access_token`
    const body = JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
    })
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    const text = await res.text()
    if (!res.ok) {
      this.logger.warn(`Shopify token exchange ${res.status}: ${text.slice(0, 400)}`)
      throw new BadGatewayException(
        `Échange de jeton Shopify refusé (${res.status}). Vérifiez le code et les identifiants d’app.`,
      )
    }
    let parsed: { access_token?: string; scope?: string }
    try {
      parsed = JSON.parse(text) as { access_token?: string; scope?: string }
    } catch {
      throw new BadGatewayException('Réponse jeton Shopify invalide')
    }
    const access_token = parsed.access_token
    if (!access_token) {
      throw new BadGatewayException('Jeton d’accès absent dans la réponse Shopify')
    }
    return { accessToken: access_token, scope: parsed.scope ?? '' }
  }

  async validateToken(
    shopDomain: string,
    accessToken: string,
  ): Promise<{ canonicalDomain: string; storeName: string | null }> {
    const normalized = this.normalizeShopDomain(shopDomain)
    const client = this.channelService
      .resolveAdapter('SHOPIFY')
      .getApiClient({
        id: 'validate-token',
        tenantId: 'na',
        type: 'SHOPIFY',
        shopDomain: normalized,
        accessToken,
        webhookSecret: null,
      })
    const env = await client.get('/shop.json')
    if (env.status !== 200) {
      throw new BadGatewayException(
        `Validation Shopify shop.json ${env.status}: ${env.text.slice(0, 320)}`,
      )
    }
    if (!env.json || typeof env.json !== 'object') {
      throw new BadGatewayException('Réponse shop.json invalide')
    }
    const parsed = env.json as { shop?: { myshopify_domain?: string; name?: string } }
    return {
      canonicalDomain: this.normalizeShopDomain(
        parsed.shop?.myshopify_domain || normalized,
      ),
      storeName: parsed.shop?.name?.trim() || null,
    }
  }

  async upsertStore(
    shopDomain: string,
    accessToken: string,
    storeName: string | null,
    tenantId: string,
  ): Promise<void> {
    const normalized = this.normalizeShopDomain(shopDomain)
    await this.prisma.shopifyStore.upsert({
      where: { shopDomain: normalized },
      create: {
        shopDomain: normalized,
        accessToken,
        storeName,
        tenantId,
        isActive: true,
      },
      update: {
        accessToken,
        storeName,
        tenantId,
        isActive: true,
      },
    })
    const store = await this.prisma.shopifyStore.findUnique({
      where: { shopDomain: normalized },
      select: { tenantId: true, storeName: true },
    })
    if (store?.tenantId) {
      const integration = await this.prisma.channelIntegration.upsert({
        where: {
          tenantId_type_shopDomain: {
            tenantId: store.tenantId,
            type: 'SHOPIFY',
            shopDomain: normalized,
          },
        },
        create: {
          tenantId: store.tenantId,
          type: 'SHOPIFY',
          name: store.storeName || normalized,
          shopDomain: normalized,
          accessToken,
          status: 'CONNECTED',
        },
        update: {
          name: store.storeName || normalized,
          accessToken,
          status: 'CONNECTED',
        },
        select: { id: true, webhookSecret: true },
      })
      try {
        const mandatory = await this.channelService.registerMandatoryShopifyComplianceWebhooks(
          integration.id,
        )
        if (mandatory.failed.length > 0) {
          this.logger.error(
            `[WEBHOOK-REG] mandatory GDPR webhooks failed for ${normalized}: ${mandatory.failed.join(', ')}`,
          )
        } else {
          this.logger.log(
            `[WEBHOOK-REG] mandatory GDPR webhooks OK for ${normalized} ` +
              `(registered=${mandatory.registered.join(',') || '—'} skipped=${mandatory.skipped.join(',') || '—'})`,
          )
        }
        await this.channelService.registerWebhooksForIntegration(integration.id)
      } catch (e) {
        this.logger.warn(
          `[WEBHOOK-REG] enregistrement non-bloquant pour ${normalized}: ${
            e instanceof Error ? e.message : String(e)
          }`,
        )
      }
      try {
        // First-time onboarding: hydrate local UniversalOrder table immediately.
        await this.channelService.syncOrders(integration.id, {
          status: 'any',
          limit: 250,
        })
      } catch (e) {
        this.logger.warn(
          `Initial Shopify sync skipped for ${normalized}: ${
            e instanceof Error ? e.message : String(e)
          }`,
        )
      }
    }
  }

  private async resolveShopifyIntegration(shopDomain: string): Promise<{
    id: string
    tenantId: string
  } | null> {
    const normalized = this.normalizeShopDomain(shopDomain)
    const integration = await this.prisma.channelIntegration.findFirst({
      where: { type: 'SHOPIFY', shopDomain: normalized },
      select: { id: true, tenantId: true },
      orderBy: { createdAt: 'asc' },
    })
    if (integration) return integration

    const store = await this.prisma.shopifyStore.findUnique({
      where: { shopDomain: normalized },
      select: { tenantId: true, storeName: true, accessToken: true },
    })
    if (!store?.tenantId) return null
    const compositeWhere = {
      tenantId_type_shopDomain: {
        tenantId: store.tenantId,
        type: 'SHOPIFY' as const,
        shopDomain: normalized,
      },
    }
    const existedBefore = await this.prisma.channelIntegration.findUnique({
      where: compositeWhere,
      select: { id: true },
    })
    const created = await this.prisma.channelIntegration.upsert({
      where: compositeWhere,
      create: {
        tenantId: store.tenantId,
        type: 'SHOPIFY',
        name: store.storeName || normalized,
        shopDomain: normalized,
        accessToken: store.accessToken,
        status: 'CONNECTED',
      },
      update: {
        accessToken: store.accessToken,
      },
      select: { id: true, tenantId: true },
    })
    if (!existedBefore) {
      void this.channelService
        .syncOrders(created.id, {
          status: 'any',
          limit: 250,
        })
        .catch((e) =>
          this.logger.warn(
            `Lazy Shopify sync skipped for ${normalized}: ${
              e instanceof Error ? e.message : String(e)
            }`,
          ),
        )
    }
    return created
  }

  /** Une intégration MANUAL par tenant + boutique — réutilisée pour les commandes COD saisies. */
  private async ensureManualChannelIntegration(
    tenantId: string,
    shopDomain: string,
  ): Promise<{ id: string; tenantId: string; accessToken: string | null }> {
    const compositeWhere = {
      tenantId_type_shopDomain: {
        tenantId,
        type: 'MANUAL' as const,
        shopDomain,
      },
    }
    const row = await this.prisma.channelIntegration.upsert({
      where: compositeWhere,
      create: {
        tenantId,
        type: 'MANUAL',
        name: `Commandes manuelles (${shopDomain})`,
        shopDomain,
        status: 'CONNECTED',
      },
      update: {},
      select: { id: true, tenantId: true },
    })
    return { ...row, accessToken: null }
  }

  async deactivateStore(
    id: string,
    opts: { tenantIdHint?: string | null },
  ): Promise<{ ok: true }> {
    const row = await this.prisma.shopifyStore.findUnique({
      where: { id },
      select: { id: true, isActive: true, tenantId: true, shopDomain: true },
    })
    if (!row) {
      throw new NotFoundException('Boutique introuvable')
    }
    if (row.tenantId) {
      const hint = opts.tenantIdHint?.trim()
      if (!hint || hint !== row.tenantId) {
        throw new BadRequestException(
          'Indiquez le query param `tenantId` égal au tenant ERP propriétaire de cette boutique.',
        )
      }
    }
    if (!row.isActive) return { ok: true as const }

    await this.prisma.shopifyStore.update({
      where: { id },
      data: { isActive: false },
    })
    if (row.tenantId && row.shopDomain) {
      const normalized = this.normalizeShopDomain(row.shopDomain)
      await this.prisma.channelIntegration.updateMany({
        where: {
          tenantId: row.tenantId,
          type: 'SHOPIFY',
          shopDomain: normalized,
        },
        data: {
          status: 'DISCONNECTED',
          accessToken: null,
        },
      })
    }
    return { ok: true as const }
  }

  private parseNextPageInfo(linkHeader: string | null): string | null {
    if (!linkHeader) return null
    const parts = linkHeader.split(',')
    for (const p of parts) {
      const m = p.match(/<([^>]+)>;\s*rel="next"/)
      if (m?.[1]) {
        try {
          const u = new URL(m[1])
          const info = u.searchParams.get('page_info')
          return info
        } catch {
          return null
        }
      }
    }
    return null
  }

  private safeBigIntId(v: unknown): bigint | null {
    try {
      if (typeof v === 'bigint') return v
      if (typeof v === 'number' && Number.isFinite(v)) return BigInt(Math.trunc(v))
      if (typeof v === 'string' && v.trim() !== '') return BigInt(v.trim())
      return null
    } catch {
      return null
    }
  }

  private toDecimalOrNull(v: unknown): Prisma.Decimal | null {
    if (v == null) return null
    const s = String(v).trim().replace(',', '.')
    if (!s) return null
    try {
      return new Prisma.Decimal(s)
    } catch {
      return null
    }
  }

  private customerNameFromOrder(order: ShopifyOrder): string | null {
    const first = order.customer?.first_name?.trim() || ''
    const last = order.customer?.last_name?.trim() || ''
    const full = `${first} ${last}`.trim()
    if (full) return full
    const saFirst = order.shipping_address?.first_name?.trim() || ''
    const saLast = order.shipping_address?.last_name?.trim() || ''
    const alt = `${saFirst} ${saLast}`.trim()
    return alt || null
  }

  /** Adresse livraison stockée en JSON (`UniversalOrder.shippingAddress`) + repli téléphone / complément COD. */
  private parseStoredShopifyAddress(
    raw: unknown,
    fallbacks?: { customerPhone?: string | null; addressLine2?: string | null },
  ): ShopifyAddress | null {
    const base = this.rawAddressToShopifyAddress(raw)
    const phone =
      base?.phone?.trim() ||
      fallbacks?.customerPhone?.trim() ||
      null
    const address2 =
      base?.address2?.trim() ||
      fallbacks?.addressLine2?.trim() ||
      null

    if (!base && !phone) return null

    if (base) {
      const merged: ShopifyAddress = {
        first_name: base.first_name ?? null,
        last_name: base.last_name ?? null,
        phone: phone ?? base.phone ?? null,
        address1: base.address1 ?? null,
        address2: address2 ?? null,
        city: base.city ?? null,
        zip: base.zip ?? null,
        province: base.province ?? null,
        country: base.country ?? null,
      }
      const hasStreet =
        !!merged.address1 ||
        !!merged.city ||
        !!merged.zip ||
        !!merged.province ||
        !!merged.country ||
        !!merged.address2
      if (hasStreet) return merged
      if (phone) {
        return {
          first_name: null,
          last_name: null,
          phone,
          address1: merged.address1,
          address2: merged.address2,
          city: merged.city,
          zip: merged.zip,
          province: merged.province,
          country: merged.country,
        }
      }
      return merged
    }

    return {
      first_name: null,
      last_name: null,
      phone,
      address1: null,
      address2: address2 ?? null,
      city: null,
      zip: null,
      province: null,
      country: null,
    }
  }

  /** Parse `UniversalOrder.lineItems` (JSON column) into Shopify-shaped line items. */
  private parseStoredLineItems(json: unknown): ShopifyLineItem[] {
    let raw: unknown = json
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw) as unknown
      } catch {
        return []
      }
    }
    if (!Array.isArray(raw)) return []
    const out: ShopifyLineItem[] = []
    for (let i = 0; i < raw.length; i += 1) {
      const row = raw[i]
      if (!row || typeof row !== 'object') continue
      const o = row as Record<string, unknown>
      const titleRaw =
        typeof o.name === 'string'
          ? o.name
          : typeof o.title === 'string'
            ? o.title
            : 'Article'
      const qRaw = o.quantity
      const quantity =
        typeof qRaw === 'number' && Number.isFinite(qRaw) ? Math.max(1, Math.trunc(qRaw)) : 1
      out.push({
        id: typeof o.id === 'number' && Number.isFinite(o.id) ? Math.trunc(o.id) : i + 1,
        title: titleRaw.trim() || 'Article',
        quantity,
        sku:
          typeof o.channelSku === 'string'
            ? o.channelSku
            : typeof o.sku === 'string'
              ? o.sku
              : null,
      })
    }
    return out
  }

  private rawAddressToShopifyAddress(v: unknown): ShopifyAddress | null {
    if (!v || typeof v !== 'object') return null
    const o = v as Record<string, unknown>
    const str = (key: string): string | null => {
      const val = o[key]
      return typeof val === 'string' && val.trim() ? val.trim() : null
    }
    return {
      first_name: str('first_name'),
      last_name: str('last_name'),
      phone: str('phone'),
      address1: str('address1'),
      address2: str('address2'),
      city: str('city'),
      zip: str('zip'),
      province: str('province'),
      country: str('country'),
    }
  }

  private async persistShopifyOrdersArchive(
    shopDomain: string,
    orders: ShopifyOrder[],
  ): Promise<void> {
    const normalized = this.normalizeShopDomain(shopDomain)
    const integration = await this.resolveShopifyIntegration(normalized)
    if (!integration) return
    const remoteOrders = orders.filter((o) => o.id > 0)
    if (remoteOrders.length === 0) return
    // Evite l'épuisement du pool Prisma sur gros lots Shopify.
    const UPSERT_BATCH_SIZE = 8
    for (let i = 0; i < remoteOrders.length; i += UPSERT_BATCH_SIZE) {
      const batch = remoteOrders.slice(i, i + UPSERT_BATCH_SIZE)
      await Promise.all(
        batch.map(async (o) => {
        await this.channelService.ingestOrder(
          integration.id,
          o as unknown as Record<string, unknown>,
          'SHOPIFY',
          integration.tenantId,
        )
        }),
      )
    }
  }

  private async syncRecentAnyStatusOrdersToArchive(
    shopDomain: string,
    access: ShopAccessContext,
  ): Promise<void> {
    const normalized = this.normalizeShopDomain(shopDomain)
    const integration = await this.resolveShopifyIntegration(normalized)
    const max = integration
      ? await this.prisma.universalOrder.aggregate({
          where: { channelIntegrationId: integration.id },
          _max: { lastSeenAt: true },
        })
      : { _max: { lastSeenAt: null as Date | null } }
    const paramsBase = new URLSearchParams()
    paramsBase.set('status', 'any')
    paramsBase.set('limit', '250')
    if (max._max.lastSeenAt) {
      const from = new Date(max._max.lastSeenAt.getTime() - 5 * 60_000)
      paramsBase.set('updated_at_min', from.toISOString())
    }
    let pageInfo: string | null = null
    const MAX_PAGES = 8
    for (let i = 0; i < MAX_PAGES; i++) {
      const params = new URLSearchParams(paramsBase)
      if (pageInfo) params.set('page_info', pageInfo)
      const { data, linkHeader } = await this.shopifyFetchJson<{ orders: ShopifyOrder[] }>(
        normalized,
        '/orders.json',
        params,
        { access },
      )
      const rows = Array.isArray(data.orders) ? data.orders : []
      await this.persistShopifyOrdersArchive(normalized, rows)
      pageInfo = this.parseNextPageInfo(linkHeader)
      if (!pageInfo) break
    }
  }

  oauthSuccessRedirect(shopDomain: string): string {
    const q = new URLSearchParams({ connected: 'true', shopDomain })
    return `${this.frontendPublicUrl}/integrations/shopify?${q.toString()}`
  }

  oauthErrorRedirect(message: string): string {
    return `${this.frontendPublicUrl}/integrations/shopify?oauth_error=${encodeURIComponent(message.slice(0, 240))}`
  }

  private async shopifyFetchJson<T>(
    shopDomain: string,
    pathInput: string,
    searchParams?: URLSearchParams,
    opts?: { notFoundWhen404?: boolean; access?: ShopAccessContext },
  ): Promise<{
    data: T
    linkHeader: string | null
    shopApiCallLimit: string | null
  }> {
    const integration = await this.getShopifyChannelIntegrationForApi(
      shopDomain,
      opts?.access,
    )
    const api = this.channelService.resolveAdapter('SHOPIFY').getApiClient(integration)
    const path = pathInput.startsWith('/') ? pathInput : `/${pathInput}`
    const params: Record<string, unknown> = {}
    searchParams?.forEach((v, k) => {
      params[k] = v
    })

    let attempt = 0
    let lastNetwork: Error | null = null

    while (attempt < MAX_RETRIES) {
      attempt++
      try {
        const env = await api.get(path, params)

        if (env.status === 429 && attempt < MAX_RETRIES) {
          this.logger.warn(`Shopify 429 — nouvel essai après courte attente`)
          await new Promise((r) => setTimeout(r, 2000))
          continue
        }

        if (env.status !== 200) {
          if (env.status === 404 && opts?.notFoundWhen404) {
            throw new NotFoundException('Ressource Shopify introuvable')
          }
          const hint404 =
            env.status === 404
              ? ' — Vérifiez shopDomain, accès de l’app, et version API.'
              : ''
          throw new BadGatewayException(
            `Shopify API ${env.status} : ${env.text.slice(0, 320)}${hint404}`,
          )
        }

        let data: T
        try {
          data = (env.json ?? (env.text ? JSON.parse(env.text) : {})) as T
        } catch {
          throw new BadGatewayException('Réponse JSON Shopify invalide')
        }
        return {
          data,
          linkHeader: env.headerLink,
          shopApiCallLimit: env.headerShopApiCallLimit,
        }
      } catch (e) {
        if (
          e instanceof BadGatewayException ||
          e instanceof NotFoundException ||
          e instanceof ServiceUnavailableException
        ) {
          throw e
        }
        lastNetwork = e as Error
        if (attempt < MAX_RETRIES) {
          await new Promise((r) => setTimeout(r, 400 * attempt))
          continue
        }
      }
    }

    throw new BadGatewayException(
      lastNetwork?.message || 'Impossible de joindre l’API Shopify',
    )
  }

  async listOrders(
    query: ShopifyOrdersQuery,
    shopDomain: string,
    access: ShopAccessContext,
  ): Promise<ShopifyOrdersResponse> {
    const totalT0 = Date.now()
    const normalized = this.normalizeShopDomain(shopDomain)
    await this.getShopifyChannelIntegrationForApi(normalized, access)
    const integration = await this.resolveShopifyIntegration(normalized)
    if (!integration) {
      return { orders: [], nextPageInfo: null }
    }

    const limit = Math.min(200, Math.max(1, query.limit ?? 50))

    const decodeDbCursor = (
      raw: string | undefined,
    ): { createdAt: Date; id: string } | null => {
      if (!raw?.trim()) return null
      try {
        const parsed = JSON.parse(
          Buffer.from(raw.trim(), 'base64url').toString('utf8'),
        ) as { createdAt?: string; id?: string }
        if (!parsed?.createdAt || !parsed?.id) return null
        const d = new Date(parsed.createdAt)
        if (Number.isNaN(d.getTime())) return null
        return { createdAt: d, id: parsed.id }
      } catch {
        return null
      }
    }
    const encodeDbCursor = (row: { firstSeenAt: Date; id: string }): string =>
      Buffer.from(
        JSON.stringify({
          createdAt: row.firstSeenAt.toISOString(),
          id: row.id,
        }),
        'utf8',
      ).toString('base64url')

    const cursor = decodeDbCursor(query.cursor ?? query.page_info)

    const allowedFulfillmentTypes = new Set<FulfillmentType>([
      'FULFILLMENT_CENTER',
      'LIVRAISON_INTERNE',
      'LIVRAISON_EXTERNE',
    ])
    const fulfillmentTypeRaw = query.fulfillment_type?.trim() as FulfillmentType | undefined
    const fulfillmentTypeFilter =
      fulfillmentTypeRaw && allowedFulfillmentTypes.has(fulfillmentTypeRaw)
        ? fulfillmentTypeRaw
        : undefined

    const orderStatusFilter = (() => {
      if (query.status === 'cancelled') return ['CANCELLED'] as const
      if (query.status === 'closed') return ['SHIPPED'] as const
      if (query.status === 'open') return ['OPEN', 'CONFIRMED'] as const
      if (query.status === 'any') return undefined
      // Par défaut pour la table de confirmation/commandes actives : pending + confirmed.
      return ['OPEN', 'CONFIRMED'] as const
    })()

    const createdAtWhere: Prisma.DateTimeFilter = {}
    if (query.created_at_min?.trim()) {
      const dMin = new Date(query.created_at_min.trim())
      if (!Number.isNaN(dMin.getTime())) createdAtWhere.gte = dMin
    }
    if (query.created_at_max?.trim()) {
      const dMax = new Date(query.created_at_max.trim())
      if (!Number.isNaN(dMax.getTime())) createdAtWhere.lte = dMax
    }

    const where: Prisma.UniversalOrderWhereInput = {
      tenantId: integration.tenantId,
      channelIntegrationId: integration.id,
      ...(orderStatusFilter ? { status: { in: [...orderStatusFilter] } } : {}),
      ...(fulfillmentTypeFilter
        ? { fulfillmentConfig: { is: { type: fulfillmentTypeFilter } } }
        : {}),
      ...(query.financial_status?.trim()
        ? { financialStatus: query.financial_status.trim() }
        : {}),
      ...(query.fulfillment_status?.trim()
        ? { fulfillmentStatus: query.fulfillment_status.trim() }
        : {}),
      ...(Object.keys(createdAtWhere).length > 0
        ? { firstSeenAt: createdAtWhere }
        : {}),
      ...(cursor
        ? {
            OR: [
              { firstSeenAt: { lt: cursor.createdAt } },
              { firstSeenAt: cursor.createdAt, id: { lt: cursor.id } },
            ],
          }
        : {}),
    }

    const dbT0 = Date.now()
    const dbRows = await this.prisma.universalOrder.findMany({
      where,
      orderBy: [{ firstSeenAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: {
        id: true,
        sourceOrderId: true,
        sourceOrderNumber: true,
        customerEmail: true,
        customerName: true,
        customerPhone: true,
        shippingAddress: true,
        financialStatus: true,
        fulfillmentStatus: true,
        currency: true,
        totalPrice: true,
        utmSource: true,
        utmMedium: true,
        utmCampaign: true,
        paymentMethod: true,
        isCod: true,
        status: true,
        firstSeenAt: true,
        lastSeenAt: true,
        lineItems: true,
        executionFulfillmentType: true,
        fulfillmentActiveModesSnapshot: true,
        fulfillmentCenterDispatchedAt: true,
        fulfillmentCenterDispatchError: true,
        fulfillmentConfig: { select: { type: true } },
        packPickOrder: {
          select: {
            status: true,
            scheduledDeliveryAt: true,
            deliveredAt: true,
            handedToCarrierAt: true,
            carrierName: true,
            trackingNumber: true,
          },
        },
      },
    })
    const dbMs = Date.now() - dbT0

    const fulfillmentConfigTypes = await this.prisma.fulfillmentConfig.findMany({
      where: { tenantId: integration.tenantId },
      select: { type: true },
    })
    const showFulfillmentConfigBadges = shouldShowFulfillmentConfigBadges(
      fulfillmentConfigTypes.map((c) => c.type),
    )

    const hasNext = dbRows.length > limit
    const pageRows = hasNext ? dbRows.slice(0, limit) : dbRows

    const orderIdsForDelivery = pageRows.map((r) => r.sourceOrderId)
    const codDeliveryRows =
      orderIdsForDelivery.length === 0
        ? []
        : await this.prisma.codOrderConfirmation.findMany({
            where: codConfirmationScopedWhere(integration.tenantId, normalized, integration.id, {
              orderId: { in: orderIdsForDelivery },
            }),
            select: {
              orderId: true,
              status: true,
              deliveryType: true,
              internalDeliveryStatus: true,
              scheduledDeliveryAt: true,
              customerName: true,
              customerPhone: true,
              updatedAt: true,
            },
          })
    const codByOrderId = new Map(codDeliveryRows.map((r) => [r.orderId, r]))

    const orders: ShopifyOrder[] = pageRows.map((r) => {
      const sourceOrderIdNum = Number.parseInt(r.sourceOrderId, 10)
      const cod = codByOrderId.get(r.sourceOrderId)
      const pack = r.packPickOrder
      const delivery = resolveOrderDeliveryStatus({
        fulfillmentConfigType: fulfillmentConfigTypeForApi(r),
        executionFulfillmentType: r.executionFulfillmentType ?? null,
        erpOrderStatus: r.status,
        channelFulfillmentStatus: r.fulfillmentStatus ?? null,
        codStatus: cod?.status ?? null,
        deliveryType: this.normalizeCodDeliveryType(cod?.deliveryType ?? null),
        internalDeliveryStatus: cod?.internalDeliveryStatus ?? null,
        codScheduledDeliveryAt: cod?.scheduledDeliveryAt ?? null,
        packStatus: pack?.status ?? null,
        packScheduledDeliveryAt: pack?.scheduledDeliveryAt ?? null,
        handedToCarrierAt: pack?.handedToCarrierAt ?? null,
        fulfillmentCenterDispatchedAt: r.fulfillmentCenterDispatchedAt ?? null,
        fulfillmentCenterDispatchError: r.fulfillmentCenterDispatchError ?? null,
      })
      return {
        id: Number.isFinite(sourceOrderIdNum) ? sourceOrderIdNum : 0,
        name: r.sourceOrderNumber || `#${r.sourceOrderId}`,
        email: r.customerEmail,
        created_at: r.firstSeenAt.toISOString(),
        updated_at: r.lastSeenAt.toISOString(),
        cancelled_at: r.status === 'CANCELLED' ? r.lastSeenAt.toISOString() : null,
        closed_at: r.status === 'SHIPPED' ? r.lastSeenAt.toISOString() : null,
        financial_status: r.financialStatus ?? cod?.status ?? null,
        fulfillment_status: r.fulfillmentStatus ?? null,
        currency: r.currency || 'TND',
        total_price: String(r.totalPrice ?? 0),
        customer: r.customerName
          ? {
              first_name: r.customerName,
              email: r.customerEmail ?? null,
            }
          : r.customerEmail
            ? { email: r.customerEmail }
            : null,
        shipping_address: this.parseStoredShopifyAddress(r.shippingAddress, {
          customerPhone: r.customerPhone,
        }),
        billing_address: null,
        line_items: this.parseStoredLineItems(r.lineItems),
        utmSource: r.utmSource,
        utmMedium: r.utmMedium,
        utmCampaign: r.utmCampaign,
        paymentMethod: r.paymentMethod,
        isCod: r.isCod,
        fulfillmentConfigType: fulfillmentConfigTypeForApi(r),
        executionFulfillmentType: r.executionFulfillmentType ?? null,
        fulfillmentActiveModesSnapshot: r.fulfillmentActiveModesSnapshot ?? [],
        erp_universal_order_id: r.id,
        erp_order_status: r.status,
        delivery,
      }
    })

    const nextPageInfo = hasNext ? encodeDbCursor(pageRows[pageRows.length - 1]) : null
    this.logger.log(
      `[listOrders][DB] tenant=${integration.tenantId} shop=${normalized} rows=${orders.length} dbMs=${dbMs} totalMs=${Date.now() - totalT0}`,
    )
    return {
      orders,
      nextPageInfo,
      nextCursor: nextPageInfo,
      hasMore: hasNext,
      showFulfillmentConfigBadges,
    }
  }

  async changeOrderStatus(orderArchiveId: string, newStatus: string, tenantId: string) {
    const row = await this.prisma.universalOrder.findFirst({
      where: { id: orderArchiveId, tenantId },
      select: { id: true },
    })
    if (!row) {
      throw new NotFoundException('Commande introuvable ou hors de votre organisation.')
    }
    await this.orderLifecycle.safeOnOrderStatusChange(row.id, newStatus, tenantId)
    return { ok: true as const }
  }

  /** Marquage manuel expédition FC (sans intégration API partenaire). */
  async changeOrderStatusByExternalId(
    shopDomain: string,
    orderId: number,
    newStatus: string,
    access: ShopAccessContext,
  ) {
    const normalized = this.normalizeShopDomain(shopDomain)
    await this.getShopifyChannelIntegrationForApi(normalized, access)
    if (!Number.isFinite(orderId)) {
      return { ok: true as const, skipped: 'invalid_order_id' as const }
    }

    if (orderId < 0) {
      const tenantId = this.requireTenant(access)
      const integrationRow = await this.ensureManualChannelIntegration(tenantId, normalized)
      const order = await this.prisma.universalOrder.findUnique({
        where: {
          channelIntegrationId_sourceOrderId: {
            channelIntegrationId: integrationRow.id,
            sourceOrderId: String(Math.abs(orderId)),
          },
        },
        select: { id: true, tenantId: true },
      })
      if (!order) return { ok: true as const, skipped: 'archive_not_found' as const }
      await this.orderLifecycle.safeOnOrderStatusChange(order.id, newStatus, order.tenantId ?? null)
      return { ok: true as const }
    }

    const integration = await this.resolveShopifyIntegration(normalized)
    if (!integration) return { ok: true as const, skipped: 'integration_not_found' as const }
    const order = await this.prisma.universalOrder.findUnique({
      where: {
        channelIntegrationId_sourceOrderId: {
          channelIntegrationId: integration.id,
          sourceOrderId: String(orderId),
        },
      },
      select: { id: true, tenantId: true },
    })
    if (!order) return { ok: true as const, skipped: 'archive_not_found' as const }
    await this.orderLifecycle.safeOnOrderStatusChange(order.id, newStatus, order.tenantId ?? null)
    return { ok: true as const }
  }

  /** Prix unitaire boutique : premier variant (comportement Shopify par défaut). */
  private unitPriceFromShopifyProduct(pr: {
    variants?: { price?: string | null }[]
  }): number {
    const v = pr.variants?.[0]
    if (!v?.price) return 0
    const n = Number.parseFloat(String(v.price).replace(',', '.'))
    return Number.isFinite(n) && n >= 0 ? n : 0
  }

  /** Produits actifs Shopify pour listes déroulantes (ex. commande manuelle). Plusieurs pages jusqu’à ~3000 articles. */
  async listProductsCatalog(
    shopDomain: string,
    access: ShopAccessContext,
  ): Promise<
    Array<{
      id: number
      title: string
      unitPrice: number
      source: 'shopify'
      status: string | null
      handle: string | null
      vendor: string | null
      productType: string | null
      tags: string[]
      variantCount: number
      variantSkus: string[]
      inventoryTotal: number | null
      imageUrl: string | null
      publishedAt: string | null
      createdAt: string | null
      updatedAt: string | null
    }>
  > {
    const normalized = this.normalizeShopDomain(shopDomain)
    await this.getShopifyChannelIntegrationForApi(normalized, access)

    const out: Array<{
      id: number
      title: string
      unitPrice: number
      source: 'shopify'
      status: string | null
      handle: string | null
      vendor: string | null
      productType: string | null
      tags: string[]
      variantCount: number
      variantSkus: string[]
      inventoryTotal: number | null
      imageUrl: string | null
      publishedAt: string | null
      createdAt: string | null
      updatedAt: string | null
    }> = []
    const seenIds = new Set<number>()
    let pageInfo: string | null = null
    const MAX_PAGES = 12

    for (let page = 0; page < MAX_PAGES; page++) {
      const params = new URLSearchParams()
      params.set('limit', '250')
      params.set('status', 'active')
      if (pageInfo) params.set('page_info', pageInfo)

      const { data, linkHeader } = await this.shopifyFetchJson<{
        products: Array<{
          id: number
          title: string
          status?: string | null
          handle?: string | null
          vendor?: string | null
          product_type?: string | null
          tags?: string | null
          variants?: Array<{ price?: string | null; sku?: string | null; inventory_quantity?: number | null }>
          image?: { src?: string | null } | null
          published_at?: string | null
          created_at?: string | null
          updated_at?: string | null
        }>
      }>(normalized, '/products.json', params, { access })

      const products = Array.isArray(data.products) ? data.products : []
      for (const pr of products) {
        const id = Number(pr.id)
        if (!Number.isFinite(id) || seenIds.has(id)) continue
        const title = typeof pr.title === 'string' ? pr.title.trim() : ''
        if (!title) continue
        const variants = Array.isArray(pr.variants) ? pr.variants : []
        const variantSkus = variants
          .map((v) => (typeof v?.sku === 'string' ? v.sku.trim() : ''))
          .filter((s) => s.length > 0)
        const inventoryQuantities = variants
          .map((v) =>
            typeof v?.inventory_quantity === 'number' && Number.isFinite(v.inventory_quantity)
              ? Math.trunc(v.inventory_quantity)
              : null,
          )
          .filter((n): n is number => n !== null)
        const tags = (pr.tags ?? '')
          .split(',')
          .map((t) => t.trim())
          .filter((t) => t.length > 0)
        seenIds.add(id)
        out.push({
          id,
          title,
          unitPrice: this.unitPriceFromShopifyProduct(pr),
          source: 'shopify',
          status: typeof pr.status === 'string' ? pr.status : null,
          handle: typeof pr.handle === 'string' ? pr.handle : null,
          vendor: typeof pr.vendor === 'string' ? pr.vendor : null,
          productType: typeof pr.product_type === 'string' ? pr.product_type : null,
          tags,
          variantCount: variants.length,
          variantSkus,
          inventoryTotal: inventoryQuantities.length > 0 ? inventoryQuantities.reduce((sum, n) => sum + n, 0) : null,
          imageUrl: typeof pr.image?.src === 'string' ? pr.image.src : null,
          publishedAt: this.safeDateToIso(pr.published_at),
          createdAt: this.safeDateToIso(pr.created_at),
          updatedAt: this.safeDateToIso(pr.updated_at),
        })
      }

      pageInfo = this.parseNextPageInfo(linkHeader)
      if (!pageInfo) break
    }

    out.sort((a, b) =>
      a.title.localeCompare(b.title, 'fr', { sensitivity: 'base' }),
    )
    return out
  }

  async getOrder(
    id: number,
    shopDomain: string,
    access: ShopAccessContext,
  ): Promise<ShopifyOrder> {
    if (id < 0) {
      const normalized = this.normalizeShopDomain(shopDomain)
      await this.getChannelIntegrationForCodApi(normalized, access)
      const row = await this.prisma.manualCodOrder.findUnique({
        where: {
          shopDomain_syntheticOrderId: {
            shopDomain: normalized,
            syntheticOrderId: id,
          },
        },
      })
      if (!row) {
        throw new NotFoundException(`Commande ${id} introuvable`)
      }
      return this.manualCodOrderToShopifyOrder(row)
    }
    const { data } = await this.shopifyFetchJson<{ order: ShopifyOrder }>(
      shopDomain,
      `/orders/${id}.json`,
      undefined,
      { notFoundWhen404: true, access },
    )
    if (!data.order) {
      throw new NotFoundException(`Commande ${id} introuvable`)
    }
    await this.persistShopifyOrdersArchive(shopDomain, [data.order])
    return data.order
  }

  private manualCodOrderToShopifyOrder(row: ManualCodOrder): ShopifyOrder {
    const absNum = Math.abs(row.syntheticOrderId)
    const rawLi = row.lineItems as unknown
    const arr = Array.isArray(rawLi) ? rawLi : []
    const line_items: ShopifyLineItem[] = arr.map((li: unknown, i: number) => {
      const o = li as { title?: unknown; quantity?: unknown }
      const title =
        typeof o?.title === 'string' && o.title.trim() !== ''
          ? o.title.trim()
          : 'Article'
      const q =
        typeof o?.quantity === 'number' &&
        Number.isFinite(o.quantity) &&
        o.quantity >= 1
          ? Math.floor(o.quantity)
          : 1
      return {
        id: -(i + 1),
        title,
        quantity: q,
      }
    })
    const first = row.customerFirstName?.trim() || null
    const last = row.customerLastName?.trim() || null
    const phone = row.phone?.trim() || null
    const email = row.email?.trim() || null
    return {
      id: row.syntheticOrderId,
      name: `#M${absNum}`,
      email,
      created_at: this.safeDateToIsoRequired(row.createdAt),
      financial_status: 'pending',
      fulfillment_status: 'unfulfilled',
      currency: row.currency?.trim() || 'TND',
      total_price: row.totalPriceTnd.toString(),
      manual_source_label: row.sourceLabel?.trim() || null,
      customer:
        first || last || email
          ? {
              first_name: first,
              last_name: last,
              email,
            }
          : null,
      shipping_address: {
        first_name: first,
        last_name: last,
        phone,
        address1: row.address1?.trim() || null,
        city: row.city?.trim() || null,
        zip: row.zip?.trim() || null,
      },
      billing_address: null,
      line_items,
    }
  }

  /**
   * @param forCodConfirmationTable - si vrai, exclut les commandes saisies « déjà confirmées »
   * (hors file COD) — réservé à la table Confirmation. La page Commandes inclut toutes les manuelles.
   */
  private async fetchManualOrdersBySyntheticIds(
    shopDomain: string,
    ids: number[],
  ): Promise<ShopifyOrder[]> {
    if (ids.length === 0) return []
    const rows = await this.prisma.manualCodOrder.findMany({
      where: {
        shopDomain,
        syntheticOrderId: { in: ids },
        insertedAsPreConfirmed: false,
      },
    })
    return rows.map((r) => this.manualCodOrderToShopifyOrder(r))
  }

  private parseShopifyShopApiCallLimit(
    header: string | null,
  ): { used: number; max: number } | null {
    if (!header) return null
    const m = header.trim().match(/^(\d+)\s*\/\s*(\d+)$/)
    if (!m) return null
    const used = Number(m[1])
    const max = Number(m[2])
    if (!Number.isFinite(used) || !Number.isFinite(max) || max <= 0) return null
    return { used, max }
  }

  /**
   * Spacing after each `/orders.json?ids=…` chunk (COD `cod_status !== 'all'`):
   * 500ms by default, or 2s when the limit header shows the bucket almost full.
   */
  private async sleepAfterCodOrdersByIdsChunk(
    shopApiCallLimit: string | null,
  ): Promise<void> {
    const parsed = this.parseShopifyShopApiCallLimit(shopApiCallLimit)
    const near =
      parsed != null &&
      parsed.used >= parsed.max - COD_ORDERS_BY_IDS_NEAR_LIMIT_HEADROOM
    const ms = near
      ? COD_ORDERS_BY_IDS_NEAR_LIMIT_GAP_MS
      : COD_ORDERS_BY_IDS_CHUNK_GAP_MS
    await new Promise((r) => setTimeout(r, ms))
  }

  private async fetchOrdersByIds(
    shopDomain: string,
    ids: number[],
    access: ShopAccessContext,
  ): Promise<ShopifyOrder[]> {
    if (ids.length === 0) return []
    const out: ShopifyOrder[] = []
    for (let i = 0; i < ids.length; i += 250) {
      const chunk = ids.slice(i, i + 250)
      const params = new URLSearchParams()
      params.set('ids', chunk.join(','))
      params.set('limit', '250')
      const { data, shopApiCallLimit } = await this.shopifyFetchJson<{
        orders: ShopifyOrder[]
      }>(shopDomain, '/orders.json', params, { access })
      const batch = Array.isArray(data.orders) ? data.orders : []
      out.push(...batch)
      await this.persistShopifyOrdersArchive(shopDomain, batch)
      if (i + 250 < ids.length) {
        await this.sleepAfterCodOrdersByIdsChunk(shopApiCallLimit)
      }
    }
    return out
  }

  private async collectOpenCodCandidateOrders(
    shopDomain: string,
    createdAtMin: string | undefined,
    createdAtMax: string | undefined,
    financial: 'all' | 'pending' | 'authorized',
    access: ShopAccessContext,
  ): Promise<ShopifyOrder[]> {
    const out: ShopifyOrder[] = []
    const base: ShopifyOrdersQuery = {
      limit: 250,
      status: 'open',
    }
    if (createdAtMin) base.created_at_min = createdAtMin
    if (createdAtMax) base.created_at_max = createdAtMax
    if (financial !== 'all') base.financial_status = financial

    let pageInfo: string | null | undefined
    let pages = 0
    for (;;) {
      pages++
      if (pages > MAX_COD_CANDIDATE_ORDER_PAGES) {
        this.logger.warn(
          `collectOpenCodCandidateOrders: page cap (${MAX_COD_CANDIDATE_ORDER_PAGES}) pour ${shopDomain} — élargissez la plage de dates ou filtrez les statuts.`,
        )
        break
      }
      const res = pageInfo
        ? await this.listOrders(
            { limit: 250, page_info: pageInfo },
            shopDomain,
            access,
          )
        : await this.listOrders({ ...base }, shopDomain, access)
      for (const o of res.orders) {
        if (codCandidate(o)) out.push(o)
      }
      if (!res.nextPageInfo) break
      pageInfo = res.nextPageInfo
    }
    return out
  }

  /** IDs commande (sourceOrderId) marqués doublon ou détectés par téléphone (fenêtre 7 j). */
}
