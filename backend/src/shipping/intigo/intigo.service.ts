import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common'
import { OrderStatus, type CarrierAccount, type Order } from '@prisma/client'
import { carrierAddressLine, INTIGO_COURIER_NOTE_MAX } from '@afterlead/shared'
import { courierRemark } from '../../orders/scheduled-delivery'

import { CredentialsCryptoService } from '../../apps/core/credentials-crypto'
import { apiMessage } from '../../common/api-text'
import { scopeJobTenants } from '../../common/jobs-scope'
import { storedReason } from '../../common/stored-reason'
import { CarrierStageMappingService } from '../../fulfillment/carrier-stage-mapping.service'
import { OrderTransitionService } from '../../orders/order-transition.service'
import { PrismaService } from '../../prisma/prisma.service'
import { orderCod } from '../cod-amount'
import { DEFAULT_BASE_DELIVERY_FEE } from '../shipping-cost.logic'
import { ShippingCostService } from '../shipping-cost.service'
import { ShippingTariffService } from '../shipping-tariff.service'
import { IntigoClient, type IntigoFetch } from './intigo-client'
import {
  intigoBaseUrl,
  mergeIntigoSettingsJson,
  parseIntigoSettings,
  pickupIndexForWarehouse,
  type IntigoEnvironment,
  type IntigoSettings,
} from './intigo-settings'
import { mapIntigoStatus } from './intigo-status-map'
import { intigoCidForOrder, intigoExchangeRawStatus } from './intigo-cid'
import { matchCityToGovernorate } from './intigo-regions'
import {
  pickupSummaryLine,
  resolveIntigoCityId,
  resolvePickupAddressSource,
} from './intigo-pickup-sync'
import {
  IntigoApiError,
  intigoPickupAddressLabel,
  normalizeTnPhone8,
  type IntigoParcelByName,
  type IntigoPickupAddress,
  type IntigoSource,
} from './intigo.types'
import { moneyAmountText } from '../../common/money-text'
import {
  isAfterLeadTracking,
  withBalanceInsufficient,
  withCredentialsStatus,
} from '../carrier-tracking'
// withCredentialsStatus also used on connect / testAccountKey

export type IntigoPickupSyncRow = {
  warehouseId: string
  warehouseName: string
  isDefault: boolean
  source: 'warehouse' | 'company' | 'none'
  street: string | null
  city: string | null
  governorate: string | null
  summary: string | null
  status: 'synced' | 'needs_city' | 'needs_address' | 'error'
  intigoPickupIndex: number | null
  intigoPickupId: number | null
  intigoCityId: number | null
  /** Intigo pickup address label (street / city), shown next to the warehouse. */
  intigoLabel: string | null
  error?: string
}

export const INTIGO_KEY = 'intigo'
const INTIGO_PLATFORM = 'afterlead'
const APP_VERSION = process.env.APP_VERSION ?? '0.1.0'
/** Plafond COD Intigo sans autorisation explicite (DT). */
export const INTIGO_COD_SOFT_CAP = 1000

export type IntigoCreateOutcome =
  | { ok: true; trackingNumber: string; districtFallback: string | null }
  | { ok: false; error: string; messageCode?: string; messageParams?: Record<string, string | number> }

type OrderForParcel = Pick<
  Order,
  | 'id'
  | 'tenantId'
  | 'externalNumber'
  | 'customerName'
  | 'customerPhone'
  | 'customerPhone2'
  | 'customerEmail'
  | 'shippingAddress'
  | 'shippingCity'
  | 'shippingGov'
  | 'deliveryNote'
  | 'deliveryNotBefore'
  | 'packageOpen'
  | 'total'
  | 'shippingFee'
  | 'isCod'
  | 'lines'
  | 'warehouseId'
  | 'connectionId'
  | 'exchangeOfOrderId'
  | 'shipmentLastError'
  | 'trackingNumber'
>

const ACTIVE_POLL_STATUSES: OrderStatus[] = [
  OrderStatus.PACKING,
  OrderStatus.READY_TO_SHIP,
  OrderStatus.AT_FULFILLMENT,
  OrderStatus.SHIPPED,
  OrderStatus.OUT_FOR_DELIVERY,
  OrderStatus.DELIVERY_FAILED,
  OrderStatus.RETURN_IN_TRANSIT,
]

@Injectable()
export class IntigoService {
  private readonly logger = new Logger(IntigoService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CredentialsCryptoService,
    private readonly transitions: OrderTransitionService,
    private readonly stageMappings: CarrierStageMappingService,
    private readonly shippingCosts: ShippingCostService,
    private readonly tariffs: ShippingTariffService,
  ) {}

  client(apiKey: string, fetchImpl?: IntigoFetch, environment: IntigoEnvironment = 'production') {
    return new IntigoClient(apiKey, fetchImpl, undefined, intigoBaseUrl(environment))
  }

  clientFor(
    account: Pick<CarrierAccount, 'credentialsEnc' | 'settingsJson'>,
    fetchImpl?: IntigoFetch,
  ) {
    const env = this.settingsOf(account).environment
    return new IntigoClient(this.apiKeyOf(account), fetchImpl, undefined, intigoBaseUrl(env))
  }

  apiKeyOf(account: Pick<CarrierAccount, 'credentialsEnc'>): string {
    if (!account.credentialsEnc) return ''
    try {
      const creds = this.crypto.decryptJson(account.credentialsEnc)
      const key = (creds as { apiKey?: unknown }).apiKey
      if (typeof key === 'string' && key) return key
    } catch {
      /* ancien format texte brut ci-dessous */
    }
    try {
      return this.crypto.decryptUtf8(account.credentialsEnc)
    } catch {
      return ''
    }
  }

  settingsOf(account: Pick<CarrierAccount, 'settingsJson'>): IntigoSettings {
    return parseIntigoSettings(account.settingsJson)
  }

  async requireAccount(tenantId: string, accountId: string): Promise<CarrierAccount> {
    const account = await this.prisma.carrierAccount.findFirst({
      where: { id: accountId, tenantId, carrierKey: INTIGO_KEY },
    })
    if (!account) throw new NotFoundException(apiMessage('shipping.intigoAccountNotFound'))
    return account
  }

  async findAccount(tenantId: string): Promise<CarrierAccount | null> {
    return this.prisma.carrierAccount.findFirst({
      where: { tenantId, carrierKey: INTIGO_KEY },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    })
  }

  // ————————————————— Connexion —————————————————

  /** Test de clé : GET /api/v3/pickup-addresses/ (lecture seule). */
  async testKey(apiKey: string, opts?: { environment?: IntigoEnvironment; fetchImpl?: IntigoFetch }) {
    const key = apiKey.trim()
    if (key.length < 8) throw new BadRequestException(apiMessage('shipping.intigoApiKeyRequired'))
    try {
      const pickups = await this.client(key, opts?.fetchImpl, opts?.environment ?? 'production').listPickupAddresses()
      return { ok: true as const, pickups }
    } catch (err) {
      this.rethrowIntigoHttp(err)
    }
  }

  /** Test the stored key of an Intigo account and persist credentialsStatus. */
  async testAccountKey(tenantId: string, accountId: string, fetchImpl?: IntigoFetch) {
    const account = await this.requireAccount(tenantId, accountId)
    const key = this.apiKeyOf(account)
    if (key.length < 8) throw new BadRequestException(apiMessage('shipping.intigoApiKeyRequired'))
    const env = this.settingsOf(account).environment
    try {
      const pickups = await this.client(key, fetchImpl, env).listPickupAddresses()
      await this.markCredentialsOk(account.id)
      return { ok: true as const, pickups, credentialsStatus: 'ok' as const }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      await this.markCredentialsRefused(account.id, msg)
      this.rethrowIntigoHttp(err)
    }
  }

  /** Map IntigoApiError → BadRequestException with messageCode (FR/EN/AR in the app). */
  private rethrowIntigoHttp(err: unknown): never {
    if (err instanceof IntigoApiError && err.messageCode) {
      throw new BadRequestException({
        message: err.message,
        messageCode: err.messageCode,
        ...(err.messageParams ? { messageParams: err.messageParams } : {}),
      })
    }
    throw err
  }

  /**
   * Connecte (ou reconnecte) Intigo : la clé est testée puis stockée
   * chiffrée dans un CarrierAccount dédié.
   */
  async connect(args: {
    tenantId: string
    apiKey: string
    name?: string
    environment?: IntigoEnvironment
    fetchImpl?: IntigoFetch
  }) {
    const environment = args.environment === 'staging' ? 'staging' : 'production'
    // Never create / update an Intigo account without a key that just tested OK.
    const { pickups } = await this.testKey(args.apiKey, {
      environment,
      fetchImpl: args.fetchImpl,
    })
    const key = args.apiKey.trim()
    if (key.length < 8) throw new BadRequestException(apiMessage('shipping.intigoApiKeyRequired'))
    const credentialsEnc = this.crypto.encryptJson({ apiKey: key })
    const apiKeyLast4 = key.slice(-4)
    const existing = await this.findAccount(args.tenantId)
    let account: CarrierAccount
    if (existing) {
      const prev = this.settingsOf(existing)
      account = await this.prisma.carrierAccount.update({
        where: { id: existing.id },
        data: {
          credentialsEnc,
          active: true,
          settingsJson: withCredentialsStatus(
            mergeIntigoSettingsJson(existing.settingsJson, { ...prev, environment, apiKeyLast4 }),
            { status: 'ok' },
          ) as object,
        },
      })
      await this.tariffs.ensureTariff(args.tenantId, { carrierAccountId: account.id })
    } else {
      const count = await this.prisma.carrierAccount.count({ where: { tenantId: args.tenantId } })
      account = await this.prisma.carrierAccount.create({
        data: {
          tenantId: args.tenantId,
          carrierKey: INTIGO_KEY,
          name: args.name?.trim() || 'Intigo',
          credentialsEnc,
          isDefault: count === 0,
          defaultDeliveryFee: DEFAULT_BASE_DELIVERY_FEE,
          settingsJson: withCredentialsStatus(
            { ...parseIntigoSettings({ environment, apiKeyLast4 }) },
            { status: 'ok' },
          ) as object,
        },
      })
      // Grille initiale : base 7.000 TND, 2 relances gratuites (défaut Intigo).
      await this.tariffs.ensureTariff(args.tenantId, { carrierAccountId: account.id })
    }
    // Régions then warehouse pickups (address → Intigo city_id).
    try {
      await this.syncRegions(account.id, { neighborhoods: false, fetchImpl: args.fetchImpl })
    } catch (err) {
      this.logger.warn(`Intigo régions (connexion): ${err instanceof Error ? err.message : err}`)
    }
    try {
      await this.syncWarehousePickups(args.tenantId, account.id, { fetchImpl: args.fetchImpl })
    } catch (err) {
      this.logger.warn(`Intigo pickups (connexion): ${err instanceof Error ? err.message : err}`)
    }
    return { account, pickups }
  }

  /**
   * Create/update Intigo pickup addresses from warehouse (or company) addresses.
   * Maps gouvernorat → Intigo city_id; stores pickup index + id on the warehouse map.
   */
  async syncWarehousePickups(
    tenantId: string,
    accountId: string,
    opts?: {
      fetchImpl?: IntigoFetch
      /** Force Intigo city_id for one warehouse when auto-map failed. */
      cityOverrides?: Record<string, number>
    },
  ): Promise<{ items: IntigoPickupSyncRow[]; settings: IntigoSettings }> {
    const account = await this.requireAccount(tenantId, accountId)
    if (!this.apiKeyOf(account)) {
      throw new BadRequestException(apiMessage('shipping.intigoApiKeyRequired'))
    }
    let settings = this.settingsOf(account)
    if (opts?.cityOverrides) {
      settings = {
        ...settings,
        pickupCityOverrideByWarehouse: {
          ...settings.pickupCityOverrideByWarehouse,
          ...opts.cityOverrides,
        },
      }
    }

    const [warehouses, company, cityRegions] = await Promise.all([
      this.prisma.warehouse.findMany({
        where: { tenantId, archivedAt: null, active: true },
        orderBy: [{ isDefault: 'desc' }, { priority: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
          isDefault: true,
          address: true,
          city: true,
          governorate: true,
        },
      }),
      this.prisma.tenantCompany.findUnique({
        where: { tenantId },
        select: { address: true, city: true, governorate: true },
      }),
      this.prisma.carrierRegion.findMany({
        where: { carrierKey: INTIGO_KEY, level: 'city' },
        select: {
          externalId: true,
          name: true,
          matchedGov: true,
          matchKind: true,
          parentExternalId: true,
        },
      }),
    ])

    const client = this.clientFor(account, opts?.fetchImpl)
    const existing: IntigoPickupAddress[] = await client.listPickupAddresses()
    const pickupByWarehouse = { ...settings.pickupByWarehouse }
    const pickupIdByWarehouse = { ...settings.pickupIdByWarehouse }
    const pickupLabelByWarehouse = { ...settings.pickupLabelByWarehouse }
    const items: IntigoPickupSyncRow[] = []

    const rowBase = (
      wh: (typeof warehouses)[number],
      extra: Partial<IntigoPickupSyncRow> & Pick<IntigoPickupSyncRow, 'status'>,
    ): IntigoPickupSyncRow => ({
      warehouseId: wh.id,
      warehouseName: wh.name,
      isDefault: wh.isDefault,
      source: 'none',
      street: null,
      city: null,
      governorate: null,
      summary: null,
      intigoPickupIndex: pickupByWarehouse[wh.id] ?? null,
      intigoPickupId: pickupIdByWarehouse[wh.id] ?? null,
      intigoCityId: settings.pickupCityOverrideByWarehouse[wh.id] ?? null,
      intigoLabel: pickupLabelByWarehouse[wh.id] ?? null,
      ...extra,
    })

    for (const wh of warehouses) {
      const resolved = resolvePickupAddressSource({ warehouse: wh, company })
      if (!resolved) {
        items.push(rowBase(wh, { status: 'needs_address' }))
        continue
      }

      const mapped = resolveIntigoCityId({
        governorate: resolved.governorate,
        city: resolved.city,
        overrideCityId: settings.pickupCityOverrideByWarehouse[wh.id] ?? null,
        cityRegions,
      })
      if (mapped.cityId == null) {
        items.push(
          rowBase(wh, {
            source: resolved.source,
            street: resolved.street,
            city: resolved.city,
            governorate: resolved.governorate,
            summary: pickupSummaryLine(resolved),
            status: 'needs_city',
            intigoCityId: null,
          }),
        )
        continue
      }

      try {
        // Never create an Intigo pickup address automatically: a street-text mismatch
        // used to create a new address without GPS, and Intigo refuses every parcel
        // whose pickup has no GPS. Link an EXISTING address that has GPS.
        const pickup = this.choosePickupAddress(existing, {
          savedId: pickupIdByWarehouse[wh.id],
          savedIndex: pickupByWarehouse[wh.id],
          street: resolved.street,
        })
        if (!pickup) {
          delete pickupByWarehouse[wh.id]
          delete pickupIdByWarehouse[wh.id]
          delete pickupLabelByWarehouse[wh.id]
          throw new Error(apiMessage('shipping.intigoPickupNoGps', { warehouse: wh.name }).message)
        }
        const index = pickup.index
        if (index == null || !Number.isFinite(index)) {
          throw new Error(apiMessage('shipping.intigoPickupNotConfigured', { warehouse: wh.name }).message)
        }
        const label = intigoPickupAddressLabel(pickup)
        pickupByWarehouse[wh.id] = index
        pickupIdByWarehouse[wh.id] = pickup.id
        if (label) pickupLabelByWarehouse[wh.id] = label
        else delete pickupLabelByWarehouse[wh.id]
        items.push(
          rowBase(wh, {
            source: resolved.source,
            street: resolved.street,
            city: resolved.city,
            governorate: resolved.governorate,
            summary: pickupSummaryLine(resolved),
            status: 'synced',
            intigoPickupIndex: index,
            intigoPickupId: pickup.id,
            intigoCityId: mapped.cityId,
            intigoLabel: label,
          }),
        )
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        this.logger.warn(`Intigo pickup sync ${wh.id}: ${msg}`)
        items.push(
          rowBase(wh, {
            source: resolved.source,
            street: resolved.street,
            city: resolved.city,
            governorate: resolved.governorate,
            summary: pickupSummaryLine(resolved),
            status: pickupByWarehouse[wh.id] != null ? 'synced' : 'error',
            intigoCityId: mapped.cityId,
            error: pickupByWarehouse[wh.id] != null ? undefined : msg,
          }),
        )
      }
    }

    const parsed = await this.writeAccountSettings(account.id, (current) => ({
      ...current,
      pickupByWarehouse,
      pickupIdByWarehouse,
      pickupLabelByWarehouse,
      pickupCityOverrideByWarehouse: {
        ...current.pickupCityOverrideByWarehouse,
        ...settings.pickupCityOverrideByWarehouse,
      },
    }))
    return { items, settings: parsed }
  }

  /**
   * Pick the Intigo pickup address for a warehouse from GET /v3/pickup-addresses/.
   * Only addresses with GPS are usable (Intigo refuses parcels otherwise).
   * Order: saved id → saved index → same street (accent/punctuation-insensitive)
   * → the lowest index with GPS (Intigo's first address is normally the primary one).
   */
  private choosePickupAddress(
    existing: IntigoPickupAddress[],
    args: { savedId?: number; savedIndex?: number; street: string },
  ): IntigoPickupAddress | null {
    const usable = existing.filter((p) => p.has_gps && p.index != null && Number.isFinite(p.index))
    if (!usable.length) return null
    if (args.savedId != null) {
      const byId = usable.find((p) => p.id === args.savedId)
      if (byId) return byId
    }
    if (args.savedIndex != null) {
      const byIndex = usable.find((p) => p.index === args.savedIndex)
      if (byIndex) return byIndex
    }
    const street = normalizePickupStreet(args.street)
    if (street) {
      const byStreet = usable.find((p) => {
        const other = normalizePickupStreet(p.street_address ?? '')
        return Boolean(other) && (other === street || other.includes(street) || street.includes(other))
      })
      if (byStreet) return byStreet
    }
    return [...usable].sort((a, b) => (a.index as number) - (b.index as number))[0] ?? null
  }

  private async writeAccountSettings(
    accountId: string,
    patch: (current: IntigoSettings) => IntigoSettings,
  ): Promise<IntigoSettings> {
    const account = await this.prisma.carrierAccount.findUnique({ where: { id: accountId } })
    if (!account) throw new NotFoundException(apiMessage('shipping.intigoAccountNotFound'))
    const parsed = parseIntigoSettings(patch(this.settingsOf(account)))
    await this.prisma.carrierAccount.update({
      where: { id: accountId },
      data: { settingsJson: mergeIntigoSettingsJson(account.settingsJson, parsed) as object },
    })
    return parsed
  }

  /** Status-only (no Intigo writes) — for the settings UI. */
  async describePickupSync(tenantId: string, accountId: string): Promise<IntigoPickupSyncRow[]> {
    const account = await this.requireAccount(tenantId, accountId)
    const settings = this.settingsOf(account)
    const [warehouses, company, cityRegions] = await Promise.all([
      this.prisma.warehouse.findMany({
        where: { tenantId, archivedAt: null, active: true },
        orderBy: [{ isDefault: 'desc' }, { priority: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
          isDefault: true,
          address: true,
          city: true,
          governorate: true,
        },
      }),
      this.prisma.tenantCompany.findUnique({
        where: { tenantId },
        select: { address: true, city: true, governorate: true },
      }),
      this.prisma.carrierRegion.findMany({
        where: { carrierKey: INTIGO_KEY, level: 'city' },
        select: {
          externalId: true,
          name: true,
          matchedGov: true,
          matchKind: true,
          parentExternalId: true,
        },
      }),
    ])

    return warehouses.map((wh) => {
      const resolved = resolvePickupAddressSource({ warehouse: wh, company })
      const index = pickupIndexForWarehouse(settings, wh.id)
      const label = settings.pickupLabelByWarehouse[wh.id] ?? null
      if (!resolved) {
        return {
          warehouseId: wh.id,
          warehouseName: wh.name,
          isDefault: wh.isDefault,
          source: 'none' as const,
          street: null,
          city: null,
          governorate: null,
          summary: null,
          status: index != null ? ('synced' as const) : ('needs_address' as const),
          intigoPickupIndex: index,
          intigoPickupId: settings.pickupIdByWarehouse[wh.id] ?? null,
          intigoCityId: settings.pickupCityOverrideByWarehouse[wh.id] ?? null,
          intigoLabel: label,
        }
      }
      const mapped = resolveIntigoCityId({
        governorate: resolved.governorate,
        city: resolved.city,
        overrideCityId: settings.pickupCityOverrideByWarehouse[wh.id] ?? null,
        cityRegions,
      })
      const synced = index != null
      return {
        warehouseId: wh.id,
        warehouseName: wh.name,
        isDefault: wh.isDefault,
        source: resolved.source,
        street: resolved.street,
        city: resolved.city,
        governorate: resolved.governorate,
        summary: pickupSummaryLine(resolved),
        status: synced
          ? ('synced' as const)
          : mapped.cityId == null
            ? ('needs_city' as const)
            : ('error' as const),
        intigoPickupIndex: index,
        intigoPickupId: settings.pickupIdByWarehouse[wh.id] ?? null,
        intigoCityId: mapped.cityId,
        intigoLabel: label,
      }
    })
  }

  /** Fire-and-forget sync when warehouse/company address changes (vea/test or any connected tenant). */
  schedulePickupSync(tenantId: string): void {
    void this.findAccount(tenantId)
      .then(async (account) => {
        if (!account || !this.apiKeyOf(account)) return
        await this.syncWarehousePickups(tenantId, account.id)
      })
      .catch((err) =>
        this.logger.warn(`Intigo pickup sync schedule: ${err instanceof Error ? err.message : err}`),
      )
  }

  async updateSettings(
    tenantId: string,
    accountId: string,
    patch: Partial<IntigoSettings>,
  ): Promise<IntigoSettings> {
    await this.requireAccount(tenantId, accountId)
    return this.writeAccountSettings(accountId, (current) => ({
      ...current,
      ...patch,
      // Ramassage owns these maps — a settings PATCH must not wipe the pickup index.
      pickupByWarehouse: current.pickupByWarehouse,
      pickupIdByWarehouse: current.pickupIdByWarehouse,
      pickupLabelByWarehouse: current.pickupLabelByWarehouse,
    }))
  }

  // ————————————————— Régions —————————————————

  /**
   * Synchronise villes / délégations (et quartiers si demandé) dans
   * `CarrierRegion`, avec correspondance gouvernorat (exact → normalisé → flou).
   */
  async syncRegions(
    accountId: string,
    opts: { neighborhoods: boolean; fetchImpl?: IntigoFetch },
  ): Promise<{ cities: number; districts: number; neighborhoods: number; unmatched: number }> {
    const account = await this.prisma.carrierAccount.findUniqueOrThrow({ where: { id: accountId } })
    const client = this.clientFor(account, opts.fetchImpl)
    const cities = await client.listCities()
    let districtCount = 0
    let neighborhoodCount = 0

    for (const city of cities) {
      const match = matchCityToGovernorate(city.name)
      await this.upsertRegion({
        level: 'city',
        externalId: city.id,
        parentExternalId: null,
        name: city.name,
        nameAr: city.name_ar,
        matchedGov: match.matchedGov,
        matchedDelegation: null,
        matchKind: match.matchKind,
      })

      const districts = await client.listDistricts(city.id).catch(() => [])
      for (const district of districts) {
        districtCount += 1
        await this.upsertRegion({
          level: 'district',
          externalId: district.id,
          parentExternalId: city.id,
          name: district.name,
          nameAr: district.name_ar,
          matchedGov: match.matchedGov,
          matchedDelegation: district.name,
          matchKind: match.matchKind,
        })
        if (opts.neighborhoods) {
          const neighborhoods = await client.listNeighborhoods(district.id).catch(() => [])
          for (const n of neighborhoods) {
            neighborhoodCount += 1
            await this.upsertRegion({
              level: 'neighborhood',
              externalId: n.id,
              parentExternalId: district.id,
              name: n.name,
              nameAr: n.name_ar,
              matchedGov: match.matchedGov,
              matchedDelegation: district.name,
              matchKind: match.matchKind,
            })
          }
        }
      }
    }

    const unmatched = await this.prisma.carrierRegion.count({
      where: { carrierKey: INTIGO_KEY, matchKind: { in: ['unmatched', 'fuzzy'] } },
    })
    await this.writeAccountSettings(account.id, (prev) => ({
      ...prev,
      regionsSyncedAt: new Date().toISOString(),
    }))
    return { cities: cities.length, districts: districtCount, neighborhoods: neighborhoodCount, unmatched }
  }

  /** Clear the API key (keep the CarrierAccount row) so the settings wizard restarts. */
  async disconnect(tenantId: string, accountId: string): Promise<void> {
    const account = await this.requireAccount(tenantId, accountId)
    await this.writeAccountSettings(account.id, (prev) => ({ ...prev, apiKeyLast4: null }))
    await this.prisma.carrierAccount.update({
      where: { id: account.id },
      data: { credentialsEnc: '' },
    })
  }

  private async upsertRegion(row: {
    level: string
    externalId: number
    parentExternalId: number | null
    name: string
    nameAr: string | null
    matchedGov: string | null
    matchedDelegation: string | null
    matchKind: string
  }) {
    // Une correction manuelle (Monitoring) n’est jamais écrasée par une resync.
    const existing = await this.prisma.carrierRegion.findUnique({
      where: {
        carrierKey_level_externalId: {
          carrierKey: INTIGO_KEY,
          level: row.level,
          externalId: row.externalId,
        },
      },
      select: { matchKind: true },
    })
    const keepManual = existing?.matchKind === 'manual'
    await this.prisma.carrierRegion.upsert({
      where: {
        carrierKey_level_externalId: {
          carrierKey: INTIGO_KEY,
          level: row.level,
          externalId: row.externalId,
        },
      },
      create: { carrierKey: INTIGO_KEY, ...row },
      update: {
        parentExternalId: row.parentExternalId,
        name: row.name,
        nameAr: row.nameAr,
        ...(keepManual
          ? {}
          : {
              matchedGov: row.matchedGov,
              matchedDelegation: row.matchedDelegation,
              matchKind: row.matchKind,
            }),
      },
    })
  }

  async listRegions(level: string) {
    return this.prisma.carrierRegion.findMany({
      where: { carrierKey: INTIGO_KEY, level },
      orderBy: [{ name: 'asc' }],
      take: 1000,
    })
  }

  // ————————————————— Création de colis —————————————————

  sourceFor(shopUrl: string | null | undefined): IntigoSource {
    return {
      platform: INTIGO_PLATFORM,
      version: APP_VERSION,
      shop_url: shopUrl?.trim() || '',
    }
  }

  private async shopUrlForOrder(order: Pick<OrderForParcel, 'connectionId' | 'tenantId'>, fallback: string | null) {
    if (order.connectionId) {
      const conn = await this.prisma.appConnection
        .findUnique({ where: { id: order.connectionId }, select: { externalAccountId: true } })
        .catch(() => null)
      if (conn?.externalAccountId) return conn.externalAccountId
    }
    return fallback ?? ''
  }

  /** Item batch-by-name à partir d’une commande (pur, testé unitairement). */
  buildParcelItem(
    order: OrderForParcel,
    settings: IntigoSettings,
    source: IntigoSource,
  ): IntigoParcelByName {
    const gov = (order.shippingGov ?? '').trim()
    const city = (order.shippingCity ?? '').trim()
    const lines = Array.isArray(order.lines)
      ? (order.lines as Array<{
          title?: string
          catalogTitle?: string
          quantity?: number
          isBundle?: boolean
          bundleComponents?: Array<{ qty?: number; title?: string }>
        }>)
      : []
    const products =
      lines
        .map((l) => {
          const base = (l.catalogTitle ?? l.title ?? '').trim() || 'Article'
          const qty = Number(l.quantity) || 1
          const comps = Array.isArray(l.bundleComponents) ? l.bundleComponents : []
          if (l.isBundle && comps.length) {
            const detail = comps
              .map((c) => `${Number(c.qty) || 1}× ${String(c.title || '').trim() || '—'}`)
              .join(', ')
            return detail ? `${qty}× ${base} (${detail})` : `${qty}× ${base}`
          }
          return `${qty}× ${base}`
        })
        .filter((s) => s.trim() !== '×')
        .join(', ') || 'Colis'
    const shopRef = (order.externalNumber ?? '').trim()
    const description = (shopRef ? `Cmd ${shopRef} — ${products}` : products).slice(0, 500)
    // Same COD as labels/manifests (default fee when shippingFee is 0) — never raw order.total alone.
    const cod = order.isCod ? orderCod(order).total : 0
    const pickupIndex = pickupIndexForWarehouse(settings, order.warehouseId)
    const remark = courierRemark(order.deliveryNote, order.deliveryNotBefore)
    const additional = [shopRef ? `Commande ${shopRef}` : '', remark].filter(Boolean).join(' — ')
    return {
      recipient_name: order.customerName,
      phone1: normalizeTnPhone8(order.customerPhone),
      ...(order.customerPhone2 ? { phone2: normalizeTnPhone8(order.customerPhone2) } : {}),
      destination_address: carrierAddressLine(order.shippingAddress, order.shippingCity, order.shippingGov),
      city_name: gov || city,
      ...(city && city !== gov ? { district_name: city } : {}),
      ...(order.customerEmail ? { client_email: order.customerEmail } : {}),
      price: Math.round(cod * 1000) / 1000,
      package_size: settings.packageSize,
      description,
      ...(additional ? { additional_info: additional.slice(0, INTIGO_COURIER_NOTE_MAX) } : {}),
      can_open: order.packageOpen ?? true,
      ...(pickupIndex != null ? { pickup_index: pickupIndex } : {}),
      cid: intigoCidForOrder(order.id),
      source,
    }
  }

  /**
   * Crée les colis d’un lot de commandes (chunks de 50). Idempotent like
   * Shipper S0: lookup by `cid` before every create (and again after batch
   * failure) so a crash mid-create never duplicates the parcel.
   */
  async createParcelsForOrders(args: {
    account: CarrierAccount
    orders: OrderForParcel[]
    fetchImpl?: IntigoFetch
  }): Promise<Map<string, IntigoCreateOutcome>> {
    const { account, orders } = args
    let settings = this.settingsOf(account)
    const client = this.clientFor(account, args.fetchImpl)
    const outcomes = new Map<string, IntigoCreateOutcome>()
    const pending: OrderForParcel[] = []
    // Orders that will really reach Intigo (same filters as the loop below), so a
    // batch that is fully blocked locally never makes a network call.
    const toCreate = orders.filter((order) => {
      if (order.trackingNumber && !isAfterLeadTracking(order.trackingNumber)) return false
      if (!(order.shippingGov ?? '').trim() && !(order.shippingCity ?? '').trim()) return false
      const price = order.isCod ? orderCod(order).total : 0
      if (price > INTIGO_COD_SOFT_CAP && !settings.allowHighCod) return false
      return true
    })
    let missingPickup = toCreate.some((order) => pickupIndexForWarehouse(settings, order.warehouseId) == null)
    if (!missingPickup && toCreate.length && this.apiKeyOf(account)) {
      // The saved pickup must still exist at Intigo and have GPS, or Intigo refuses the parcel.
      try {
        const live = await client.listPickupAddresses()
        // An empty / unreadable list says nothing about the saved address: keep it.
        if (!live.length) throw new Error('empty pickup list')
        const usable = new Set(live.filter((p) => p.has_gps && p.index != null).map((p) => p.index as number))
        missingPickup = toCreate.some((order) => {
          const idx = pickupIndexForWarehouse(settings, order.warehouseId)
          return idx == null || !usable.has(idx)
        })
      } catch (err) {
        this.logger.warn(`Intigo pickup check before create: ${err instanceof Error ? err.message : err}`)
      }
    }
    if (missingPickup && this.apiKeyOf(account)) {
      try {
        settings = (
          await this.syncWarehousePickups(account.tenantId, account.id, { fetchImpl: args.fetchImpl })
        ).settings
      } catch (err) {
        this.logger.warn(
          `Intigo pickup sync before create: ${err instanceof Error ? err.message : err}`,
        )
      }
    }
    const warehouseIds = [...new Set(orders.map((o) => o.warehouseId).filter((id): id is string => Boolean(id)))]
    const warehouses = warehouseIds.length
      ? await this.prisma.warehouse.findMany({
          where: { tenantId: account.tenantId, id: { in: warehouseIds } },
          select: { id: true, name: true },
        })
      : []
    const warehouseName = new Map(warehouses.map((w) => [w.id, w.name]))

    for (const order of orders) {
      const gov = (order.shippingGov ?? '').trim()
      const city = (order.shippingCity ?? '').trim()
      if (!gov && !city) {
        const msg = apiMessage('shipping.intigoMissingGovernorate')
        outcomes.set(order.id, {
          ok: false,
          error: msg.message,
          messageCode: msg.messageCode,
          messageParams: msg.messageParams,
        })
        continue
      }
      const price = order.isCod ? orderCod(order).total : 0
      if (price > INTIGO_COD_SOFT_CAP && !settings.allowHighCod) {
        {
          const msg = apiMessage('shipping.intigoHighCodBlocked', { amount: moneyAmountText(price) })
          outcomes.set(order.id, {
            ok: false,
            error: msg.message,
            messageCode: msg.messageCode,
            messageParams: msg.messageParams,
          })
        }
        continue
      }
      // Only a real Intigo NID counts — After Lead AL… numbers must never short-circuit create.
      // Parcels already created with the old cid keep the stored NID (no lookup).
      if (order.trackingNumber && !isAfterLeadTracking(order.trackingNumber)) {
        outcomes.set(order.id, {
          ok: true,
          trackingNumber: order.trackingNumber,
          districtFallback: null,
        })
        continue
      }
      const pickupIndex = pickupIndexForWarehouse(settings, order.warehouseId)
      if (pickupIndex == null) {
        const name = (order.warehouseId && warehouseName.get(order.warehouseId)) || order.warehouseId || '—'
        const msg = apiMessage('shipping.intigoPickupNotConfigured', { warehouse: name })
        outcomes.set(order.id, {
          ok: false,
          error: msg.message,
          messageCode: msg.messageCode,
          messageParams: msg.messageParams,
        })
        continue
      }
      // Provisional AL…: treat as "not created yet" and clear before minting a NID.
      if (isAfterLeadTracking(order.trackingNumber)) {
        await this.prisma.order.update({
          where: { id: order.id },
          data: {
            trackingNumber: null,
            carrierRef: null,
            carrier: null,
            carrierAccountId: null,
            shipmentSyncedAt: null,
            carrierStatusRaw: null,
            labelPrecreatedAt: null,
          },
        })
        order.trackingNumber = null
      }
      // Always lookup before create (not only on retry) — Shipper S0 parity.
      const found = await this.findByCid(client, order).catch(() => null)
      if (found) {
        outcomes.set(order.id, { ok: true, trackingNumber: found, districtFallback: null })
        continue
      }
      pending.push(order)
    }

    const exchangePending = pending.filter((o) => Boolean(o.exchangeOfOrderId))
    const batchPending = pending.filter((o) => !o.exchangeOfOrderId)
    for (const order of exchangePending) {
      outcomes.set(order.id, await this.createExchangeParcel(account, order, client, settings))
    }

    for (let i = 0; i < batchPending.length; i += 50) {
      const chunk = batchPending.slice(i, i + 50)
      const shopUrl = await this.shopUrlForOrder(chunk[0]!, settings.shopUrl ?? null)
      const source = this.sourceFor(shopUrl)
      const items = chunk.map((o) => this.buildParcelItem(o, settings, source))
      let results: Awaited<ReturnType<IntigoClient['createBatchByName']>> | null = null
      let batchError: Error | null = null
      try {
        results = await client.createBatchByName(items, source)
      } catch (err) {
        batchError = err instanceof Error ? err : new Error(String(err))
      }
      if (!results) {
        // Échec global (timeout / clé refusée / solde…) : vérifier par cid avant de déclarer l’échec.
        const keyRefused =
          batchError instanceof IntigoApiError && batchError.messageCode === 'shipping.intigoKeyRejected'
        const balanceShort =
          batchError instanceof IntigoApiError &&
          batchError.messageCode === 'shipping.intigoInsufficientBalance'
        if (keyRefused && batchError) {
          await this.markCredentialsRefused(account.id, batchError.message)
        }
        if (balanceShort && batchError) {
          await this.markBalanceInsufficient(account.id, batchError.message)
        }
        const refusedMsg = apiMessage('shipping.intigoKeyRejected')
        const balanceMsg = apiMessage('shipping.intigoInsufficientBalance')
        for (const order of chunk) {
          const found =
            keyRefused || balanceShort ? null : await this.findByCid(client, order).catch(() => null)
          if (found) {
            outcomes.set(order.id, { ok: true, trackingNumber: found, districtFallback: null })
          } else if (keyRefused) {
            outcomes.set(order.id, {
              ok: false,
              error: refusedMsg.message,
              messageCode: refusedMsg.messageCode,
            })
          } else if (balanceShort) {
            outcomes.set(order.id, {
              ok: false,
              error: balanceMsg.message,
              messageCode: balanceMsg.messageCode,
            })
          } else {
            outcomes.set(order.id, {
              ok: false,
              error: batchError?.message ?? 'Création du colis impossible chez Intigo',
              messageCode:
                batchError instanceof IntigoApiError ? batchError.messageCode : undefined,
            })
          }
        }
        continue
      }
      for (const result of results.results) {
        const order = chunk[result.index]
        if (!order) continue
        if (result.success && result.nid) {
          outcomes.set(order.id, {
            ok: true,
            trackingNumber: result.nid,
            districtFallback: result.district_fallback ?? null,
          })
        } else {
          outcomes.set(order.id, {
            ok: false,
            error: translateBatchError(result.error),
          })
        }
      }
      // Items absents de la réponse → échec explicite.
      for (const order of chunk) {
        if (!outcomes.has(order.id)) {
          {
          const msg = apiMessage('shipping.intigoIncompleteResponse')
          outcomes.set(order.id, { ok: false, error: msg.message, messageCode: msg.messageCode })
        }
        }
      }
    }
    return outcomes
  }

  /** Exact `cid` match only — never fall back to the first search row. Pages at 100. */
  async findByCid(client: IntigoClient, order: Pick<OrderForParcel, 'id'>): Promise<string | null> {
    const cid = intigoCidForOrder(order.id)
    const maxPages = 20
    const scan = async (search?: string): Promise<string | null> => {
      for (let page = 1; page <= maxPages; page += 1) {
        const listed = await client.listParcels({ search, page, pageSize: 100 })
        const hit = listed.parcels.find((r) => (r.cid ?? '') === cid)
        if (hit?.nid) return hit.nid
        const totalPages = listed.pagination.total_pages
        if (listed.parcels.length === 0) return null
        if (totalPages != null && page >= totalPages) return null
        if (listed.parcels.length < 100) return null
      }
      return null
    }
    return scan(cid)
  }

  private async createExchangeParcel(
    account: CarrierAccount,
    order: OrderForParcel,
    client: IntigoClient,
    settings: IntigoSettings,
  ): Promise<IntigoCreateOutcome> {
    const pickupIndex = pickupIndexForWarehouse(settings, order.warehouseId)
    if (pickupIndex == null) {
      const msg = apiMessage('shipping.intigoPickupNotConfigured', {
        warehouse: order.warehouseId ?? '—',
      })
      return { ok: false, error: msg.message, messageCode: msg.messageCode, messageParams: msg.messageParams }
    }
    const original = order.exchangeOfOrderId
      ? await this.prisma.order.findFirst({
          where: { id: order.exchangeOfOrderId, tenantId: order.tenantId },
          select: { trackingNumber: true },
        })
      : null
    const oldNid = original?.trackingNumber?.trim() ?? ''
    if (!oldNid || isAfterLeadTracking(oldNid)) {
      const msg = apiMessage('shipping.intigoExchangeOriginalMissing')
      return { ok: false, error: msg.message, messageCode: msg.messageCode }
    }
    const shopUrl = await this.shopUrlForOrder(order, settings.shopUrl ?? null)
    const item = this.buildParcelItem(order, settings, this.sourceFor(shopUrl))
    const price = order.isCod ? orderCod(order).total : 0
    try {
      const res = await client.exchange({
        old_parcel_nid: oldNid,
        exchange_price: Math.round(price * 1000) / 1000,
        description: item.description ?? 'Colis',
        pickup_index: pickupIndex,
        package_size: settings.packageSize,
        note: item.additional_info,
        can_open: order.packageOpen ?? true,
        cid: intigoCidForOrder(order.id),
        source: this.sourceFor(shopUrl),
      })
      const nid = res.nid ?? res.parcel?.nid ?? null
      if (!nid) {
        const msg = apiMessage('shipping.intigoIncompleteResponse')
        return { ok: false, error: msg.message, messageCode: msg.messageCode }
      }
      return { ok: true, trackingNumber: nid, districtFallback: null }
    } catch (err) {
      if (err instanceof IntigoApiError) {
        return {
          ok: false,
          error: err.message,
          messageCode: err.messageCode,
        }
      }
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  }

  /** Applique l’issue d’une création à la commande (tracking, fallback, erreur). */
  async persistCreateOutcome(
    orderId: string,
    accountId: string,
    outcome: IntigoCreateOutcome,
    fetchImpl?: IntigoFetch,
  ) {
    if (outcome.ok) {
      if (isAfterLeadTracking(outcome.trackingNumber)) {
        // Never persist an AL number as an Intigo NID (defence in depth).
        await this.prisma.order.update({
          where: { id: orderId },
          data: {
            shipmentLastError: apiMessage('shipping.apiCarrierNeedsNid').message.slice(0, 500),
            trackingNumber: null,
            carrierRef: null,
            shipmentSyncedAt: null,
            labelPrecreatedAt: null,
          },
        })
        return
      }
      await this.prisma.order.update({
        where: { id: orderId },
        data: {
          carrier: INTIGO_KEY,
          carrierAccountId: accountId,
          trackingNumber: outcome.trackingNumber,
          carrierRef: outcome.trackingNumber,
          carrierDistrictFallback: outcome.districtFallback,
          carrierStatusRaw: '1000',
          carrierUpdatedAt: new Date(),
          shipmentSyncedAt: new Date(),
          shipmentLastError: null,
          labelPrecreatedAt: new Date(),
        },
      })
      await this.markCredentialsOk(accountId)
      await this.markBalanceOk(accountId)
      // Estimé grille, puis override API (GET /parcels/{nid}).
      await this.shippingCosts.applyEstimateFromTariff(orderId, { carrierAccountId: accountId })
      try {
        const account = await this.prisma.carrierAccount.findUnique({ where: { id: accountId } })
        if (account) {
          const detail = await this.clientFor(account, fetchImpl).getParcel(outcome.trackingNumber)
          await this.shippingCosts.applyApiDeliveryFee(orderId, detail.delivery_fee)
        }
      } catch (err) {
        this.logger.warn(
          `Intigo coût post-création ${orderId}: ${err instanceof Error ? err.message : err}`,
        )
        if (err instanceof IntigoApiError && err.messageCode === 'shipping.intigoKeyRejected') {
          await this.markCredentialsRefused(accountId, err.message)
        }
      }
    } else {
      // « Erreur transporteur »: keep CONFIRMED, surface readable reason — never enter a manifest.
      await this.prisma.order.update({
        where: { id: orderId },
        data: {
          shipmentLastError: outcome.error.slice(0, 500),
          shipmentSyncedAt: null,
          labelPrecreatedAt: null,
        },
      })
      if (outcome.messageCode === 'shipping.intigoKeyRejected') {
        await this.markCredentialsRefused(accountId, outcome.error)
      }
      if (outcome.messageCode === 'shipping.intigoInsufficientBalance') {
        await this.markBalanceInsufficient(accountId, outcome.error)
      }
    }
  }

  async markCredentialsRefused(accountId: string, error: string | null) {
    const account = await this.prisma.carrierAccount.findUnique({ where: { id: accountId } })
    if (!account) return
    await this.prisma.carrierAccount.update({
      where: { id: accountId },
      data: {
        settingsJson: withCredentialsStatus(account.settingsJson, {
          status: 'refused',
          error,
        }) as object,
      },
    })
  }

  async markBalanceInsufficient(accountId: string, error: string | null) {
    const account = await this.prisma.carrierAccount.findUnique({ where: { id: accountId } })
    if (!account) return
    await this.prisma.carrierAccount.update({
      where: { id: accountId },
      data: {
        settingsJson: withBalanceInsufficient(account.settingsJson, {
          insufficient: true,
          error,
        }) as object,
      },
    })
  }

  async markBalanceOk(accountId: string) {
    const account = await this.prisma.carrierAccount.findUnique({ where: { id: accountId } })
    if (!account) return
    const flag = (account.settingsJson as { intigoBalanceInsufficient?: boolean } | null)
      ?.intigoBalanceInsufficient
    if (!flag) return
    await this.prisma.carrierAccount.update({
      where: { id: accountId },
      data: {
        settingsJson: withBalanceInsufficient(account.settingsJson, { insufficient: false }) as object,
      },
    })
  }

  async markCredentialsOk(accountId: string) {
    const account = await this.prisma.carrierAccount.findUnique({ where: { id: accountId } })
    if (!account) return
    await this.prisma.carrierAccount.update({
      where: { id: accountId },
      data: {
        settingsJson: withCredentialsStatus(account.settingsJson, { status: 'ok' }) as object,
      },
    })
  }

  // ————————————————— Polling des statuts —————————————————

  /**
   * Poll parcels in active statuses every 60 min (settings.pollingMinutes, default 60).
   * Webhooks stay primary; polling is not skipped just because a webhook arrived recently.
   */
  async pollDueAccounts(
    fetchImpl?: IntigoFetch,
    opts?: { jobScope?: boolean },
  ): Promise<number> {
    const all = await this.prisma.carrierAccount.findMany({
      where: { carrierKey: INTIGO_KEY, active: true },
    })
    // Cron only: dev machines restrict to JOBS_TENANT_ALLOWLIST (skips logged).
    const accounts = opts?.jobScope
      ? await scopeJobTenants(this.prisma, 'intigo.poll', all, (a) => a.tenantId)
      : all
    let polled = 0
    const now = Date.now()
    for (const account of accounts) {
      const settings = this.settingsOf(account)
      const last = settings.lastPolledAt ? new Date(settings.lastPolledAt).getTime() : 0
      if (now - last < settings.pollingMinutes * 60_000) continue
      try {
        await this.pollAccount(account, fetchImpl)
        polled += 1
      } catch (err) {
        this.logger.warn(
          `Intigo polling compte ${account.id}: ${err instanceof Error ? err.message : err}`,
        )
      }
    }
    return polled
  }

  async pollAccount(account: CarrierAccount, fetchImpl?: IntigoFetch): Promise<{ checked: number; changed: number }> {
    const client = this.clientFor(account, fetchImpl)
    const orders = await this.prisma.order.findMany({
      where: {
        tenantId: account.tenantId,
        carrierAccountId: account.id,
        trackingNumber: { not: null },
        OR: [
          { status: { in: ACTIVE_POLL_STATUSES } },
          {
            status: OrderStatus.DELIVERED,
            shipmentEvents: { some: { source: INTIGO_KEY, rawStatus: { startsWith: 'exchange:' } } },
          },
        ],
      },
      take: 1000,
      orderBy: { carrierUpdatedAt: 'asc' },
    })
    const due = orders.filter((o) => o.trackingNumber)
    let changed = 0
    for (let i = 0; i < due.length; i += 200) {
      const chunk = due.slice(i, i + 200)
      const nids = chunk.map((o) => o.trackingNumber!).filter(Boolean)
      if (!nids.length) continue
      const statuses = await client.bulkStatus(nids)
      const byNid = new Map(statuses.map((s) => [s.nid, s]))
      for (const order of chunk) {
        const item = byNid.get(order.trackingNumber!)
        if (!item || !item.found || item.status == null) continue
        const previous = order.carrierStatusRaw ? Number(order.carrierStatusRaw) : null
        const deliveredExchange = item.status === 5000 && order.status === OrderStatus.DELIVERED
        if (previous === item.status && !deliveredExchange) continue
        changed += 1
        await this.applyPolledStatus(account, order, item.status, item.status_label, client)
      }
    }
    await this.writeAccountSettings(account.id, (settings) => ({
      ...settings,
      lastPolledAt: new Date().toISOString(),
    }))
    return { checked: due.length, changed }
  }

  /**
   * Applique un statut Intigo reçu (polling) : événement, transition via la
   * table de mapping puis étape marchande (« Étapes transporteurs »), et —
   * sur changement — historique + tentatives/frais depuis le détail.
   * Code inconnu : journalisé (Monitoring) sans toucher au statut.
   */
  async applyPolledStatus(
    account: CarrierAccount,
    order: Order,
    code: number,
    statusLabel: string | null,
    client: IntigoClient,
  ): Promise<void> {
    const mapped = mapIntigoStatus(code)
    const raw = String(code)
    if (!mapped.known || !mapped.status) {
      this.logger.warn(`Intigo statut inconnu code=${code} order=${order.id}`)
      await this.recordShipmentEvent(order.id, raw, null, 'Statut inconnu')
      await this.prisma.order.update({
        where: { id: order.id },
        data: { carrierUpdatedAt: new Date() },
      })
      return
    }

    await this.recordShipmentEvent(order.id, raw, mapped.status, statusLabel ?? mapped.label)

    // Historique détaillé + métriques (tentatives, frais) sur changement.
    const since = order.carrierUpdatedAt
    const [history, detail] = await Promise.all([
      client.getHistory(order.trackingNumber!).catch(() => [] as Awaited<ReturnType<IntigoClient['getHistory']>>),
      client.getParcel(order.trackingNumber!).catch(() => null),
    ])
    for (const entry of history) {
      const ts = (entry as { timestamp?: string; date?: string }).timestamp ??
        (entry as { date?: string }).date
      if (since && ts && new Date(ts).getTime() <= since.getTime()) continue
      const data = entry.data as
        | { status?: unknown; exchange_status?: unknown; exchange_status_label?: unknown }
        | undefined
      const exchangeCode = data?.exchange_status != null ? Number(data.exchange_status) : NaN
      if (Number.isFinite(exchangeCode)) {
        const label =
          typeof data?.exchange_status_label === 'string' && data.exchange_status_label
            ? data.exchange_status_label
            : historyMessage(entry)
        await this.recordShipmentEvent(
          order.id,
          intigoExchangeRawStatus(exchangeCode),
          order.status === OrderStatus.DELIVERED ? OrderStatus.DELIVERED : mapped.status,
          label,
        )
        continue
      }
      const entryStatus = data?.status
      await this.recordShipmentEvent(
        order.id,
        entryStatus != null ? String(entryStatus) : entry.type ?? 'history',
        mapped.status,
        historyMessage(entry),
      )
    }

    if (detail) {
      await this.recordExchangeReturn(order, detail)
    }

    await this.prisma.order.update({
      where: { id: order.id },
      data: {
        carrierStatusRaw: raw,
        carrierUpdatedAt: new Date(),
        ...(detail
          ? { deliveryAttempts: detail.delivery_attempts ?? order.deliveryAttempts }
          : {}),
      },
    })

    // Coût API dès que delivery_fee est présent ; relecture forcée au statut final.
    if (detail && (detail.delivery_fee != null || this.shippingCosts.isFinalStatus(mapped.status))) {
      await this.shippingCosts.applyApiDeliveryFee(order.id, detail.delivery_fee)
    }

    // Exchange / collect stay 5000 once delivered — never move the order off DELIVERED for the return trip.
    const keepDelivered =
      order.status === OrderStatus.DELIVERED &&
      (code === 5000 || Boolean(detail?.is_exchange) || Boolean(detail?.is_collect))
    if (!keepDelivered && mapped.status !== order.status) {
      const targetStageId = await this.stageMappings.resolveStageId(
        account.tenantId,
        account.id,
        mapped.status,
        raw,
      )
      await this.transitions.transition(order.id, mapped.status, {
        tenantId: account.tenantId,
        source: 'shipping',
        reason: statusLabel
          ? storedReason('intigoStatusLabel', { code, label: statusLabel }).reason
          : storedReason('intigoStatus', { code }).reason,
        targetStageId,
      })
    }
  }

  /** Persist the returning item’s exchange_status without changing 5000 / DELIVERED. */
  private async recordExchangeReturn(
    order: Order,
    detail: {
      is_exchange?: boolean
      is_collect?: boolean
      exchange_status?: number | null
      exchange_status_label?: string | null
    },
  ): Promise<void> {
    const isReturnTrip = Boolean(detail.is_exchange || detail.is_collect || detail.exchange_status != null)
    if (!isReturnTrip) return
    const code = detail.exchange_status
    if (code == null || !Number.isFinite(Number(code))) {
      await this.recordShipmentEvent(order.id, intigoExchangeRawStatus(0), OrderStatus.DELIVERED, 'Échange')
      return
    }
    const label = (detail.exchange_status_label ?? '').trim() || `Échange ${code}`
    const raw = intigoExchangeRawStatus(Number(code))
    const last = await this.prisma.shipmentEvent.findFirst({
      where: { orderId: order.id, source: INTIGO_KEY, rawStatus: { startsWith: 'exchange:' } },
      orderBy: { createdAt: 'desc' },
      select: { rawStatus: true, message: true },
    })
    if (last?.rawStatus === raw && last.message === label) return
    await this.recordShipmentEvent(order.id, raw, OrderStatus.DELIVERED, label)
  }

  /** Journalise un événement d’expédition (source Intigo). */
  async recordShipmentEvent(
    orderId: string,
    rawStatus: string,
    status: OrderStatus | null,
    message: string | null,
  ): Promise<void> {
    await this.prisma.shipmentEvent.create({
      data: { orderId, rawStatus, status, message, source: INTIGO_KEY },
    })
  }

  /** Force a lifecycle status after a Partner V3 cancel outcome (pickup → CANCELLED, warehouse → RETURN_IN_TRANSIT). */
  async applyOrderStatus(order: Order, toStatus: OrderStatus, reason: string): Promise<void> {
    if (order.status === toStatus) return
    await this.transitions.transition(order.id, toStatus, {
      tenantId: order.tenantId,
      source: 'shipping',
      reason,
    })
  }

  /** Relecture du statut d’une commande (après une action). */
  async refreshOrder(order: Order, client: IntigoClient): Promise<void> {
    if (!order.trackingNumber || !order.carrierAccountId) return
    const account = await this.prisma.carrierAccount.findUnique({
      where: { id: order.carrierAccountId },
    })
    if (!account) return
    const [item] = await client.bulkStatus([order.trackingNumber])
    if (item?.found && item.status != null) {
      await this.applyPolledStatus(account, order, item.status, item.status_label, client)
    }
  }
}

/** Erreurs par item du batch : traduction FR des motifs fréquents. */
export function translateBatchError(error: string | null | undefined): string {
  const raw = (error ?? '').trim()
  if (!raw) return 'Création refusée par Intigo'
  const lower = raw.toLowerCase()
  if (lower.includes('phone')) return 'Numéro de téléphone invalide (8 chiffres attendus)'
  if (lower.includes('city')) return 'Ville / gouvernorat introuvable chez Intigo'
  if (lower.includes('district')) return 'Délégation introuvable chez Intigo'
  if (lower.includes('price') || lower.includes('cod')) return 'Montant COD refusé par Intigo'
  if (lower.includes('pickup')) return 'Adresse d’enlèvement (pickup) invalide'
  if (lower.includes('address')) return 'Adresse de livraison refusée par Intigo'
  if (lower.includes('duplicate') || lower.includes('cid')) return 'Colis déjà créé chez Intigo'
  return raw.slice(0, 300)
}

function historyMessage(entry: { type?: string; data?: Record<string, unknown> }): string {
  const type = entry.type ?? 'history'
  const label = (entry.data as { status_label?: unknown } | undefined)?.status_label
  if (typeof label === 'string' && label) return label
  switch (type) {
    case 'status_change':
      return 'Changement de statut'
    case 'delivery_attempt':
      return 'Tentative de livraison'
    case 'scan':
      return 'Scan livreur'
    case 'address_change':
      return 'Adresse modifiée'
    case 'phone_change':
      return 'Téléphone modifié'
    case 'partner_action':
      return 'Action du livreur'
    default:
      return type
  }
}

/** Lowercase, no accents, no punctuation, no French articles — « Jardins de l'Aouina » ≈ « Jardin laouina ». */
export function normalizePickupStreet(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(de|des|du|la|le|les|l|d)\b/g, ' ')
    .replace(/s\b/g, '')
    .replace(/[^a-z0-9]+/g, '')
}
