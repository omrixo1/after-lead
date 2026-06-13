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
import { OrderLifecycleService } from './order-lifecycle.service'
import { pickCodApiChannelMode, resolveCodTableChannelIntegrationRef } from './cod-channel-resolution.util'
import {
  filterCodScopedOrderIds,
  isCodScopedOrderId,
} from './cod-scoped-order-id.util'
import { runWithManualSyntheticOrderIdRetry } from './manual-synthetic-order-id-retry.util'
import {
  decodeCodTableMergeCursor,
  encodeCodTableMergeCursor,
  paginateCodTableMergedOrders,
} from './cod-table-page-merge.util'
import { shouldShowFulfillmentConfigBadges } from './fulfillment-config-badges.util'
import { resolveOrderDeliveryStatus } from './order-delivery-status.util'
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
} from './resolve-execution-fulfillment-type'

import {
  type CodTableShopifyOrder,
  type ConfLite,
  codCandidate,
  computeCodOrderDoublonFlags,
  matchesFinancialFilter,
  orderInCreatedRange,
  orderMatchesCodSearch,
  sortCodOrdersLikeFrontend,
} from './cod-orders-table.util'
import type { CreateManualCodOrderDto } from './dto/create-manual-cod-order.dto'
import type { ListCodOrdersTableDto } from './dto/list-cod-orders-table.dto'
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
  private codOrderFulfillmentModes(
    order: CodUniversalOrderResolved,
    storeModes?: string[],
  ) {
    return fulfillmentModesForUniversalOrder({
      fulfillmentActiveModesSnapshot: order.fulfillmentActiveModesSnapshot,
      orderFulfillmentActiveModes: order.fulfillmentConfig?.fulfillmentActiveModes,
      orderConfigType: order.fulfillmentConfig?.type ?? null,
      storeFulfillmentActiveModes: storeModes,
    })
  }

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

  private parseCodCallHistory(raw: unknown): { at: string; byName: string }[] {
    if (!Array.isArray(raw)) return []
    const out: { at: string; byName: string }[] = []
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue
      const o = item as Record<string, unknown>
      if (typeof o.at !== 'string') continue
      out.push({
        at: o.at,
        byName: typeof o.byName === 'string' ? o.byName : '—',
      })
    }
    return out
  }

  private parseCodStatusHistory(raw: unknown): {
    at: string
    byName: string
    status: string
  }[] {
    if (!Array.isArray(raw)) return []
    const out: { at: string; byName: string; status: string }[] = []
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue
      const o = item as Record<string, unknown>
      if (typeof o.at !== 'string' || typeof o.status !== 'string') continue
      out.push({
        at: o.at,
        byName: typeof o.byName === 'string' ? o.byName : '—',
        status: o.status,
      })
    }
    return out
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

  private normalizeInternalDeliveryStatus(
    raw: string | null,
  ): CodInternalDeliveryStatus {
    if (
      raw === 'out_for_delivery' ||
      raw === 'scheduled' ||
      raw === 'delivered' ||
      raw === 'returned' ||
      raw === 'cancelled' ||
      raw === 'failed'
    ) {
      return raw
    }
    return 'pending'
  }

  /**
   * `r.date?.toISOString()` lève une erreur si `date` est une chaîne (driver / edge case) :
   * `("x")?.toISOString is not a function`. On normalise en ISO ou null.
   */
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
  private parseDbDateTime(d: unknown): Date | null {
    if (d == null) return null
    if (d instanceof Date) {
      return Number.isNaN(d.getTime()) ? null : d
    }
    if (typeof d === 'string' || typeof d === 'number') {
      const x = new Date(d)
      return Number.isNaN(x.getTime()) ? null : x
    }
    return null
  }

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
  private channelIntegrationIdForCod(
    integration: ChannelIntegrationForAdapter,
  ): string | null {
    const id = integration.id?.trim()
    if (!id || id.startsWith('shopify-store:')) return null
    return id
  }

  private codKey(
    tenantId: string,
    shopDomain: string,
    orderId: string,
    channelIntegrationId?: string | null,
  ): CodConfirmationKey {
    return {
      tenantId: tenantId.trim(),
      shopDomain: this.normalizeShopDomain(shopDomain),
      orderId: String(orderId),
      channelIntegrationId,
    }
  }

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
  private async resolveCodTableChannelIntegration(
    shopDomain: string,
    access: ShopAccessContext,
  ): Promise<{ id: string; tenantId: string } | null> {
    const normalized = this.normalizeShopDomain(shopDomain)
    const shopify = await this.resolveShopifyIntegration(normalized)
    let manual: { id: string; tenantId: string } | null = null
    try {
      const ci = await this.resolveNonShopifyChannelIntegrationForCod(
        normalized,
        access,
      )
      manual = { id: ci.id, tenantId: ci.tenantId }
    } catch (e) {
      if (!(e instanceof NotFoundException)) throw e
    }
    return resolveCodTableChannelIntegrationRef(shopify, manual)
  }

  /** Canal MANUAL pour promotion UO — préfère le canal lié au Website vitrine. */
  private async resolveManualChannelIntegrationForPromotion(
    tenantId: string,
    normalizedShop: string,
  ): Promise<{ id: string; tenantId: string; accessToken: string | null }> {
    const websiteId = extractStorefrontWebsiteIdFromShopDomain(normalizedShop)
    if (websiteId) {
      const website = await this.prisma.website.findFirst({
        where: { id: websiteId, tenantId },
        select: { channelIntegrationId: true },
      })
      if (website?.channelIntegrationId?.trim()) {
        const row = await this.prisma.channelIntegration.findFirst({
          where: {
            id: website.channelIntegrationId.trim(),
            tenantId,
            type: 'MANUAL',
          },
          select: { id: true, tenantId: true },
        })
        if (row) return { ...row, accessToken: null }
      }
    }
    return this.ensureManualChannelIntegration(tenantId, normalizedShop)
  }

  /** Vérifie que l’utilisateur peut lire la boutique (ex. `GET /shopify/status`). */
  async assertShopifyStoreAccessForUser(
    shopDomain: string,
    access: Pick<ShopAccessContext, 'userId' | 'isSuperAdmin'>,
  ): Promise<void> {
    await this.getShopifyChannelIntegrationForApi(shopDomain, access as ShopAccessContext)
  }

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

  async listStoresForUser(
    userId: string,
    isSuperAdmin: boolean,
    tenantId: string,
  ): Promise<
    Array<{
      id: string
      shopDomain: string
      storeName: string | null
      isActive: boolean
      createdAt: string
      tenantId: string | null
    }>
  > {
    const tid = tenantId.trim()
    if (isSuperAdmin) {
      const rows = await this.prisma.shopifyStore.findMany({
        where: { isActive: true, tenantId: tid },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          shopDomain: true,
          storeName: true,
          isActive: true,
          createdAt: true,
          tenantId: true,
        },
      })
      return rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
      }))
    }

    const links = await this.prisma.userShopifyStore.findMany({
      where: { userId, shopifyStore: { isActive: true, tenantId: tid } },
      include: {
        shopifyStore: {
          select: {
            id: true,
            shopDomain: true,
            storeName: true,
            isActive: true,
            createdAt: true,
            tenantId: true,
          },
        },
      },
    })
    return links
      .filter((l) => l.shopifyStore.isActive && l.shopifyStore.tenantId === tid)
      .map((l) => ({
        id: l.shopifyStore.id,
        shopDomain: l.shopifyStore.shopDomain,
        storeName: l.shopifyStore.storeName,
        isActive: l.shopifyStore.isActive,
        createdAt: l.shopifyStore.createdAt.toISOString(),
        tenantId: l.shopifyStore.tenantId,
      }))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  }

  /** Boutiques Shopify + vitrines natives (canaux MANUAL) pour le sélecteur Confirmation COD. */
  async listCodSourcesForUser(
    userId: string,
    isSuperAdmin: boolean,
    tenantId: string,
  ): Promise<
    Array<{
      id: string
      shopDomain: string
      storeName: string | null
      isActive: boolean
      createdAt: string
      tenantId: string | null
      source: 'shopify' | 'storefront'
    }>
  > {
    const shopifyStores = await this.listStoresForUser(userId, isSuperAdmin, tenantId)
    const tid = tenantId.trim()
    const websites = await this.prisma.website.findMany({
      where: {
        tenantId: tid,
        channelIntegrationId: { not: null },
        channelIntegration: { type: 'MANUAL' },
      },
      select: {
        id: true,
        name: true,
        subdomain: true,
        createdAt: true,
        channelIntegration: { select: { shopDomain: true } },
      },
      orderBy: { createdAt: 'desc' },
    })
    const storefrontSources = websites.map((w) => ({
      id: `storefront:${w.id}`,
      shopDomain:
        w.channelIntegration?.shopDomain?.trim() ||
        websiteStorefrontShopDomain(w.id),
      storeName: `${w.name.trim()} (Vitrine)`,
      isActive: true,
      createdAt: w.createdAt.toISOString(),
      tenantId: tid,
      source: 'storefront' as const,
    }))
    return [
      ...shopifyStores.map((s) => ({ ...s, source: 'shopify' as const })),
      ...storefrontSources,
    ]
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
  async markFulfillmentCenterOrderShipped(
    universalOrderId: string,
    access: ShopAccessContext,
  ): Promise<{ ok: true } | { ok: true; skipped: string }> {
    const tenantId = this.requireTenant(access)
    const order = await this.prisma.universalOrder.findFirst({
      where: { id: universalOrderId.trim(), tenantId },
      select: {
        id: true,
        tenantId: true,
        status: true,
        executionFulfillmentType: true,
      },
    })
    if (!order) {
      throw new NotFoundException('Commande introuvable ou hors de votre organisation.')
    }
    if (order.executionFulfillmentType !== 'FULFILLMENT_CENTER') {
      throw new BadRequestException(
        'Seules les commandes Fulfillment Center peuvent être marquées expédiées via cette action.',
      )
    }
    const st = String(order.status ?? '').trim().toUpperCase()
    if (st === 'SHIPPED') {
      return { ok: true, skipped: 'already_shipped' }
    }
    if (st !== 'CONFIRMED' && st !== 'OPEN') {
      throw new BadRequestException(
        `Statut ERP incompatible (${order.status ?? 'null'}) — attendu CONFIRMED ou OPEN.`,
      )
    }
    await this.orderLifecycle.safeOnOrderStatusChange(order.id, 'ORDER_SHIPPED', order.tenantId)
    return { ok: true }
  }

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

  private async allocateNextManualSyntheticOrderId(
    shopDomain: string,
  ): Promise<number> {
    const agg = await this.prisma.manualCodOrder.aggregate({
      where: { shopDomain },
      _min: { syntheticOrderId: true },
    })
    const min = agg._min.syntheticOrderId
    return min == null ? -1 : min - 1
  }

  private withManualSyntheticOrderIdRetry<T>(
    shopDomain: string,
    run: (syntheticOrderId: number) => Promise<T>,
  ): Promise<{ syntheticOrderId: number; result: T }> {
    return runWithManualSyntheticOrderIdRetry({
      allocate: () => this.allocateNextManualSyntheticOrderId(shopDomain),
      run,
    })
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
  private async listManualOrdersInDateRange(
    shopDomain: string,
    createdAtMin?: string,
    createdAtMax?: string,
    forCodConfirmationTable = false,
  ): Promise<ManualCodOrder[]> {
    const createdFilter: Prisma.DateTimeFilter = {}
    if (createdAtMin?.trim()) {
      const dMin = new Date(createdAtMin.trim())
      if (!Number.isNaN(dMin.getTime())) createdFilter.gte = dMin
    }
    if (createdAtMax?.trim()) {
      const dMax = new Date(createdAtMax.trim())
      if (!Number.isNaN(dMax.getTime())) createdFilter.lte = dMax
    }
    const where: Prisma.ManualCodOrderWhereInput = { shopDomain }
    if (forCodConfirmationTable) {
      where.insertedAsPreConfirmed = false
    }
    if (Object.keys(createdFilter).length > 0) {
      where.createdAt = createdFilter
    }
    return this.prisma.manualCodOrder.findMany({ where })
  }

  private async listManualOrdersForCodTable(
    shopDomain: string,
    createdAtMin?: string,
    createdAtMax?: string,
  ): Promise<ManualCodOrder[]> {
    return this.listManualOrdersInDateRange(
      shopDomain,
      createdAtMin,
      createdAtMax,
      true,
    )
  }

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

  async createManualCodOrder(
    dto: CreateManualCodOrderDto,
    access: ShopAccessContext,
    updatedById: string,
    updatedByName: string,
  ): Promise<{ order: ShopifyOrder; confirmation: CodOrderConfirmation }> {
    const normalized = this.normalizeShopDomain(dto.shopDomain)
    const channelApi = await this.getShopifyChannelIntegrationForApi(normalized, access)
    const channelIntegrationId = this.channelIntegrationIdForCod(channelApi)
    const tid = this.requireTenant(access)

    const purchaseReasonOptions = await this.appSettings.getCodPurchaseReasons(tid)
    const preConfirmed = Boolean(dto.preConfirmed)
    let resolvedPurchaseReason: string | null = null
    if (preConfirmed) {
      if (purchaseReasonOptions.length > 0) {
        const raw = dto.purchaseReason?.trim()
        if (!raw) {
          throw new BadRequestException(
            'Indiquez le motif d’achat (obligatoire pour une commande déjà confirmée).',
          )
        }
        const allowed = new Set(
          purchaseReasonOptions.map((o) => o.label.trim()),
        )
        if (!allowed.has(raw)) {
          throw new BadRequestException('Motif d’achat inconnu ou désactivé.')
        }
        resolvedPurchaseReason = raw
      } else {
        resolvedPurchaseReason = dto.purchaseReason?.trim() || null
      }
    }

    const lineItemsJson = dto.lineItems.map((li) => ({
      title: li.title.trim(),
      quantity: li.quantity,
      ...(li.sourceVariantId?.trim()
        ? { sourceVariantId: li.sourceVariantId.trim() }
        : {}),
    }))
    const customerName =
      [dto.customerFirstName, dto.customerLastName]
        .map((s) => s?.trim())
        .filter(Boolean)
        .join(' ')
        .trim() || null

    const now = new Date()
    const initialCodStatus = preConfirmed ? 'confirmed' : 'pending'
    const statusHistoryEntry = {
      at: now.toISOString(),
      byName: updatedByName,
      status: initialCodStatus,
    }

    const deliveryTypeDb =
      dto.deliveryType === 'internal' || dto.deliveryType === 'shipper'
        ? dto.deliveryType
        : null
    const internalDeliveryStatusDb =
      deliveryTypeDb === 'internal' ? 'pending' : null

    const { syntheticOrderId, result: created } =
      await this.withManualSyntheticOrderIdRetry(normalized, async (syntheticOrderId) =>
        this.prisma.$transaction(async (tx) => {
          const manual = await tx.manualCodOrder.create({
            data: {
              tenant: { connect: { id: tid } },
              shopDomain: normalized,
              syntheticOrderId,
              sourceLabel: dto.sourceLabel?.trim() || null,
              customerFirstName: dto.customerFirstName?.trim() || null,
              customerLastName: dto.customerLastName?.trim() || null,
              email: dto.email?.trim() || null,
              phone: dto.customerPhone?.trim() || null,
              address1: dto.address1?.trim() || null,
              city: dto.city?.trim() || null,
              zip: dto.zip?.trim() || null,
              totalPriceTnd: dto.totalPriceTnd,
              currency: 'TND',
              lineItems: lineItemsJson as unknown as Prisma.InputJsonValue,
              insertedAsPreConfirmed: preConfirmed,
            },
          })

          const conf = await tx.codOrderConfirmation.create({
            data: {
              shopDomain: normalized,
              ...(channelIntegrationId
                ? { channelIntegration: { connect: { id: channelIntegrationId } } }
                : {}),
              tenant: { connect: { id: tid } },
              orderId: String(syntheticOrderId),
              status: initialCodStatus,
              deliveryType: deliveryTypeDb,
              internalDeliveryStatus: internalDeliveryStatusDb,
              customerName,
              customerPhone: dto.customerPhone?.trim() || null,
              notes: dto.notes?.trim() || null,
              updatedById,
              updatedByName,
              purchaseReason: preConfirmed ? resolvedPurchaseReason : null,
              calledAt: preConfirmed ? now : null,
              confirmedAt: preConfirmed ? now : null,
              excludeFromCodConfirmationList: preConfirmed,
              statusHistory: [statusHistoryEntry] as unknown as Prisma.InputJsonValue,
            },
          })
          return { manual, conf }
        }),
      )
    const { manual, conf } = created

    const order = this.manualCodOrderToShopifyOrder(manual)
    const confirmation: CodOrderConfirmation = {
      id: conf.id,
      shopDomain: conf.shopDomain,
      orderId: conf.orderId,
      status: conf.status as CodOrderConfirmation['status'],
      deliveryType: this.normalizeCodDeliveryType(conf.deliveryType),
      internalDeliveryStatus:
        this.normalizeCodDeliveryType(conf.deliveryType) === 'internal'
          ? this.normalizeInternalDeliveryStatus(conf.internalDeliveryStatus)
          : null,
      customerName: conf.customerName,
      customerPhone: conf.customerPhone,
      secondaryPhone: conf.secondaryPhone,
      addressLine2: conf.addressLine2,
      notes: conf.notes,
      purchaseReason: conf.purchaseReason,
      deliveryAvailableFrom: conf.deliveryAvailableFrom ?? null,
      deliveryAvailableTo: conf.deliveryAvailableTo ?? null,
      deliveryAvailableNote: conf.deliveryAvailableNote ?? null,
      scheduledDeliveryAt: this.safeDateToIso(conf.scheduledDeliveryAt),
      calledAt: this.safeDateToIso(conf.calledAt),
      scheduledCallAt: this.safeDateToIso(conf.scheduledCallAt),
      confirmedAt: this.safeDateToIso(conf.confirmedAt),
      updatedById: conf.updatedById,
      updatedByName: conf.updatedByName,
      callAttempts: conf.callAttempts,
      callHistory: this.parseCodCallHistory(conf.callHistory),
      statusHistory: this.parseCodStatusHistory(conf.statusHistory),
      disqualifiedReasonSlug: conf.disqualifiedReasonSlug ?? null,
      excludeFromCodConfirmationList: conf.excludeFromCodConfirmationList,
      createdAt: this.safeDateToIsoRequired(conf.createdAt),
      updatedAt: this.safeDateToIsoRequired(conf.updatedAt),
    }

    if (preConfirmed) {
      await this.finalizePreConfirmedManualCodOrder({
        normalizedShop: normalized,
        syntheticOrderId,
        tenantId: tid,
        deliveryType: deliveryTypeDb,
        customerPhone: dto.customerPhone?.trim() || null,
        customerName,
        updatedById,
        channelIntegrationId,
        orderIdStr: String(syntheticOrderId),
      })
    }

    return { order, confirmation }
  }

  /**
   * Commande COD vitrine publique — même pipeline que `createManualCodOrder` (pending → confirmation),
   * sans exiger une boutique Shopify connectée (canal MANUAL lié au Website).
   */
  async createStorefrontPublicCodOrder(input: {
    tenantId: string
    channelIntegrationId: string
    shopDomain: string
    sourceLabel?: string
    customerFirstName?: string
    customerLastName?: string
    email?: string
    customerPhone: string
    address1?: string
    city?: string
    zip?: string
    notes?: string
    totalPriceTnd: number
    lineItems: Array<{
      title: string
      quantity: number
      sourceVariantId?: string
    }>
    updatedById: string
    updatedByName: string
  }): Promise<{
    syntheticOrderId: number
    orderReference: string
    confirmationId: string
  }> {
    const normalized = this.normalizeShopDomain(input.shopDomain)
    const tid = input.tenantId.trim()
    const channelIntegrationId = input.channelIntegrationId.trim()

    const lineItemsJson = input.lineItems.map((li) => ({
      title: li.title.trim(),
      quantity: li.quantity,
      ...(li.sourceVariantId?.trim()
        ? { sourceVariantId: li.sourceVariantId.trim() }
        : {}),
    }))
    const customerName =
      [input.customerFirstName, input.customerLastName]
        .map((s) => s?.trim())
        .filter(Boolean)
        .join(' ')
        .trim() || null

    const now = new Date()
    const statusHistoryEntry = {
      at: now.toISOString(),
      byName: input.updatedByName,
      status: 'pending',
    }

    const { syntheticOrderId, result: conf } =
      await this.withManualSyntheticOrderIdRetry(normalized, async (syntheticOrderId) =>
        this.prisma.$transaction(async (tx) => {
          await tx.manualCodOrder.create({
            data: {
              tenant: { connect: { id: tid } },
              shopDomain: normalized,
              syntheticOrderId,
              sourceLabel: input.sourceLabel?.trim() || 'Storefront',
              customerFirstName: input.customerFirstName?.trim() || null,
              customerLastName: input.customerLastName?.trim() || null,
              email: input.email?.trim() || null,
              phone: input.customerPhone.trim(),
              address1: input.address1?.trim() || null,
              city: input.city?.trim() || null,
              zip: input.zip?.trim() || null,
              totalPriceTnd: input.totalPriceTnd,
              currency: 'TND',
              lineItems: lineItemsJson as unknown as Prisma.InputJsonValue,
              insertedAsPreConfirmed: false,
            },
          })

          return tx.codOrderConfirmation.create({
            data: {
              shopDomain: normalized,
              channelIntegration: { connect: { id: channelIntegrationId } },
              tenant: { connect: { id: tid } },
              orderId: String(syntheticOrderId),
              status: 'pending',
              customerName,
              customerPhone: input.customerPhone.trim(),
              notes: input.notes?.trim() || null,
              updatedById: input.updatedById,
              updatedByName: input.updatedByName,
              statusHistory: [statusHistoryEntry] as unknown as Prisma.InputJsonValue,
            },
          })
        }),
      )

    const absNum = Math.abs(syntheticOrderId)
    return {
      syntheticOrderId,
      orderReference: `#M${absNum}`,
      confirmationId: conf.id,
    }
  }

  /**
   * Commande manuelle créée « déjà confirmée » : UniversalOrder + RESERVE + PackPick.
   */
  private async finalizePreConfirmedManualCodOrder(input: {
    normalizedShop: string
    syntheticOrderId: number
    tenantId: string
    deliveryType: 'internal' | 'shipper' | null
    customerPhone: string | null
    customerName: string | null
    updatedById: string
    channelIntegrationId: string | null
    orderIdStr: string
  }): Promise<void> {
    const codLifecycleResolved = await this.resolveUniversalOrderForManualCodLifecycle(
      input.normalizedShop,
      input.syntheticOrderId,
      input.tenantId,
    )
    if (!codLifecycleResolved?.id) {
      throw new BadRequestException(
        'Impossible de matérialiser la commande universelle pour cette saisie manuelle.',
      )
    }

    if (input.customerPhone?.trim()) {
      const blacklisted = await this.crm.isPhoneBlacklisted(
        input.tenantId,
        input.customerPhone,
      )
      if (blacklisted) {
        await this.rollbackPreConfirmedManualCodCreation(
          input.tenantId,
          input.normalizedShop,
          input.syntheticOrderId,
          input.channelIntegrationId,
          input.orderIdStr,
          codLifecycleResolved.id,
        )
        throw new HttpException(
          {
            error: 'CUSTOMER_BLACKLISTED',
            message: 'Ce client est sur liste noire',
            customerName: input.customerName,
            customerPhone: input.customerPhone,
          },
          HttpStatus.CONFLICT,
        )
      }
    }

    const mergedDeliveryType = this.normalizeCodDeliveryType(input.deliveryType)
    const fcRow = codLifecycleResolved.fulfillmentConfig
    const confirmModesManual = this.codOrderFulfillmentModes(codLifecycleResolved)
    const modesForResolve = confirmModesManual.map(String)
    let resolvedExecutionForConfirm: FulfillmentType | null
    try {
      resolvedExecutionForConfirm = resolveExecutionFulfillmentType({
        fulfillmentActiveModes: modesForResolve,
        configType: fcRow?.type ?? null,
        codDeliveryType: mergedDeliveryType,
        deliveryUiOption: null,
      })
    } catch (e) {
      await this.rollbackPreConfirmedManualCodCreation(
        input.tenantId,
        input.normalizedShop,
        input.syntheticOrderId,
        input.channelIntegrationId,
        input.orderIdStr,
        codLifecycleResolved.id,
      )
      if (e instanceof BadRequestException) throw e
      throw new BadRequestException(
        'Configuration de livraison incohérente pour cette commande manuelle.',
      )
    }

    resolvedExecutionForConfirm = executionFulfillmentTypeAtCodConfirm({
      activeModes: confirmModesManual,
      resolvedFromDelivery: resolvedExecutionForConfirm,
    })

    if (resolvedExecutionForConfirm !== 'FULFILLMENT_CENTER') {
      const stock = await this.inventoryService.checkStockAvailability(
        codLifecycleResolved,
        input.tenantId,
        { reserveOnConfirm: true },
      )
      if (!stock.ok) {
        await this.rollbackPreConfirmedManualCodCreation(
          input.tenantId,
          input.normalizedShop,
          input.syntheticOrderId,
          input.channelIntegrationId,
          input.orderIdStr,
          codLifecycleResolved.id,
        )
        throw new HttpException(
          {
            error: 'INSUFFICIENT_STOCK',
            message: 'Stock insuffisant pour confirmer cette commande',
            failures: stock.failures.map((f) => ({
              ...(f.sku ? { sku: f.sku } : {}),
              designation: f.designation,
              requested: f.requested,
              available: f.available,
              reason: f.reason ?? 'INSUFFICIENT_STOCK',
              ...(f.availableInBestWarehouse != null
                ? { availableInBestWarehouse: f.availableInBestWarehouse }
                : {}),
              ...(f.warehouses?.length ? { warehouses: f.warehouses } : {}),
            })),
          },
          HttpStatus.CONFLICT,
        )
      }
    }

    const existingExec = await this.prisma.universalOrder.findUnique({
      where: { id: codLifecycleResolved.id },
      select: { executionFulfillmentType: true },
    })
    if (existingExec?.executionFulfillmentType == null && resolvedExecutionForConfirm) {
      await this.prisma.universalOrder.update({
        where: { id: codLifecycleResolved.id },
        data: { executionFulfillmentType: resolvedExecutionForConfirm },
      })
    }

    await this.orderLifecycle.safeOnOrderStatusChange(
      codLifecycleResolved.id,
      'ORDER_CONFIRMED',
      codLifecycleResolved.tenantId ?? input.tenantId,
    )

    try {
      await this.hrEarnings.recordOrderEvent({
        tenantId: codLifecycleResolved.tenantId ?? input.tenantId,
        eventType: HrTaskEventType.ORDER_CONFIRMED,
        universalOrderId: codLifecycleResolved.id,
        actorUserId: input.updatedById,
      })
    } catch (err) {
      this.logger.warn(
        `[COD] hrEarnings.recordOrderEvent (manual preConfirmed) non bloquant order=${codLifecycleResolved.id}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      )
    }
  }

  private async rollbackPreConfirmedManualCodCreation(
    tenantId: string,
    shopDomain: string,
    syntheticOrderId: number,
    channelIntegrationId: string | null,
    orderIdStr: string,
    universalOrderId: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.packPickOrder.deleteMany({ where: { universalOrderId } })
      await tx.universalOrder.deleteMany({ where: { id: universalOrderId } })
      await tx.codOrderConfirmation.deleteMany({
        where: codConfirmationScopedWhere(tenantId, shopDomain, channelIntegrationId, {
          orderId: orderIdStr,
        }),
      })
      await tx.manualCodOrder.deleteMany({
        where: { tenantId, shopDomain, syntheticOrderId },
      })
    })
  }

  /**
   * Supprime une commande saisie manuellement (identifiant négatif) et sa ligne COD associée.
   * Les commandes issues de Shopify ne sont pas gérées ici.
   */
  async deleteManualCodOrder(
    shopDomain: string,
    syntheticOrderId: number,
    access: ShopAccessContext,
  ): Promise<{ ok: true }> {
    const normalized = this.normalizeShopDomain(shopDomain)
    const tid = this.requireTenant(access)
    const channelApi = await this.getChannelIntegrationForCodApi(normalized, access)
    const channelIntegrationId = this.channelIntegrationIdForCod(channelApi)
    if (!Number.isFinite(syntheticOrderId) || syntheticOrderId >= 0) {
      throw new BadRequestException(
        'Seules les commandes manuelles (réf. négative, ex. #M1) peuvent être supprimées.',
      )
    }
    const orderIdStr = String(syntheticOrderId)
    await this.prisma.$transaction(async (tx) => {
      await tx.codOrderConfirmation.deleteMany({
        where: codConfirmationScopedWhere(tid, normalized, channelIntegrationId, {
          orderId: orderIdStr,
        }),
      })
      const del = await tx.manualCodOrder.deleteMany({
        where: {
          tenantId: tid,
          shopDomain: normalized,
          syntheticOrderId,
        },
      })
      if (del.count === 0) {
        throw new NotFoundException('Commande manuelle introuvable.')
      }
    })
    return { ok: true }
  }

  async listCodConfirmations(
    shopDomain: string,
    orderIds: string[],
    access: ShopAccessContext,
  ): Promise<CodOrderConfirmation[]> {
    const normalized = this.normalizeShopDomain(shopDomain)
    const tid = this.requireTenant(access)
    const channelApi = await this.getChannelIntegrationForCodApi(normalized, access)
    const channelIntegrationId = this.channelIntegrationIdForCod(channelApi)
    if (orderIds.length === 0) return []

    const rows = await this.prisma.codOrderConfirmation.findMany({
      where: codConfirmationScopedWhere(tid, normalized, channelIntegrationId, {
        orderId: { in: orderIds },
      }),
      orderBy: { updatedAt: 'desc' },
    })

    return rows.map((r) => ({
      id: r.id,
      shopDomain: r.shopDomain,
      orderId: r.orderId,
      status: r.status as CodOrderConfirmation['status'],
      deliveryType: this.normalizeCodDeliveryType(r.deliveryType),
      internalDeliveryStatus:
        this.normalizeCodDeliveryType(r.deliveryType) === 'internal'
          ? this.normalizeInternalDeliveryStatus(r.internalDeliveryStatus)
          : null,
      customerName: r.customerName,
      customerPhone: r.customerPhone,
      secondaryPhone: r.secondaryPhone,
      addressLine2: r.addressLine2,
      notes: r.notes,
      purchaseReason: r.purchaseReason,
      deliveryAvailableFrom: r.deliveryAvailableFrom ?? null,
      deliveryAvailableTo: r.deliveryAvailableTo ?? null,
      deliveryAvailableNote: r.deliveryAvailableNote ?? null,
      scheduledDeliveryAt: this.safeDateToIso(r.scheduledDeliveryAt),
      calledAt: this.safeDateToIso(r.calledAt),
      scheduledCallAt: this.safeDateToIso(r.scheduledCallAt),
      confirmedAt: this.safeDateToIso(r.confirmedAt),
      updatedById: r.updatedById,
      updatedByName: r.updatedByName,
      callAttempts: r.callAttempts,
      callHistory: this.parseCodCallHistory(r.callHistory),
      statusHistory: this.parseCodStatusHistory(r.statusHistory),
      disqualifiedReasonSlug: r.disqualifiedReasonSlug ?? null,
      excludeFromCodConfirmationList: r.excludeFromCodConfirmationList,
      createdAt: this.safeDateToIsoRequired(r.createdAt),
      updatedAt: this.safeDateToIsoRequired(r.updatedAt),
    }))
  }

  async upsertCodConfirmation(input: {
    shopDomain: string
    orderId: number
    /** Statut COD (valeurs historiques ou codes du menu « Marquer » configuré). */
    status: string
    deliveryType?: CodDeliveryType | null
    internalDeliveryStatus?: CodInternalDeliveryStatus
    customerName?: string
    customerPhone?: string
    secondaryPhone?: string
    addressLine2?: string
    notes?: string
    /** Motif d’achat (facultatif ; `null` efface le motif enregistré). */
    purchaseReason?: string | null
    scheduledCallAt?: string
    scheduledDeliveryAt?: string
    deliveryAvailableFrom?: string | null
    deliveryAvailableTo?: string | null
    deliveryAvailableNote?: string | null
    bumpCallAttempt?: boolean
    /** Obligatoire pour un passage manuel en « annulée » ; ignoré si annulation auto (plafond). */
    disqualifiedReasonSlug?: string | null
    updatedById: string
    updatedByName: string
    access: ShopAccessContext
    /** Contournement réservé admin : confirmation malgré client blacklisté. */
    force?: boolean
    /** Disambiguate shipper when both LIVRAISON_EXTERNE and FULFILLMENT_CENTER are active (must match COD UI). */
    deliveryUiOption?: CodDeliveryUiOption | null
    /** Livraison interne : entrepôt de préparation (obligatoire si plusieurs entrepôts éligibles). */
    warehouseId?: string | null
  }): Promise<CodOrderConfirmation> {
    const normalized = this.normalizeShopDomain(input.shopDomain)
    const channelApi = await this.getChannelIntegrationForCodApi(
      normalized,
      input.access,
    )
    const channelIntegrationId = this.channelIntegrationIdForCod(channelApi)
    const tenantIdCtx = this.requireTenant(input.access)
    const orderId = String(input.orderId)
    const codKey = this.codKey(tenantIdCtx, normalized, orderId, channelIntegrationId)

    const status = input.status
    const COD_STATUSES_SKIP_MENU_GATE = new Set([
      'pending',
      'confirmed',
      'cancelled',
      'returned',
      'shipped',
      'no_answer',
    ])
    const [existing, enabledMarkStatuses, enabledDisqualSlugs] = await Promise.all([
      findCodOrderConfirmation(this.prisma, codKey),
      COD_STATUSES_SKIP_MENU_GATE.has(status)
        ? Promise.resolve<ReadonlySet<string> | null>(null)
        : this.appSettings.getCodEnabledMarkStatuses(tenantIdCtx),
      this.appSettings.getCodEnabledDisqualificationReasonSlugs(tenantIdCtx),
    ])
    if (!COD_STATUSES_SKIP_MENU_GATE.has(status)) {
      if (!enabledMarkStatuses || !enabledMarkStatuses.has(status)) {
        throw new BadRequestException(
          'Ce statut COD n’est pas activé dans les paramètres.',
        )
      }
    }
    const now = new Date()

    const mergedDeliveryType: CodDeliveryType | null =
      input.deliveryType !== undefined
        ? input.deliveryType
        : this.normalizeCodDeliveryType(existing?.deliveryType ?? null)

    let mergedInternal: CodInternalDeliveryStatus | null = null
    if (mergedDeliveryType === 'internal') {
      if (input.internalDeliveryStatus !== undefined) {
        mergedInternal = this.normalizeInternalDeliveryStatus(
          input.internalDeliveryStatus,
        )
      } else if (
        existing &&
        this.normalizeCodDeliveryType(existing.deliveryType) === 'internal'
      ) {
        mergedInternal = this.normalizeInternalDeliveryStatus(
          existing.internalDeliveryStatus,
        )
      } else if (
        status === 'confirmed' ||
        status === 'shipped' ||
        status === 'returned'
      ) {
        mergedInternal = 'pending'
      } else {
        mergedInternal = null
      }
    }

    const prevStatus = existing?.status ?? null
    let callAttempts = 0
    let bumpRecorded = false
    if (!existing) {
      const initialBump =
        status === 'called' || status === 'callback_scheduled'
      callAttempts = initialBump ? 1 : 0
      bumpRecorded = initialBump
    } else {
      callAttempts = existing.callAttempts
      if (status === 'called') {
        const shouldBump =
          input.bumpCallAttempt === true || prevStatus !== 'called'
        if (shouldBump) {
          callAttempts += 1
          bumpRecorded = true
        }
      } else if (status === 'callback_scheduled') {
        /** Rappel planifié = contact effectué, le client demande un autre créneau — compte comme une tentative, sauf si on venait déjà de « appelé » (déjà incrémenté pour le même appel). */
        const shouldBump =
          input.bumpCallAttempt === true ||
          (prevStatus !== 'callback_scheduled' && prevStatus !== 'called')
        if (shouldBump) {
          callAttempts += 1
          bumpRecorded = true
        }
      }
    }

    const callerLabel = input.updatedByName?.trim() || '—'
    const historyEntry = { at: now.toISOString(), byName: callerLabel }
    const createCallHistory: Prisma.InputJsonValue = bumpRecorded
      ? [historyEntry]
      : []
    let updateCallHistory: Prisma.InputJsonValue | undefined
    if (existing && bumpRecorded) {
      const prevHist = this.parseCodCallHistory(existing.callHistory)
      updateCallHistory = [...prevHist, historyEntry]
    }

    let maxAttempts = 0
    if (status === 'called' || status === 'callback_scheduled') {
      maxAttempts = await this.appSettings.getCodMaxCallAttempts(tenantIdCtx)
    }
    let effectiveStatus = status
    if (
      maxAttempts > 0 &&
      (status === 'called' || status === 'callback_scheduled') &&
      callAttempts >= maxAttempts &&
      prevStatus !== 'confirmed' &&
      prevStatus !== 'returned' &&
      prevStatus !== 'shipped'
    ) {
      effectiveStatus = 'disqualified'
    }

    /** Livraison interne : le statut tournée prime (retour livreur, annulation tournée). */
    if (mergedDeliveryType === 'internal' && mergedInternal === 'returned') {
      effectiveStatus = 'returned'
    } else if (mergedDeliveryType === 'internal' && mergedInternal === 'cancelled') {
      effectiveStatus = 'cancelled'
    }

    let mergedDisqualReason: string | null = null
    if (effectiveStatus === 'disqualified') {
      mergedDisqualReason = existing?.disqualifiedReasonSlug ?? null
      const becameViaCap =
        effectiveStatus === 'disqualified' && status !== 'disqualified'
      if (becameViaCap) {
        const incoming = input.disqualifiedReasonSlug
        if (incoming !== undefined && incoming !== null && String(incoming).trim() !== '') {
          const slug = String(incoming).trim()
          if (!enabledDisqualSlugs.has(slug)) {
            throw new BadRequestException(
              'Ce motif d’annulation n’est pas activé dans les paramètres.',
            )
          }
          mergedDisqualReason = slug
        } else {
          mergedDisqualReason = 'tentatives_appel_max'
        }
      } else if (status === 'disqualified') {
        const incoming = input.disqualifiedReasonSlug
        if (incoming !== undefined && incoming !== null && String(incoming).trim() !== '') {
          const slug = String(incoming).trim()
          if (!enabledDisqualSlugs.has(slug)) {
            throw new BadRequestException(
              'Ce motif d’annulation n’est pas activé dans les paramètres.',
            )
          }
          mergedDisqualReason = slug
        } else if (existing?.status === 'disqualified') {
          mergedDisqualReason = existing.disqualifiedReasonSlug ?? null
        } else {
          throw new BadRequestException(
            'Indiquez un motif d’annulation (disqualifiedReasonSlug).',
          )
        }
      }
    } else if (effectiveStatus === 'cancelled') {
      const incoming = input.disqualifiedReasonSlug
      if (incoming !== undefined && incoming !== null && String(incoming).trim() !== '') {
        const slug = String(incoming).trim()
        if (!enabledDisqualSlugs.has(slug)) {
          throw new BadRequestException(
            'Ce motif d’annulation n’est pas activé dans les paramètres.',
          )
        }
        mergedDisqualReason = slug
      } else if (existing?.status === 'cancelled') {
        mergedDisqualReason = existing.disqualifiedReasonSlug ?? null
      } else {
        throw new BadRequestException(
          'Indiquez un motif d’annulation (disqualifiedReasonSlug).',
        )
      }
    }

    const mergeText = (
      incoming: string | null | undefined,
      prior: string | null | undefined,
    ): string | null => {
      if (incoming !== undefined) {
        if (incoming === null) return null
        return incoming.trim() || null
      }
      return prior ?? null
    }

    const mergedCustomerName = mergeText(input.customerName, existing?.customerName)
    const mergedCustomerPhone = mergeText(input.customerPhone, existing?.customerPhone)
    const mergedSecondaryPhone = mergeText(input.secondaryPhone, existing?.secondaryPhone)
    const mergedAddressLine2 = mergeText(input.addressLine2, existing?.addressLine2)
    const mergedNotes = mergeText(input.notes, existing?.notes)

    let mergedDeliveryAvailableFrom: string | null = null
    let mergedDeliveryAvailableTo: string | null = null
    let mergedDeliveryAvailableNote: string | null = null
    const internalAvailHintsOnConfirm =
      effectiveStatus === 'confirmed' &&
      mergedDeliveryType === null &&
      (input.warehouseId?.trim() ||
        input.deliveryAvailableFrom !== undefined ||
        input.deliveryAvailableTo !== undefined)
    if (mergedDeliveryType === 'internal' || internalAvailHintsOnConfirm) {
      mergedDeliveryAvailableFrom = mergeText(
        input.deliveryAvailableFrom,
        existing?.deliveryAvailableFrom,
      )
      mergedDeliveryAvailableTo = mergeText(
        input.deliveryAvailableTo,
        existing?.deliveryAvailableTo,
      )
      mergedDeliveryAvailableNote = mergeText(
        input.deliveryAvailableNote,
        existing?.deliveryAvailableNote,
      )
    }

    let mergedPurchaseReason: string | null = existing?.purchaseReason ?? null
    if (effectiveStatus === 'confirmed') {
      const purchaseReasonOptions =
        await this.appSettings.getCodPurchaseReasons(tenantIdCtx)
      const allowedPurchaseLabels = new Set(
        purchaseReasonOptions.map((o) => o.label.trim()),
      )
      if (purchaseReasonOptions.length > 0) {
        const raw = input.purchaseReason?.trim()
        if (raw) {
          if (!allowedPurchaseLabels.has(raw)) {
            throw new BadRequestException('Motif d’achat inconnu ou désactivé.')
          }
          mergedPurchaseReason = raw
        } else {
          mergedPurchaseReason =
            input.purchaseReason !== undefined ? null : (existing?.purchaseReason ?? null)
        }
      } else {
        mergedPurchaseReason = mergeText(input.purchaseReason, existing?.purchaseReason)
      }
    } else {
      mergedPurchaseReason = mergeText(input.purchaseReason, existing?.purchaseReason)
    }

    let mergedScheduledCallAt: Date | null = null
    if (effectiveStatus === 'callback_scheduled') {
      const rawScheduled = input.scheduledCallAt?.trim()
      if (rawScheduled) {
        const parsed = new Date(rawScheduled)
        mergedScheduledCallAt = Number.isNaN(parsed.getTime())
          ? existing?.scheduledCallAt ?? null
          : parsed
      } else {
        mergedScheduledCallAt = existing?.scheduledCallAt ?? null
      }
      if (!mergedScheduledCallAt) {
        throw new BadRequestException(
          'Indiquez une date et une heure de rappel (ISO 8601 ou champ scheduledCallAt).',
        )
      }
    }

    let mergedScheduledDeliveryAt: Date | null = null
    if (mergedDeliveryType === 'internal' && mergedInternal === 'scheduled') {
      const rawScheduledDelivery = input.scheduledDeliveryAt?.trim()
      if (rawScheduledDelivery) {
        const parsed = new Date(rawScheduledDelivery)
        mergedScheduledDeliveryAt = Number.isNaN(parsed.getTime())
          ? existing?.scheduledDeliveryAt ?? null
          : parsed
      } else {
        mergedScheduledDeliveryAt = existing?.scheduledDeliveryAt ?? null
      }
      if (!mergedScheduledDeliveryAt) {
        throw new BadRequestException(
          'Indiquez une date et une heure de livraison planifiée (scheduledDeliveryAt).',
        )
      }
    }

    let calledAtValue: Date | null = null
    if (effectiveStatus === 'called' || effectiveStatus === 'confirmed') {
      calledAtValue = existing?.calledAt ?? now
    } else if (effectiveStatus === 'callback_scheduled') {
      calledAtValue = existing?.calledAt ?? null
    } else if (effectiveStatus === 'returned' || effectiveStatus === 'shipped') {
      calledAtValue = existing?.calledAt ?? null
    } else {
      calledAtValue = null
    }

    const confirmedAtValue =
      effectiveStatus === 'cancelled'
        ? null
        : effectiveStatus === 'confirmed'
          ? (existing?.confirmedAt ?? now)
          : existing?.confirmedAt ?? null

    const agentConfirmedManual =
      input.orderId < 0 &&
      existing != null &&
      existing.status !== 'confirmed' &&
      effectiveStatus === 'confirmed'

    const statusHistoryEntry = {
      at: now.toISOString(),
      byName: callerLabel,
      status: effectiveStatus,
    }
    let updateStatusHistory: Prisma.InputJsonValue | undefined
    if (existing && existing.status !== effectiveStatus) {
      const prevHist = this.parseCodStatusHistory(existing.statusHistory)
      updateStatusHistory = [...prevHist, statusHistoryEntry]
    }

    const transitioningToConfirmed =
      effectiveStatus === 'confirmed' && prevStatus !== 'confirmed'
    const transitioningToCancelled =
      effectiveStatus === 'cancelled' && prevStatus !== 'cancelled'
    const transitioningToDisqualified =
      effectiveStatus === 'disqualified' && prevStatus !== 'disqualified'
    const transitioningToReturned =
      effectiveStatus === 'returned' && prevStatus !== 'returned'
    const transitioningToShippedCod =
      effectiveStatus === 'shipped' && prevStatus !== 'shipped'

    const prevInternalNorm: CodInternalDeliveryStatus =
      existing && this.normalizeCodDeliveryType(existing.deliveryType) === 'internal'
        ? this.normalizeInternalDeliveryStatus(existing.internalDeliveryStatus)
        : 'pending'
    const transitioningToDelivered =
      mergedDeliveryType === 'internal' &&
      effectiveStatus === 'confirmed' &&
      mergedInternal === 'delivered' &&
      prevInternalNorm !== 'delivered'

    const needsUniversalOrder =
      transitioningToConfirmed ||
      transitioningToCancelled ||
      transitioningToDisqualified ||
      transitioningToReturned ||
      transitioningToDelivered ||
      transitioningToShippedCod

    let confirmationUnmappedSkus: string[] = []

    let codLifecycleResolved: CodUniversalOrderResolved | null = null
    if (needsUniversalOrder) {
      if (input.orderId > 0) {
        codLifecycleResolved = await this.resolveUniversalOrderForCodLifecycle(
          input.orderId,
          normalized,
          tenantIdCtx,
        )
      } else if (input.orderId < 0) {
        codLifecycleResolved = await this.resolveUniversalOrderForManualCodLifecycle(
          normalized,
          input.orderId,
          tenantIdCtx,
        )
      }
    }

    let resolvedExecutionForConfirm: FulfillmentType | null = null

    if (transitioningToConfirmed && codLifecycleResolved && !input.force) {
      const uo = codLifecycleResolved
      let blacklisted = uo.blacklistedCustomer === true
      if (!blacklisted && mergedCustomerPhone?.trim()) {
        blacklisted = await this.crm.isPhoneBlacklisted(tenantIdCtx, mergedCustomerPhone)
      }
      if (blacklisted) {
        throw new HttpException(
          {
            error: 'CUSTOMER_BLACKLISTED',
            message: 'Ce client est sur liste noire',
            customerName: uo.customerName ?? mergedCustomerName,
            customerPhone: uo.customerPhone ?? mergedCustomerPhone,
          },
          HttpStatus.CONFLICT,
        )
      }
    }

    const skipConfirmBecauseDeliveryReturn =
      mergedDeliveryType === 'internal' &&
      (mergedInternal === 'returned' || mergedInternal === 'cancelled')

    const confirmFcRow =
      transitioningToConfirmed && codLifecycleResolved
        ? codLifecycleResolved.fulfillmentConfig
        : null
    let confirmModes: FulfillmentType[] = []
    let packPickDeferredAtConfirm = false
    if (transitioningToConfirmed && codLifecycleResolved) {
      const storeFulfillment = await this.appSettings.getFulfillmentSettings(
        tenantIdCtx,
        codLifecycleResolved.channelIntegrationId ?? undefined,
      )
      confirmModes = this.codOrderFulfillmentModes(
        codLifecycleResolved,
        storeFulfillment.fulfillmentActiveModes,
      )
      if (mergedDeliveryType === null) {
        packPickDeferredAtConfirm =
          inferPreviewCodDeliveryWhenUnset({
            modes: confirmModes,
            deliveryUiOption: input.deliveryUiOption ?? null,
          }).kind === 'DEFERRED_TO_PACK_PICK'
      }
    }

    const externeShipperNeedsWarehouse =
      mergedDeliveryType === 'shipper' &&
      confirmModes.includes('LIVRAISON_EXTERNE') &&
      (input.deliveryUiOption === 'externe' ||
        (!confirmModes.includes('FULFILLMENT_CENTER') &&
          input.deliveryUiOption !== 'fulfillment'))

    if (
      transitioningToConfirmed &&
      codLifecycleResolved &&
      !skipConfirmBecauseDeliveryReturn &&
      (mergedDeliveryType === 'internal' ||
        packPickDeferredAtConfirm ||
        externeShipperNeedsWarehouse)
    ) {
      codLifecycleResolved = await this.applyCodInternalWarehouseChoice(
        tenantIdCtx,
        codLifecycleResolved,
        input.warehouseId,
      )
    }

    if (transitioningToConfirmed && codLifecycleResolved && !skipConfirmBecauseDeliveryReturn) {
      const fcRow = codLifecycleResolved.fulfillmentConfig
      const modes =
        confirmModes.length > 0
          ? confirmModes
          : this.codOrderFulfillmentModes(codLifecycleResolved)
      const modesForResolve = modes.map(String)

      const runStockReserveIfNeeded = async (execution: FulfillmentType) => {
        if (execution === 'FULFILLMENT_CENTER') return
        const stock = await this.inventoryService.checkStockAvailability(
          codLifecycleResolved,
          tenantIdCtx,
          { reserveOnConfirm: true },
        )
        if (stock.unmappedSkus.length > 0) {
          confirmationUnmappedSkus = [
            ...new Set([...confirmationUnmappedSkus, ...stock.unmappedSkus]),
          ]
        }
        if (!stock.ok) {
          throw new HttpException(
            {
              error: 'INSUFFICIENT_STOCK',
              message: 'Stock insuffisant pour confirmer cette commande',
              failures: stock.failures.map((f) => ({
                ...(f.sku ? { sku: f.sku } : {}),
                designation: f.designation,
                requested: f.requested,
                available: f.available,
                reason: f.reason ?? 'INSUFFICIENT_STOCK',
                ...(f.availableInBestWarehouse != null
                  ? { availableInBestWarehouse: f.availableInBestWarehouse }
                  : {}),
                ...(f.warehouses?.length ? { warehouses: f.warehouses } : {}),
              })),
            },
            HttpStatus.CONFLICT,
          )
        }
      }

      if (mergedDeliveryType === null) {
        const inferred = inferPreviewCodDeliveryWhenUnset({
          modes,
          deliveryUiOption: input.deliveryUiOption ?? null,
        })
        if (inferred.kind === 'DEFERRED_TO_PACK_PICK') {
          resolvedExecutionForConfirm = defaultPackPickExecutionWhenDeferred(modes)
          if (modes.includes('LIVRAISON_INTERNE')) {
            await runStockReserveIfNeeded(resolvedExecutionForConfirm)
          }
        } else if (inferred.kind === 'ok') {
          try {
            resolvedExecutionForConfirm = resolveExecutionFulfillmentType({
              fulfillmentActiveModes: modesForResolve,
              configType: fcRow?.type ?? null,
              codDeliveryType: inferred.codDeliveryType,
              deliveryUiOption: inferred.deliveryUiOption,
            })
          } catch (e) {
            if (e instanceof BadRequestException) throw e
            throw new BadRequestException(
              'Configuration de livraison incohérente pour cette commande.',
            )
          }
          await runStockReserveIfNeeded(resolvedExecutionForConfirm)
        } else if (inferred.kind === 'FULFILLMENT_CENTER_ONLY') {
          try {
            resolvedExecutionForConfirm = resolveExecutionFulfillmentType({
              fulfillmentActiveModes: modesForResolve,
              configType: fcRow?.type ?? null,
              codDeliveryType: 'shipper',
              deliveryUiOption: 'fulfillment',
            })
          } catch (e) {
            if (e instanceof BadRequestException) throw e
            throw new BadRequestException(
              'Configuration de livraison incohérente pour cette commande.',
            )
          }
        } else {
          throw badCod(
            COD_FULFILLMENT_ERROR_CODES.DELIVERY_TYPE_REQUIRED,
            'Indiquez le mode de livraison avant de confirmer.',
          )
        }
      } else {
        try {
          resolvedExecutionForConfirm = resolveExecutionFulfillmentType({
            fulfillmentActiveModes: modesForResolve,
            configType: fcRow?.type ?? null,
            codDeliveryType: mergedDeliveryType,
            deliveryUiOption: input.deliveryUiOption ?? null,
          })
        } catch (e) {
          if (e instanceof BadRequestException) throw e
          this.logger.error(
            `[COD] resolveExecutionFulfillmentType unexpected shop=${normalized} orderId=${input.orderId}`,
            e,
          )
          throw new BadRequestException(
            'Configuration de livraison incohérente pour cette commande.',
          )
        }
        await runStockReserveIfNeeded(resolvedExecutionForConfirm)
      }

      resolvedExecutionForConfirm = executionFulfillmentTypeAtCodConfirm({
        activeModes: modes,
        resolvedFromDelivery: resolvedExecutionForConfirm,
      })
    }

    const codUpdateData: Prisma.CodOrderConfirmationUpdateInput = {
      status: effectiveStatus,
      deliveryType: mergedDeliveryType,
      internalDeliveryStatus: mergedInternal,
      customerName: mergedCustomerName,
      customerPhone: mergedCustomerPhone,
      secondaryPhone: mergedSecondaryPhone,
      addressLine2: mergedAddressLine2,
      notes: mergedNotes,
      purchaseReason: mergedPurchaseReason,
      deliveryAvailableFrom: mergedDeliveryAvailableFrom,
      deliveryAvailableTo: mergedDeliveryAvailableTo,
      deliveryAvailableNote: mergedDeliveryAvailableNote,
      scheduledDeliveryAt: mergedScheduledDeliveryAt,
      callAttempts,
      ...(updateCallHistory !== undefined
        ? { callHistory: updateCallHistory }
        : {}),
      ...(updateStatusHistory !== undefined
        ? { statusHistory: updateStatusHistory }
        : {}),
      calledAt: calledAtValue,
      scheduledCallAt: mergedScheduledCallAt,
      confirmedAt: confirmedAtValue,
      updatedById: input.updatedById,
      updatedByName: input.updatedByName,
      disqualifiedReasonSlug: mergedDisqualReason,
      ...(channelIntegrationId
        ? { channelIntegration: { connect: { id: channelIntegrationId } } }
        : {}),
      ...(agentConfirmedManual
        ? { excludeFromCodConfirmationList: false }
        : {}),
    }

    const row = await upsertCodOrderConfirmation(
      this.prisma,
      codKey,
      {
        shopDomain: normalized,
        orderId,
        status: effectiveStatus,
        deliveryType: mergedDeliveryType,
        internalDeliveryStatus: mergedInternal,
        customerName: mergedCustomerName,
        customerPhone: mergedCustomerPhone,
        secondaryPhone: mergedSecondaryPhone,
        addressLine2: mergedAddressLine2,
        notes: mergedNotes,
        purchaseReason: mergedPurchaseReason,
        deliveryAvailableFrom: mergedDeliveryAvailableFrom,
        deliveryAvailableTo: mergedDeliveryAvailableTo,
        deliveryAvailableNote: mergedDeliveryAvailableNote,
        scheduledDeliveryAt: mergedScheduledDeliveryAt,
        callAttempts,
        callHistory: createCallHistory,
        statusHistory: [statusHistoryEntry],
        calledAt: calledAtValue,
        scheduledCallAt: mergedScheduledCallAt,
        confirmedAt: confirmedAtValue,
        updatedById: input.updatedById,
        updatedByName: input.updatedByName,
        disqualifiedReasonSlug: mergedDisqualReason,
        tenant: { connect: { id: tenantIdCtx } },
        ...(channelIntegrationId
          ? { channelIntegration: { connect: { id: channelIntegrationId } } }
          : {}),
        ...(agentConfirmedManual
          ? { excludeFromCodConfirmationList: false }
          : {}),
      },
      codUpdateData,
    )

    if (transitioningToConfirmed && codLifecycleResolved?.id && resolvedExecutionForConfirm) {
      const uoId = codLifecycleResolved.id
      const existingExec = await this.prisma.universalOrder.findUnique({
        where: { id: uoId },
        select: { executionFulfillmentType: true },
      })
      if (existingExec?.executionFulfillmentType != null) {
        this.logger.warn(
          `[COD] executionFulfillmentType already set for universalOrderId=${uoId}; skip overwrite (locked after first confirmation).`,
        )
      } else {
        try {
          await this.prisma.universalOrder.update({
            where: { id: uoId },
            data: { executionFulfillmentType: resolvedExecutionForConfirm },
          })
        } catch (err) {
          this.logger.warn(
            `[COD] executionFulfillmentType update failed universalOrderId=${uoId}: ${
              err instanceof Error ? err.message : String(err)
            }`,
          )
        }
      }
    }

    if (
      transitioningToConfirmed &&
      effectiveStatus === 'confirmed' &&
      codLifecycleResolved?.id &&
      resolvedExecutionForConfirm === 'FULFILLMENT_CENTER'
    ) {
      const storeFulfillment = await this.appSettings.getFulfillmentSettings(
        tenantIdCtx,
        codLifecycleResolved.channelIntegrationId ?? undefined,
      )
      const partnerId = storeFulfillment.fulfillmentCenterPartner?.trim()
      if (partnerId) {
        await this.fulfillmentCenterDispatch.dispatchAfterCodConfirm({
          universalOrderId: codLifecycleResolved.id,
          partnerId,
          actingUserId: input.updatedById,
          fulfillmentCenterConfirmationMode:
            storeFulfillment.fulfillmentCenterConfirmationMode,
          ctx: {
            tenantId: tenantIdCtx,
            channelIntegrationId: codLifecycleResolved.channelIntegrationId,
            shopDomain: normalized,
            shopifyOrderId: input.orderId,
            orderNumber: codLifecycleResolved.sourceOrderNumber,
          },
        })
      }
    }

    if (
      mergedDeliveryType === 'internal' &&
      input.orderId > 0 &&
      (mergedInternal === 'scheduled' || mergedInternal === 'out_for_delivery')
    ) {
      const resolved =
        codLifecycleResolved ??
        (await this.resolveUniversalOrderForCodLifecycle(
          input.orderId,
          normalized,
          tenantIdCtx,
        ).catch(() => null))
      if (resolved?.id) {
        await this.prisma.packPickOrder.updateMany({
          where: {
            universalOrderId: resolved.id,
            fulfillmentType: 'LIVRAISON_INTERNE',
            status: { in: ['ASSIGNED', 'OUT_FOR_DELIVERY'] },
          },
          data: {
            status: 'OUT_FOR_DELIVERY',
            pickedUpAt: new Date(),
            scheduledDeliveryAt: mergedInternal === 'scheduled' ? mergedScheduledDeliveryAt : null,
            deliveryNotes:
              mergedInternal === 'scheduled' && mergedScheduledDeliveryAt
                ? `Livraison planifiée - ${mergedScheduledDeliveryAt.toLocaleString('fr-FR')}`
                : null,
          },
        })
      }
    }

    if (effectiveStatus === 'confirmed') {
      this.logger.log(
        `[INV-LIFE][1] upsertCodConfirmation CONFIRMED (or effective=confirmed) shop=${normalized} orderId=${input.orderId} inputStatus=${status}`,
      )
    }

    if (
      (transitioningToConfirmed ||
        transitioningToCancelled ||
        transitioningToDisqualified ||
        transitioningToReturned) &&
      codLifecycleResolved?.id
    ) {
      this.logger.log(
        `[INV-LIFE][1] upsertCodConfirmation lifecycle hook CALLED shop=${normalized} orderId=${input.orderId} effectiveStatus=${effectiveStatus}`,
      )

      const lifecycleStatus =
        effectiveStatus === 'confirmed'
          ? 'ORDER_CONFIRMED'
          : effectiveStatus === 'cancelled' || effectiveStatus === 'disqualified'
            ? 'ORDER_CANCELLED'
            : 'ORDER_RETURNED'
      const cancellationNote =
        lifecycleStatus === 'ORDER_CANCELLED'
          ? effectiveStatus === 'disqualified'
            ? `Annulé automatiquement — commande disqualifiée le ${now.toLocaleDateString('fr-FR')}`
            : `Annulé automatiquement — commande COD annulée le ${now.toLocaleDateString('fr-FR')}`
          : null
      await this.orderLifecycle.safeOnOrderStatusChange(
        codLifecycleResolved.id,
        lifecycleStatus,
        codLifecycleResolved.tenantId ?? null,
        {
          actorUserId: input.updatedById,
          packPickCancellationNote: cancellationNote,
        },
      )
      if (lifecycleStatus === 'ORDER_CONFIRMED') {
        try {
          await this.hrEarnings.recordOrderEvent({
            tenantId: codLifecycleResolved.tenantId ?? tenantIdCtx,
            eventType: HrTaskEventType.ORDER_CONFIRMED,
            universalOrderId: codLifecycleResolved.id,
            actorUserId: input.updatedById,
          })
        } catch (err) {
          this.logger.warn(
            `[COD] hrEarnings.recordOrderEvent non bloquant order=${codLifecycleResolved.id}: ${
              err instanceof Error ? err.message : String(err)
            }`,
          )
        }
      }
    }

    const shipAfterUpsert =
      (transitioningToDelivered || transitioningToShippedCod) &&
      !transitioningToConfirmed &&
      !transitioningToCancelled &&
      !transitioningToReturned

    if (shipAfterUpsert && codLifecycleResolved?.id) {
      this.logger.log(
        `[INV-LIFE][1] upsertCodConfirmation ORDER_SHIPPED shop=${normalized} orderId=${input.orderId}`,
      )
      if (transitioningToDelivered) {
        await this.prisma.packPickOrder.updateMany({
          where: {
            universalOrderId: codLifecycleResolved.id,
            status: 'OUT_FOR_DELIVERY',
          },
          data: {
            status: 'DELIVERED',
            deliveredAt: now,
            deliveryNotes: input.notes?.trim() || null,
          },
        })
      }
      await this.orderLifecycle.safeOnOrderStatusChange(
        codLifecycleResolved.id,
        'ORDER_SHIPPED',
        codLifecycleResolved.tenantId ?? null,
      )
      try {
        await this.hrEarnings.recordOrderEvent({
          tenantId: codLifecycleResolved.tenantId ?? tenantIdCtx,
          eventType: transitioningToDelivered
            ? HrTaskEventType.ORDER_DELIVERED
            : HrTaskEventType.ORDER_SHIPPED,
          universalOrderId: codLifecycleResolved.id,
          actorUserId: input.updatedById,
        })
      } catch (err) {
        this.logger.warn(
          `[COD] hrEarnings.recordOrderEvent non bloquant order=${codLifecycleResolved.id}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        )
      }
    }

    if (
      transitioningToReturned &&
      codLifecycleResolved?.id
    ) {
      try {
        await this.hrEarnings.recordOrderEvent({
          tenantId: codLifecycleResolved.tenantId ?? tenantIdCtx,
          eventType: HrTaskEventType.RETURN_HANDLED,
          universalOrderId: codLifecycleResolved.id,
          actorUserId: input.updatedById,
        })
      } catch (err) {
        this.logger.warn(
          `[COD] RETURN_HANDLED non bloquant order=${codLifecycleResolved.id}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        )
      }
    }

    return {
      id: row.id,
      shopDomain: row.shopDomain,
      orderId: row.orderId,
      status: row.status as CodOrderConfirmation['status'],
      deliveryType: this.normalizeCodDeliveryType(row.deliveryType),
      internalDeliveryStatus:
        this.normalizeCodDeliveryType(row.deliveryType) === 'internal'
          ? this.normalizeInternalDeliveryStatus(row.internalDeliveryStatus)
          : null,
      customerName: row.customerName,
      customerPhone: row.customerPhone,
      secondaryPhone: row.secondaryPhone,
      addressLine2: row.addressLine2,
      notes: row.notes,
      purchaseReason: row.purchaseReason,
      deliveryAvailableFrom: row.deliveryAvailableFrom ?? null,
      deliveryAvailableTo: row.deliveryAvailableTo ?? null,
      deliveryAvailableNote: row.deliveryAvailableNote ?? null,
      scheduledDeliveryAt: this.safeDateToIso(row.scheduledDeliveryAt),
      calledAt: this.safeDateToIso(row.calledAt),
      scheduledCallAt: this.safeDateToIso(row.scheduledCallAt),
      confirmedAt: this.safeDateToIso(row.confirmedAt),
      updatedById: row.updatedById,
      updatedByName: row.updatedByName,
      callAttempts: row.callAttempts,
      callHistory: this.parseCodCallHistory(row.callHistory),
      statusHistory: this.parseCodStatusHistory(row.statusHistory),
      disqualifiedReasonSlug: row.disqualifiedReasonSlug ?? null,
      excludeFromCodConfirmationList: row.excludeFromCodConfirmationList,
      ...(confirmationUnmappedSkus.length > 0
        ? { unmappedSkus: confirmationUnmappedSkus }
        : {}),
      createdAt: this.safeDateToIsoRequired(row.createdAt),
      updatedAt: this.safeDateToIsoRequired(row.updatedAt),
    }
  }

  private static readonly COD_STATUS_FILTER_WHITELIST = new Set<string>([
    'all',
    'pending',
    'called',
    'callback_scheduled',
    'unreachable',
    'busy',
    'wrong_number',
    'other',
    'disqualified',
    'duplicate',
    'confirmed',
    'cancelled',
    'no_answer',
    'returned',
    'shipped',
  ])

  private prismaRowToConfLite(r: {
    orderId: string
    status: string
    deliveryType: string | null
    notes: string | null
    customerName: string | null
    customerPhone: string | null
    secondaryPhone: string | null
    addressLine2: string | null
    scheduledCallAt: unknown
    disqualifiedReasonSlug: string | null
  }): ConfLite {
    return {
      status: r.status,
      deliveryType: r.deliveryType,
      notes: r.notes,
      customerName: r.customerName,
      customerPhone: r.customerPhone,
      secondaryPhone: r.secondaryPhone,
      addressLine2: r.addressLine2,
      scheduledCallAt: this.parseDbDateTime(r.scheduledCallAt),
      disqualifiedReasonSlug: r.disqualifiedReasonSlug,
    }
  }

  /** Parses Shopify `X-Shopify-Shop-Api-Call-Limit` (`used/max`, e.g. `38/40`). */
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
  private async resolveCodDuplicateSourceOrderIds(args: {
    tenantId: string
    channelIntegrationId: string
    normalizedShop: string
    excludedOrderIds: string[]
    createdAtWhere: Prisma.DateTimeFilter
    financialStatuses: string[]
  }): Promise<string[]> {
    const windowStart = new Date(Date.now() - COD_DOUBLON_WINDOW_MS)
    const firstSeenAt: Prisma.DateTimeFilter = { gte: windowStart }
    if (args.createdAtWhere.gte != null) {
      const g =
        args.createdAtWhere.gte instanceof Date
          ? args.createdAtWhere.gte
          : new Date(args.createdAtWhere.gte)
      if (!Number.isNaN(g.getTime()) && g > windowStart) firstSeenAt.gte = g
    }
    if (args.createdAtWhere.lte != null) {
      firstSeenAt.lte = args.createdAtWhere.lte
    }

    const baseWhere: Prisma.UniversalOrderWhereInput = {
      tenantId: args.tenantId,
      channelIntegrationId: args.channelIntegrationId,
      status: { in: ['OPEN', 'CONFIRMED'] },
      financialStatus: { in: args.financialStatuses },
      ...(Object.keys(firstSeenAt).length > 0 ? { firstSeenAt } : {}),
      ...(args.excludedOrderIds.length > 0
        ? { sourceOrderId: { notIn: args.excludedOrderIds } }
        : {}),
    }

    const explicitDup = await this.prisma.codOrderConfirmation.findMany({
      where: codConfirmationScopedWhere(
        args.tenantId,
        args.normalizedShop,
        args.channelIntegrationId,
        { status: 'duplicate', excludeFromCodConfirmationList: false },
      ),
      select: { orderId: true },
    })
    const out = new Set(
      explicitDup.map((r) => r.orderId).filter((id) => /^\d+$/.test(id)),
    )

    const rows = await this.prisma.universalOrder.findMany({
      where: baseWhere,
      select: {
        sourceOrderId: true,
        sourceOrderNumber: true,
        customerEmail: true,
        customerName: true,
        customerPhone: true,
        financialStatus: true,
        fulfillmentStatus: true,
        currency: true,
        totalPrice: true,
        firstSeenAt: true,
        lineItems: true,
      },
    })
    if (rows.length === 0) return [...out]

    const orderIds = rows.map((r) => r.sourceOrderId)
    const confRows = await this.prisma.codOrderConfirmation.findMany({
      where: codConfirmationScopedWhere(
        args.tenantId,
        args.normalizedShop,
        args.channelIntegrationId,
        { orderId: { in: orderIds } },
      ),
      select: {
        orderId: true,
        status: true,
        deliveryType: true,
        notes: true,
        customerName: true,
        customerPhone: true,
        secondaryPhone: true,
        addressLine2: true,
        scheduledCallAt: true,
        disqualifiedReasonSlug: true,
      },
    })
    const confMap = new Map<string, ConfLite>()
    for (const r of confRows) confMap.set(r.orderId, this.prismaRowToConfLite(r))

    const candidates: CodTableShopifyOrder[] = rows.map((r) => {
      const id = Number.parseInt(r.sourceOrderId, 10)
      return {
        id: Number.isFinite(id) ? id : 0,
        name: r.sourceOrderNumber || `#${r.sourceOrderId}`,
        email: r.customerEmail,
        financial_status: r.financialStatus,
        fulfillment_status: r.fulfillmentStatus,
        total_price: String(r.totalPrice ?? 0),
        currency: r.currency || 'TND',
        created_at: r.firstSeenAt.toISOString(),
        customer: r.customerName ? { first_name: r.customerName, email: r.customerEmail } : null,
        shipping_address: r.customerPhone ? { phone: r.customerPhone } : null,
        billing_address: null,
        line_items: this.parseStoredLineItems(r.lineItems).map((li) => ({ title: li.title })),
      }
    })

    const flags = computeCodOrderDoublonFlags(candidates, confMap)
    for (const o of candidates) {
      if (flags.get(o.id)) out.add(String(o.id))
    }
    return [...out]
  }

  /**
   * Commandes manuelles / vitrine en attente de confirmation (pas encore d’UniversalOrder).
   */
  private async loadManualOrdersForCodTablePage(input: {
    normalized: string
    integration: { id: string; tenantId: string }
    createdMin?: string
    createdMax?: string
    codStatusRaw: string
    search: string
    financial: 'all' | 'pending' | 'authorized'
    paymentType: 'all' | 'cod' | 'prepaid'
    excludedOrderIds: string[]
    orderIdsForStatus?: string[]
  }): Promise<{
    orders: ShopifyOrder[]
    confExtras: Map<string, ConfLite>
    count: number
  }> {
    const rows = await this.listManualOrdersForCodTable(
      input.normalized,
      input.createdMin,
      input.createdMax,
    )
    if (rows.length === 0) {
      return { orders: [], confExtras: new Map(), count: 0 }
    }

    const promoted = await this.prisma.universalOrder.findMany({
      where: {
        channelIntegrationId: input.integration.id,
        tenantId: input.integration.tenantId,
      },
      select: { sourceOrderId: true },
    })
    const promotedAbs = new Set(promoted.map((p) => p.sourceOrderId))

    const orderIdStrs = rows
      .map((r) => String(r.syntheticOrderId))
      .filter((id) => isCodScopedOrderId(id))

    const confRows =
      orderIdStrs.length === 0
        ? []
        : await this.prisma.codOrderConfirmation.findMany({
            where: codConfirmationScopedWhere(
              input.integration.tenantId,
              input.normalized,
              input.integration.id,
              { orderId: { in: orderIdStrs } },
            ),
            select: {
              orderId: true,
              status: true,
              deliveryType: true,
              notes: true,
              customerName: true,
              customerPhone: true,
              secondaryPhone: true,
              addressLine2: true,
              scheduledCallAt: true,
              disqualifiedReasonSlug: true,
            },
          })
    const confByOrderId = new Map<string, ConfLite>()
    for (const r of confRows) {
      confByOrderId.set(r.orderId, this.prismaRowToConfLite(r))
    }

    const statusFilter =
      input.codStatusRaw !== 'all' && input.codStatusRaw !== 'duplicate'
        ? input.codStatusRaw
        : null

    const out: ShopifyOrder[] = []
    for (const row of rows) {
      const orderIdStr = String(row.syntheticOrderId)
      if (promotedAbs.has(String(Math.abs(row.syntheticOrderId)))) continue
      if (input.excludedOrderIds.includes(orderIdStr)) continue
      if (
        input.orderIdsForStatus?.length &&
        !input.orderIdsForStatus.includes(orderIdStr)
      ) {
        continue
      }

      const order = this.manualCodOrderToShopifyOrder(row)
      const conf = confByOrderId.get(orderIdStr)
      if (statusFilter && conf?.status !== statusFilter) continue
      if (input.codStatusRaw === 'duplicate') continue

      if (
        input.search &&
        !orderMatchesCodSearch(order as CodTableShopifyOrder, input.search, conf)
      ) {
        continue
      }
      if (!matchesFinancialFilter(order as CodTableShopifyOrder, input.financial)) {
        continue
      }
      if (input.paymentType === 'prepaid') continue
      if (input.paymentType === 'cod' && order.isCod === false) continue

      if (conf) {
        order.financial_status = conf.status
      }
      out.push(order)
    }

    return { orders: out, confExtras: confByOrderId, count: out.length }
  }

  async listCodOrdersTablePage(
    dto: ListCodOrdersTableDto,
    access: ShopAccessContext,
  ): Promise<{
    data: ShopifyOrder[]
    pagination: {
      total: number
      current_page: number
      per_page: number
      last_page: number
    }
    nextCursor: string | null
    hasMore: boolean
  }> {
    const t0 = Date.now()
    const normalized = this.normalizeShopDomain(dto.shopDomain)
    await this.getChannelIntegrationForCodApi(normalized, access)
    const integration = await this.resolveCodTableChannelIntegration(normalized, access)
    if (!integration) {
      return {
        data: [],
        pagination: { total: 0, current_page: 1, per_page: dto.per_page ?? 25, last_page: 1 },
        nextCursor: null,
        hasMore: false,
      }
    }

    const perPage = Math.min(100, Math.max(1, dto.per_page ?? 25))
    const page = Math.max(1, dto.page ?? 1)
    const search = (dto.search ?? '').trim()
    const codStatusRaw = (dto.cod_status ?? 'all').trim() || 'all'
    const financial = dto.financial ?? 'all'
    const createdMinRaw = dto.created_at_min?.trim()
    const createdMaxRaw = dto.created_at_max?.trim()
    const createdMinExplicit = createdMinRaw || undefined
    const createdMaxExplicit = createdMaxRaw || undefined

    if (createdMinExplicit && Number.isNaN(new Date(createdMinExplicit).getTime())) {
      throw new BadRequestException('Paramètre created_at_min invalide.')
    }
    if (createdMaxExplicit && Number.isNaN(new Date(createdMaxExplicit).getTime())) {
      throw new BadRequestException('Paramètre created_at_max invalide.')
    }
    if (!ShopifyService.COD_STATUS_FILTER_WHITELIST.has(codStatusRaw)) {
      throw new BadRequestException('Filtre statut COD inconnu.')
    }

    const mergeCursor = decodeCodTableMergeCursor(dto.cursor)

    const openOrderScanStatuses = codStatusRaw === 'all' || codStatusRaw === 'duplicate'
    const createdMin =
      !createdMinExplicit && !createdMaxExplicit && openOrderScanStatuses
        ? new Date(Date.now() - COD_OPEN_ORDER_SCAN_DEFAULT_LOOKBACK_MS).toISOString()
        : createdMinExplicit
    const createdMax = createdMaxExplicit

    const createdAtWhere: Prisma.DateTimeFilter = {}
    if (createdMin) createdAtWhere.gte = new Date(createdMin)
    if (createdMax) createdAtWhere.lte = new Date(createdMax)

    const excludedRows = await this.prisma.codOrderConfirmation.findMany({
      where: codConfirmationScopedWhere(integration.tenantId, normalized, integration.id, {
        excludeFromCodConfirmationList: true,
      }),
      select: { orderId: true },
    })
    const excludedOrderIds = excludedRows
      .map((r) => r.orderId)
      .filter((id) => isCodScopedOrderId(id))

    const paymentType = dto.payment_type ?? 'all'

    let orderIdsForStatus: string[] | undefined
    if (codStatusRaw !== 'all' && codStatusRaw !== 'duplicate') {
      const rows = await this.prisma.codOrderConfirmation.findMany({
        where: codConfirmationScopedWhere(integration.tenantId, normalized, integration.id, {
          status: codStatusRaw,
          excludeFromCodConfirmationList: false,
        }),
        select: { orderId: true },
      })
      orderIdsForStatus = filterCodScopedOrderIds(rows.map((r) => r.orderId))
      if (orderIdsForStatus.length === 0) {
        return {
          data: [],
          pagination: { total: 0, current_page: page, per_page: perPage, last_page: 1 },
          nextCursor: null,
          hasMore: false,
        }
      }
    }

    const financialStatuses =
      financial === 'pending'
        ? ['pending']
        : financial === 'authorized'
          ? ['authorized']
          : ['pending', 'authorized']

    let duplicateOrderIds: string[] | undefined
    if (codStatusRaw === 'duplicate') {
      duplicateOrderIds = await this.resolveCodDuplicateSourceOrderIds({
        tenantId: integration.tenantId,
        channelIntegrationId: integration.id,
        normalizedShop: normalized,
        excludedOrderIds,
        createdAtWhere,
        financialStatuses,
      })
      if (duplicateOrderIds.length === 0) {
        return {
          data: [],
          pagination: { total: 0, current_page: page, per_page: perPage, last_page: 1 },
          nextCursor: null,
          hasMore: false,
        }
      }
    }

    const codTableAnd: Prisma.UniversalOrderWhereInput[] = []
    if (search) {
      codTableAnd.push({
        OR: [
          { sourceOrderId: { contains: search, mode: Prisma.QueryMode.insensitive } },
          { sourceOrderNumber: { contains: search, mode: Prisma.QueryMode.insensitive } },
          { customerName: { contains: search, mode: Prisma.QueryMode.insensitive } },
          { customerPhone: { contains: search, mode: Prisma.QueryMode.insensitive } },
          { customerEmail: { contains: search, mode: Prisma.QueryMode.insensitive } },
          { paymentMethod: { contains: search, mode: Prisma.QueryMode.insensitive } },
        ],
      })
    }
    /** Externe confirmé puis remis transporteur : `handToCarrier` passe la commande en SHIPPED — on la garde visible ici jusqu’à livraison / API transporteur. */
    const carrierPipelineRows = await this.prisma.codOrderConfirmation.findMany({
      where: codConfirmationScopedWhere(integration.tenantId, normalized, integration.id, {
        status: 'confirmed',
        deliveryType: 'shipper',
        excludeFromCodConfirmationList: false,
      }),
      select: { orderId: true },
    })
    const carrierPipelineOrderIds = carrierPipelineRows
      .map((r) => r.orderId)
      .filter((id) => /^\d+$/.test(id)) // pipeline transporteur : IDs Shopify positifs uniquement

    const universalStatusWhere: Prisma.UniversalOrderWhereInput =
      carrierPipelineOrderIds.length > 0
        ? {
            OR: [
              { status: { in: ['OPEN', 'CONFIRMED'] } },
              {
                status: 'SHIPPED',
                sourceOrderId: { in: carrierPipelineOrderIds },
                executionFulfillmentType: 'LIVRAISON_EXTERNE',
              },
            ],
          }
        : { status: { in: ['OPEN', 'CONFIRMED'] } }

    const where: Prisma.UniversalOrderWhereInput = {
      tenantId: integration.tenantId,
      channelIntegrationId: integration.id,
      ...universalStatusWhere,
      financialStatus: { in: financialStatuses },
      ...(Object.keys(createdAtWhere).length > 0 ? { firstSeenAt: createdAtWhere } : {}),
      ...(excludedOrderIds.length > 0 ? { sourceOrderId: { notIn: excludedOrderIds } } : {}),
      ...(orderIdsForStatus?.length
        ? {
            sourceOrderId: {
              ...(excludedOrderIds.length > 0 ? { notIn: excludedOrderIds } : {}),
              in: orderIdsForStatus,
            },
          }
        : {}),
      ...(duplicateOrderIds?.length ? { sourceOrderId: { in: duplicateOrderIds } } : {}),
      ...(paymentType === 'cod' ? { isCod: true } : paymentType === 'prepaid' ? { isCod: false } : {}),
      ...(codTableAnd.length > 0 ? { AND: codTableAnd } : {}),
    }

    const manualPrefetch = await this.loadManualOrdersForCodTablePage({
      normalized,
      integration,
      createdMin,
      createdMax,
      codStatusRaw,
      search,
      financial,
      paymentType,
      excludedOrderIds,
      orderIdsForStatus,
    })

    const totalUniversal = await this.prisma.universalOrder.count({ where })
    const total = totalUniversal + manualPrefetch.count
    const lastPage = Math.max(1, Math.ceil(total / perPage))

    // Scan slim sur tout le jeu filtré (clés de tri uniquement) ; payloads lourds → page courante.
    const allUniversalSlim = await this.prisma.universalOrder.findMany({
      where,
      select: COD_TABLE_UO_MERGE_SELECT,
    })

    const allOrderIds = [
      ...allUniversalSlim.map((r) => r.sourceOrderId),
      ...manualPrefetch.orders.map((o) => String(o.id)),
    ]
    const confRows =
      allOrderIds.length === 0
        ? []
        : await this.prisma.codOrderConfirmation.findMany({
            where: codConfirmationScopedWhere(integration.tenantId, normalized, integration.id, {
              orderId: { in: allOrderIds },
            }),
            select: {
              orderId: true,
              status: true,
              deliveryType: true,
              notes: true,
              customerName: true,
              customerPhone: true,
              secondaryPhone: true,
              addressLine2: true,
              scheduledCallAt: true,
              disqualifiedReasonSlug: true,
            },
          })
    const confMap = new Map<string, ConfLite>()
    for (const r of confRows) confMap.set(r.orderId, this.prismaRowToConfLite(r))
    for (const [k, v] of manualPrefetch.confExtras) {
      if (!confMap.has(k)) confMap.set(k, v)
    }

    const parseLineItems = (json: unknown): ShopifyLineItem[] => {
      if (!Array.isArray(json)) return []
      const out: ShopifyLineItem[] = []
      for (let i = 0; i < json.length; i += 1) {
        const row = json[i]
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

    const universalOrdersForMerge: CodTableShopifyOrder[] = allUniversalSlim.map((r) => {
      const sourceOrderIdNum = Number.parseInt(r.sourceOrderId, 10)
      return {
        id: Number.isFinite(sourceOrderIdNum) ? sourceOrderIdNum : 0,
        name: '',
        financial_status: null,
        total_price: '0',
        currency: 'TND',
        created_at: r.firstSeenAt.toISOString(),
        line_items: [],
      }
    })

    const manualById = new Map(
      manualPrefetch.orders.map((o) => [o.id, o]),
    )
    const {
      pageOrders: mergedPage,
      nextCursor: nextMergeCursor,
      hasMore: mergedHasMore,
    } = paginateCodTableMergedOrders({
      manualOrders: manualPrefetch.orders,
      universalOrders: universalOrdersForMerge,
      confByOrderId: confMap,
      perPage,
      cursor: mergeCursor,
    })

    const pageUoSourceIds = [
      ...new Set(
        mergedPage.filter((o) => o.id > 0).map((o) => String(o.id)),
      ),
    ]
    type CodTableUniversalPageRow = Prisma.UniversalOrderGetPayload<{
      select: typeof COD_TABLE_UO_PAGE_SELECT
    }>
    const pageUniversalRows: CodTableUniversalPageRow[] =
      pageUoSourceIds.length === 0
        ? []
        : await this.prisma.universalOrder.findMany({
            where: {
              tenantId: integration.tenantId,
              channelIntegrationId: integration.id,
              sourceOrderId: { in: pageUoSourceIds },
            },
            select: COD_TABLE_UO_PAGE_SELECT,
          })
    const universalByOrderId = new Map(
      pageUniversalRows.map((r) => [r.sourceOrderId, r]),
    )

    const data = await Promise.all(
      mergedPage.map(async (o) => {
        if (o.id < 0) {
          return manualById.get(o.id) ?? o
        }
        const r = universalByOrderId.get(String(o.id))
        if (!r) return o
        const cod = confMap.get(r.sourceOrderId)
        const phone = r.customerPhone ?? cod?.customerPhone ?? null
        const risky = phone
          ? await this.crm.isCustomerRisky(integration.tenantId, phone)
          : false
        return {
          id: o.id,
          name: r.sourceOrderNumber || `#${r.sourceOrderId}`,
          email: r.customerEmail,
          created_at: r.firstSeenAt.toISOString(),
          updated_at: r.lastSeenAt.toISOString(),
          financial_status: r.financialStatus ?? cod?.status ?? null,
          fulfillment_status: r.fulfillmentStatus ?? null,
          erp_order_status: r.status,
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
            addressLine2: cod?.addressLine2,
          }),
          billing_address: null,
          line_items: parseLineItems(r.lineItems),
          utmSource: r.utmSource,
          utmMedium: r.utmMedium,
          utmCampaign: r.utmCampaign,
          paymentMethod: r.paymentMethod,
          isCod: r.isCod,
          blacklisted_customer: r.blacklistedCustomer === true,
          risky_customer: risky,
          fulfillmentConfigType: fulfillmentConfigTypeForApi(r),
          executionFulfillmentType: r.executionFulfillmentType ?? null,
          fulfillmentActiveModesSnapshot: r.fulfillmentActiveModesSnapshot ?? null,
          fulfillmentActiveModes: r.fulfillmentConfig?.fulfillmentActiveModes ?? [],
          warehouseId: r.warehouseId ?? null,
          warehouseName: r.warehouse?.name ?? null,
          warehouseUnresolvedSplit:
            r.status === 'CONFIRMED' &&
            r.warehouseId == null &&
            effectiveFulfillmentTypeFromOrder(r) === 'LIVRAISON_INTERNE',
        }
      }),
    )
    const doublonFlags = computeCodOrderDoublonFlags(
      data as CodTableShopifyOrder[],
      confMap,
    )
    const dataWithDoublon: ShopifyOrder[] = data.map((o) => ({
      ...o,
      is_doublon: doublonFlags.get(o.id) ?? false,
    })) as ShopifyOrder[]
    const nextCursor = encodeCodTableMergeCursor(nextMergeCursor)
    this.logger.log(`cod-orders-page DONE in ${Date.now() - t0}ms`)
    return {
      data: dataWithDoublon,
      pagination: {
        total,
        current_page: page,
        per_page: perPage,
        last_page: lastPage,
      },
      nextCursor,
      hasMore: mergedHasMore,
    }
  }

  /** Charge la commande universelle (ingestion canal si besoin) pour COD + hooks inventaire — tous types de canal. */
  private async resolveUniversalOrderForCodLifecycle(
    orderId: number,
    shopDomain: string,
    tenantId: string,
  ): Promise<CodUniversalOrderResolved | null> {
    const domainKey = this.normalizeCodIntegrationShopDomain(shopDomain)
    const shopifyDomainKey = this.normalizeShopDomain(shopDomain)
    const sourceOrderId = String(Math.abs(orderId))

    this.logger.log(
      `[RESOLVE] Looking for integration: ${JSON.stringify({
        tenantId,
        shopDomain,
        domainKey,
        shopifyDomainKey,
        orderId,
        sourceOrderId,
      })}`,
    )

    let integrationRow = await this.prisma.channelIntegration.findFirst({
      where: {
        tenantId,
        type: 'SHOPIFY',
        shopDomain: { equals: domainKey, mode: 'insensitive' },
      },
      select: {
        id: true,
        tenantId: true,
        accessToken: true,
        type: true,
        shopDomain: true,
      },
      orderBy: { createdAt: 'asc' },
    })

    if (!integrationRow && shopifyDomainKey !== domainKey) {
      integrationRow = await this.prisma.channelIntegration.findFirst({
        where: {
          tenantId,
          type: 'SHOPIFY',
          shopDomain: { equals: shopifyDomainKey, mode: 'insensitive' },
        },
        select: {
          id: true,
          tenantId: true,
          accessToken: true,
          type: true,
          shopDomain: true,
        },
        orderBy: { createdAt: 'asc' },
      })
    }

    if (!integrationRow) {
      integrationRow = await this.prisma.channelIntegration.findFirst({
        where: {
          tenantId,
          type: 'SHOPIFY',
          shopDomain: { contains: domainKey.replace('.myshopify.com', ''), mode: 'insensitive' },
        },
        select: {
          id: true,
          tenantId: true,
          accessToken: true,
          type: true,
          shopDomain: true,
        },
        orderBy: { createdAt: 'asc' },
      })
    }

    this.logger.log(
      `[RESOLVE] Integration found: ${integrationRow?.id ?? 'NOT FOUND'} shopDomain=${integrationRow?.shopDomain ?? 'n/a'}`,
    )

    if (!integrationRow) {
      this.logger.warn(
        `[INV-LIFE][2] ChannelIntegration introuvable tenant=${tenantId} shopDomain=${domainKey}`,
      )
      return null
    }

    const include = UNIVERSAL_ORDER_COD_LIFECYCLE_INCLUDE

    let order: CodUniversalOrderResolved | null = null
    try {
      order = await this.prisma.universalOrder.findUnique({
        where: {
          channelIntegrationId_sourceOrderId: {
            channelIntegrationId: integrationRow.id,
            sourceOrderId,
          },
        },
        include,
      })
    } catch (e) {
      if (!isPrismaMissingColumn(e)) throw e
      this.logger.warn(
        `[RESOLVE] UniversalOrder findUnique P2022 (FulfillmentConfig) — repli sans fulfillmentConfig: ${
          e instanceof Error ? e.message : String(e)
        }`,
      )
      order = (await this.prisma.universalOrder.findUnique({
        where: {
          channelIntegrationId_sourceOrderId: {
            channelIntegrationId: integrationRow.id,
            sourceOrderId,
          },
        },
        include: { channelIntegration: true },
      })) as CodUniversalOrderResolved | null
    }

    this.logger.log(
      `[RESOLVE] UniversalOrder found: ${order?.id ?? 'NOT FOUND'} sourceOrderId searched: ${sourceOrderId}`,
    )

    if (!order?.id) {
      this.logger.warn(
        `[INV-LIFE][2] UniversalOrder NOT_FOUND integration=${integrationRow.id} sourceOrderId=${sourceOrderId} → fetch canal`,
      )
    } else {
      this.logger.log(
        `[INV-LIFE][2] UniversalOrder FOUND id=${order.id} tenantId=${order.tenantId ?? 'null'} sourceOrderId=${sourceOrderId}`,
      )
    }

    const apiShopDomain = integrationRow.shopDomain?.trim() || domainKey

    if (!order?.id && integrationRow.accessToken?.trim()) {
      this.logger.log(
        `[RESOLVE] Attempting to fetch from channel=${integrationRow.type} shop=${apiShopDomain}`,
      )
      try {
        const adapter = this.channelService.resolveAdapter(integrationRow.type)
        const raw = await adapter.fetchOne(
          {
            id: integrationRow.id,
            tenantId: integrationRow.tenantId,
            type: integrationRow.type,
            shopDomain: apiShopDomain,
            accessToken: integrationRow.accessToken.trim(),
            webhookSecret: null,
          },
          sourceOrderId,
        )
        if (raw) {
          await this.channelService.ingestOrder(
            integrationRow.id,
            raw,
            integrationRow.type,
            integrationRow.tenantId,
          )
          try {
            order = await this.prisma.universalOrder.findUnique({
              where: {
                channelIntegrationId_sourceOrderId: {
                  channelIntegrationId: integrationRow.id,
                  sourceOrderId,
                },
              },
              include,
            })
          } catch (e) {
            if (!isPrismaMissingColumn(e)) throw e
            order = (await this.prisma.universalOrder.findUnique({
              where: {
                channelIntegrationId_sourceOrderId: {
                  channelIntegrationId: integrationRow.id,
                  sourceOrderId,
                },
              },
              include: { channelIntegration: true },
            })) as CodUniversalOrderResolved | null
          }
          if (order?.id) {
            this.logger.log(
              `[INV-LIFE][2] UniversalOrder FOUND after ingest id=${order.id} tenantId=${order.tenantId ?? 'null'}`,
            )
          }
        } else {
          this.logger.warn(
            `[INV-LIFE][2] fetchOne returned NULL channel=${integrationRow.type} sourceOrderId=${sourceOrderId} shop=${apiShopDomain}`,
          )
        }
      } catch (e) {
        this.logger.warn(
          `[INV-LIFE][2] fetchOne/ingest échec channel=${integrationRow.type}: ${
            e instanceof Error ? e.message : String(e)
          }`,
        )
      }
    }

    if (!order?.id) {
      this.logger.warn(
        `[INV-LIFE][2] UniversalOrder STILL_MISSING après ingest tentative sourceOrderId=${sourceOrderId}`,
      )
      return null
    }

    return order
  }

  private parseManualCodStoredLineItems(raw: unknown): Array<{
    title: string
    quantity: number
    sourceVariantId?: string
  }> {
    if (!Array.isArray(raw)) return []
    const out: Array<{ title: string; quantity: number; sourceVariantId?: string }> = []
    for (const row of raw) {
      if (!row || typeof row !== 'object') continue
      const o = row as Record<string, unknown>
      const title =
        typeof o.title === 'string' && o.title.trim() !== '' ? o.title.trim() : 'Article'
      const qRaw = o.quantity
      const quantity =
        typeof qRaw === 'number' && Number.isFinite(qRaw) ? Math.max(1, Math.trunc(qRaw)) : 1
      const sv =
        typeof o.sourceVariantId === 'string' && o.sourceVariantId.trim() !== ''
          ? o.sourceVariantId.trim()
          : ''
      const entry: { title: string; quantity: number; sourceVariantId?: string } = {
        title,
        quantity,
      }
      if (sv) entry.sourceVariantId = sv
      out.push(entry)
    }
    return out
  }

  /** Commande universelle canal MANUAL pour COD saisie (identifiants Shopify négatifs). */
  private async resolveUniversalOrderForManualCodLifecycle(
    normalizedShop: string,
    syntheticOrderId: number,
    tenantId: string,
  ): Promise<CodUniversalOrderResolved | null> {
    if (!Number.isFinite(syntheticOrderId) || syntheticOrderId >= 0) {
      this.logger.warn(`[INV-LIFE][manual] syntheticOrderId invalide: ${syntheticOrderId}`)
      return null
    }

    const manual = await this.prisma.manualCodOrder.findUnique({
      where: {
        shopDomain_syntheticOrderId: {
          shopDomain: normalizedShop,
          syntheticOrderId,
        },
      },
    })
    if (!manual) {
      this.logger.warn(
        `[INV-LIFE][manual] ManualCodOrder introuvable shop=${normalizedShop} synthetic=${syntheticOrderId}`,
      )
      return null
    }

    const integrationRow = await this.resolveManualChannelIntegrationForPromotion(
      tenantId,
      normalizedShop,
    )

    const fulfillmentConfig = await this.prisma.fulfillmentConfig.findFirst({
      where: {
        tenantId,
        OR: [{ channelIntegrationId: integrationRow.id }, { isDefault: true }],
      },
      orderBy: [{ channelIntegrationId: 'desc' }, { isDefault: 'desc' }],
      select: { id: true, fulfillmentActiveModes: true, type: true },
    })
    const resolvedConfigId = fulfillmentConfig?.id ?? null
    const fulfillmentModesSnapshot = fulfillmentConfig
      ? buildFulfillmentModesSnapshot(
          fulfillmentConfig.fulfillmentActiveModes,
          fulfillmentConfig.type,
        )
      : []

    const parsedLines = this.parseManualCodStoredLineItems(manual.lineItems)
    const lineItemsJson = parsedLines.map((li) => ({
      title: li.title,
      quantity: li.quantity,
      ...(li.sourceVariantId ? { sourceVariantId: li.sourceVariantId } : {}),
    }))
    const rawPayload = {
      line_items: parsedLines.map((li) => ({
        quantity: li.quantity,
        title: li.title,
        ...(li.sourceVariantId ? { variant_id: li.sourceVariantId } : {}),
      })),
    }

    const sourceOrderId = String(Math.abs(syntheticOrderId))
    const customerName =
      [manual.customerFirstName, manual.customerLastName]
        .map((s) => s?.trim())
        .filter(Boolean)
        .join(' ')
        .trim() || null

    const shippingAddress = {
      first_name: manual.customerFirstName?.trim() ?? null,
      last_name: manual.customerLastName?.trim() ?? null,
      phone: manual.phone?.trim() ?? null,
      address1: manual.address1?.trim() ?? null,
      city: manual.city?.trim() ?? null,
      zip: manual.zip?.trim() ?? null,
    }

    const mappingLines: NormalizedOrderLineItem[] = parsedLines.map((li) => ({
      channelType: 'MANUAL',
      sourceVariantId: li.sourceVariantId,
      name: li.title,
      quantity: li.quantity,
      price: null,
    }))
    await this.inventoryService.ensureChannelMappingsFromOrderLines(
      tenantId,
      'MANUAL',
      mappingLines,
      integrationRow.id,
    )

    const universalOrder = await this.prisma.universalOrder.upsert({
      where: {
        channelIntegrationId_sourceOrderId: {
          channelIntegrationId: integrationRow.id,
          sourceOrderId,
        },
      },
      create: {
        tenantId,
        channelIntegrationId: integrationRow.id,
        sourceOrderId,
        sourceOrderNumber: `#M${sourceOrderId}`,
        status: 'OPEN',
        fulfillmentStatus: 'unfulfilled',
        financialStatus: 'pending',
        customerName,
        customerPhone: manual.phone?.trim() ?? null,
        customerEmail: manual.email?.trim() ?? null,
        shippingAddress: shippingAddress as unknown as Prisma.InputJsonValue,
        totalPrice: Number(manual.totalPriceTnd),
        currency: manual.currency?.trim() || 'TND',
        lineItems: lineItemsJson as unknown as Prisma.InputJsonValue,
        paymentMethod: 'cod',
        isCod: true,
        fulfillmentConfigId: resolvedConfigId,
        fulfillmentActiveModesSnapshot: fulfillmentModesSnapshot,
        rawPayload: rawPayload as unknown as Prisma.InputJsonValue,
      },
      update: {
        sourceOrderNumber: `#M${sourceOrderId}`,
        customerName,
        customerPhone: manual.phone?.trim() ?? null,
        customerEmail: manual.email?.trim() ?? null,
        shippingAddress: shippingAddress as unknown as Prisma.InputJsonValue,
        totalPrice: Number(manual.totalPriceTnd),
        currency: manual.currency?.trim() || 'TND',
        lineItems: lineItemsJson as unknown as Prisma.InputJsonValue,
        rawPayload: rawPayload as unknown as Prisma.InputJsonValue,
        isCod: true,
      },
      include: UNIVERSAL_ORDER_COD_LIFECYCLE_INCLUDE,
    })

    this.logger.log(
      `[INV-LIFE][manual] UniversalOrder id=${universalOrder.id} sourceOrderId=${sourceOrderId} tenant=${tenantId}`,
    )

    return universalOrder
  }

  /** Entrepôts éligibles pour préparation (livraison interne) avant confirmation agent. */
  async codPreparationWarehouseOptions(input: {
    shopDomain: string
    orderId: number
    access: ShopAccessContext
  }): Promise<{ options: Array<{ warehouseId: string; name: string; sufficient: boolean }> }> {
    const normalized = this.normalizeShopDomain(input.shopDomain)
    const tenantIdCtx = this.requireTenant(input.access)
    if (input.orderId < 0) return { options: [] }
    const resolved = await this.resolveUniversalOrderForCodLifecycle(
      input.orderId,
      normalized,
      tenantIdCtx,
    )
    if (!resolved) {
      throw new NotFoundException('Commande introuvable pour ce magasin.')
    }
    return this.packPick.preparationWarehouseOptionsForUniversalOrder(
      tenantIdCtx,
      resolved.id,
      resolved.warehouseId,
    )
  }

  /**
   * Fixe l’entrepôt sur UniversalOrder (+ PackPick si présent) avant réservation stock.
   */
  private async applyCodInternalWarehouseChoice(
    tenantId: string,
    order: CodUniversalOrderResolved,
    warehouseIdInput?: string | null,
  ): Promise<CodUniversalOrderResolved> {
    const { options } = await this.packPick.preparationWarehouseOptionsForUniversalOrder(
      tenantId,
      order.id,
      order.warehouseId ?? warehouseIdInput,
    )
    if (options.length === 0) return order

    let chosen = warehouseIdInput?.trim() || order.warehouseId?.trim() || ''
    if (options.length === 1) {
      chosen = options[0]!.warehouseId
    } else if (!chosen || !options.some((o) => o.warehouseId === chosen)) {
      throw new BadRequestException(
        'Choisissez l’entrepôt de préparation avant de confirmer (plusieurs entrepôts disponibles).',
      )
    } else {
      const pick = options.find((o) => o.warehouseId === chosen)
      if (!pick?.sufficient && !pick?.fallback) {
        throw new BadRequestException(
          'Stock insuffisant dans l’entrepôt sélectionné pour toutes les lignes.',
        )
      }
    }

    await this.prisma.$transaction([
      this.prisma.universalOrder.update({
        where: { id: order.id },
        data: { warehouseId: chosen },
      }),
      this.prisma.packPickOrder.updateMany({
        where: { universalOrderId: order.id },
        data: { warehouseId: chosen },
      }),
    ])

    return { ...order, warehouseId: chosen }
  }

  /**
   * Même contrôle que lors du passage en « confirmé » (`InventoryService.checkStockAvailability`),
   * sans écriture — pour afficher un bloc stock dans la modale avant validation.
   */
  async previewCodConfirmationStock(input: {
    shopDomain: string
    orderId: number
    access: ShopAccessContext
    /** Same semantics as COD confirm — required when shipper + both externe and FC are active. */
    deliveryUiOption?: CodDeliveryUiOption | null
    /** Defaults to latest COD row when omitted. */
    deliveryType?: CodDeliveryType | null
  }): Promise<
    | {
        checked: false
        reason:
          | 'ORDER_NOT_FOUND'
          | 'FULFILLMENT_CENTER'
          | 'NEED_DELIVERY_UI_OPTION'
          | 'MANUAL_ORDER'
      }
    | { checked: true; ok: true }
    | {
        checked: true
        ok: false
        failures: Array<{
          sku?: string
          designation: string
          requested: number
          available: number
          reason?: 'INSUFFICIENT_STOCK'
          availableInBestWarehouse?: number
          warehouses?: Array<{ name: string; available: number }>
        }>
      }
  > {
    const normalized = this.normalizeShopDomain(input.shopDomain)
    const tenantIdCtx = this.requireTenant(input.access)
    const oid = input.orderId

    this.logger.log(
      `[PREVIEW] Starting stock preview orderId=${oid} shopDomain=${normalized} tenantId=${tenantIdCtx}`,
    )

    if (oid < 0) {
      this.logger.log(`[PREVIEW] Manual order (negative id) — skipping stock preview`)
      return { checked: false, reason: 'MANUAL_ORDER' }
    }

    try {
      const [channelApi, codLifecycleResolved] = await Promise.all([
        this.getChannelIntegrationForCodApi(normalized, input.access),
        oid > 0
          ? this.resolveUniversalOrderForCodLifecycle(oid, normalized, tenantIdCtx)
          : Promise.resolve(null),
      ])
      const previewChannelId = this.channelIntegrationIdForCod(channelApi)

      if (!codLifecycleResolved) {
        return { checked: false, reason: 'ORDER_NOT_FOUND' }
      }

      const fcRow = codLifecycleResolved.fulfillmentConfig

      const modes = this.codOrderFulfillmentModes(codLifecycleResolved)
      const modesForResolve = modes.map(String)

      /**
       * Précontrôle à l’ouverture de la modale COD : quand le client demande explicitement
       * `deliveryType=internal`, on contrôle l’inventaire directement (sans `resolveExecutionFulfillmentType`).
       * Sinon un chemin FC / une erreur de resolve pouvait renvoyer `FULFILLMENT_CENTER` ou une erreur
       * et laisser « Interne » actif jusqu’au clic sur Valider.
       */
      if (input.deliveryType === 'internal') {
        if (!modes.includes('LIVRAISON_INTERNE')) {
          return {
            checked: true,
            ok: false,
            failures: [
              {
                designation:
                  'Livraison interne indisponible : la configuration fulfillment de cette commande ne prévoit pas le mode interne.',
                requested: 1,
                available: 0,
              },
            ],
          }
        }
        const stockInternal = await this.inventoryService.checkStockAvailability(
          codLifecycleResolved,
          tenantIdCtx,
        )
        if (stockInternal.ok) {
          return { checked: true, ok: true }
        }
        return {
          checked: true,
          ok: false,
          failures: stockInternal.failures.map((f) => ({
            ...(f.sku ? { sku: f.sku } : {}),
            designation: f.designation,
            requested: f.requested,
            available: f.available,
            reason: f.reason ?? 'INSUFFICIENT_STOCK',
            ...(f.availableInBestWarehouse != null
              ? { availableInBestWarehouse: f.availableInBestWarehouse }
              : {}),
            ...(f.warehouses?.length ? { warehouses: f.warehouses } : {}),
          })),
        }
      }

      const codPreviewRow = await findCodOrderConfirmation(
        this.prisma,
        this.codKey(tenantIdCtx, normalized, String(oid), previewChannelId),
      )
      const fromDb = this.normalizeCodDeliveryType(codPreviewRow?.deliveryType ?? null)

      const effectiveDeliveryType: CodDeliveryType | null =
        input.deliveryType !== undefined && input.deliveryType !== null
          ? input.deliveryType
          : fromDb

      let codForResolve: { type: CodDeliveryType; ui: CodDeliveryUiOption | null }
      if (effectiveDeliveryType != null) {
        codForResolve = {
          type: effectiveDeliveryType,
          ui: input.deliveryUiOption ?? null,
        }
      } else {
        const inferred = inferPreviewCodDeliveryWhenUnset({
          modes,
          deliveryUiOption: input.deliveryUiOption ?? null,
        })
        if (inferred.kind === 'NEED_DELIVERY_UI_OPTION') {
          return { checked: false, reason: 'NEED_DELIVERY_UI_OPTION' }
        }
        if (inferred.kind === 'FULFILLMENT_CENTER_ONLY') {
          return { checked: false, reason: 'FULFILLMENT_CENTER' }
        }
        if (inferred.kind === 'DEFERRED_TO_PACK_PICK') {
          if (!modes.includes('LIVRAISON_INTERNE')) {
            return { checked: false, reason: 'FULFILLMENT_CENTER' }
          }
          const stockDeferred = await this.inventoryService.checkStockAvailability(
            codLifecycleResolved,
            tenantIdCtx,
          )
          if (stockDeferred.ok) {
            return { checked: true, ok: true }
          }
          return {
            checked: true,
            ok: false,
            failures: stockDeferred.failures.map((f) => ({
              ...(f.sku ? { sku: f.sku } : {}),
              designation: f.designation,
              requested: f.requested,
              available: f.available,
              reason: f.reason ?? 'INSUFFICIENT_STOCK',
              ...(f.availableInBestWarehouse != null
                ? { availableInBestWarehouse: f.availableInBestWarehouse }
                : {}),
              ...(f.warehouses?.length ? { warehouses: f.warehouses } : {}),
            })),
          }
        }
        codForResolve = {
          type: inferred.codDeliveryType,
          ui: inferred.deliveryUiOption,
        }
      }

      const resolvedExecution = resolveExecutionFulfillmentType({
        fulfillmentActiveModes: modesForResolve,
        configType: fcRow?.type ?? null,
        codDeliveryType: codForResolve.type,
        deliveryUiOption: codForResolve.ui,
      })

      if (resolvedExecution === 'FULFILLMENT_CENTER') {
        return { checked: false, reason: 'FULFILLMENT_CENTER' }
      }

      const stock = await this.inventoryService.checkStockAvailability(codLifecycleResolved, tenantIdCtx)

      if (stock.ok) {
        return { checked: true, ok: true }
      }
      return {
        checked: true,
        ok: false,
        failures: stock.failures.map((f) => ({
          ...(f.sku ? { sku: f.sku } : {}),
          designation: f.designation,
          requested: f.requested,
          available: f.available,
          reason: f.reason ?? 'INSUFFICIENT_STOCK',
          ...(f.availableInBestWarehouse != null
            ? { availableInBestWarehouse: f.availableInBestWarehouse }
            : {}),
          ...(f.warehouses?.length ? { warehouses: f.warehouses } : {}),
        })),
      }
    } catch (e) {
      if (isBadRequestWithCodCode(e, COD_FULFILLMENT_ERROR_CODES.DELIVERY_UI_OPTION_REQUIRED)) {
        return { checked: false, reason: 'NEED_DELIVERY_UI_OPTION' }
      }
      if (e instanceof BadRequestException) {
        this.logger.warn(
          `[COD] previewCodConfirmationStock BadRequest shop=${normalized} orderId=${oid}: ${e.message}`,
        )
        return { checked: false, reason: 'ORDER_NOT_FOUND' }
      }
      this.logger.warn(
        `[COD] previewCodConfirmationStock failed shop=${normalized} orderId=${oid}: ${
          e instanceof Error ? e.message : String(e)
        }`,
      )
      return { checked: false, reason: 'ORDER_NOT_FOUND' }
    }
  }
}
