import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { MembershipRole } from '@prisma/client'

import { CredentialsCryptoService } from '../apps/core/credentials-crypto'
import { apiMessage } from '../common/api-text'
import { isInternalDeliveryEnabled } from '../common/feature-flags'
import { PrismaService } from '../prisma/prisma.service'
import {
  CarrierAssignmentService,
  type CarrierResolveMatch,
} from './carrier-assignment.service'
import { CarrierRegistry } from './carrier/carrier-registry'
import { MOCK_CARRIER_KEY, isMockCarrierTenant } from './carrier-guard'
import { DEFAULT_BASE_DELIVERY_FEE } from './shipping-cost.logic'
import { ShippingTariffService } from './shipping-tariff.service'

const MANAGERS = new Set<MembershipRole>([MembershipRole.OWNER, MembershipRole.TENANT_ADMIN])

export type CarrierAccountView = {
  id: string
  carrierKey: string
  displayName: string
  name: string
  isDefault: boolean
  active: boolean
  warehouseId: string | null
  warehouseName: string | null
  capabilities: ReturnType<CarrierRegistry['require']>['capabilities']
  hasCredentials: boolean
  createdAt: string
  /** « Étiquette transporteur requise » : after a send, the carrier's own label has to be printed. */
  labelRequired: boolean
  /** Sandbox carrier (« Mode test »): fake tracking numbers, no real parcel. */
  testMode: boolean
  /** « Délégation obligatoire »: an order without a city / délégation is red in the scan check. Default: required. */
  requireDelegation: boolean
}

/** Carrier setting « Délégation obligatoire » (default: required). */
export function carrierRequiresDelegation(settingsJson: unknown): boolean {
  const s = (settingsJson && typeof settingsJson === 'object' ? settingsJson : {}) as Record<string, unknown>
  return s.requireDelegation !== false
}

/** Carrier setting « Étiquette transporteur requise »: the account's own choice, else what the carrier does by default. */
export function carrierLabelRequired(
  carrierKey: string,
  settingsJson: unknown,
  caps: { labels: { provided: boolean; printedByCarrier: boolean } },
): boolean {
  const s = (settingsJson && typeof settingsJson === 'object' ? settingsJson : {}) as Record<string, unknown>
  if (typeof s.labelRequired === 'boolean') return s.labelRequired
  if (carrierKey === 'intigo') return s.labelMode !== 'afterlead'
  return caps.labels.provided || caps.labels.printedByCarrier
}

@Injectable()
export class CarrierAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CredentialsCryptoService,
    private readonly registry: CarrierRegistry,
    private readonly tariffs: ShippingTariffService,
    private readonly assignment: CarrierAssignmentService,
  ) {}

  listAdapters() {
    return this.registry
      .list()
      .filter((a) => a.key !== MOCK_CARRIER_KEY)
      .map((a) => ({
        key: a.key,
        displayName: a.displayName,
        capabilities: a.capabilities,
      }))
  }

  async list(tenantId: string): Promise<CarrierAccountView[]> {
    const rows = await this.prisma.carrierAccount.findMany({
      where: {
        tenantId,
        ...(isInternalDeliveryEnabled() ? {} : { NOT: { carrierKey: 'internal' } }),
      },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
      include: { warehouse: { select: { id: true, name: true } } },
    })
    return rows.map((r) => this.toView(r))
  }

  async create(
    tenantId: string,
    role: MembershipRole,
    body: {
      carrierKey: string
      name: string
      credentials?: Record<string, unknown>
      warehouseId?: string | null
      isDefault?: boolean
    },
  ): Promise<CarrierAccountView> {
    this.assertManager(role)
    const adapter = this.registry.get(body.carrierKey)
    if (!adapter) throw new BadRequestException(apiMessage('shipping.unknownCarrier', { carrierKey: body.carrierKey }))
    if (body.carrierKey === MOCK_CARRIER_KEY && !(await isMockCarrierTenant(this.prisma, tenantId))) {
      throw new BadRequestException(apiMessage('shipping.unknownCarrier', { carrierKey: body.carrierKey }))
    }
    if (body.warehouseId) {
      const wh = await this.prisma.warehouse.findFirst({
        where: { id: body.warehouseId, tenantId },
      })
      if (!wh) throw new NotFoundException(apiMessage('inventory.warehouseNotFound'))
    }
    const count = await this.prisma.carrierAccount.count({ where: { tenantId } })
    const isDefault = body.isDefault ?? count === 0
    if (isDefault) {
      await this.prisma.carrierAccount.updateMany({
        where: { tenantId },
        data: { isDefault: false },
      })
    }
    const credentialsEnc =
      body.credentials && Object.keys(body.credentials).length > 0
        ? this.crypto.encryptJson(body.credentials)
        : ''
    const row = await this.prisma.carrierAccount.create({
      data: {
        tenantId,
        carrierKey: body.carrierKey,
        name: body.name.trim() || adapter.displayName,
        credentialsEnc,
        warehouseId: body.warehouseId ?? null,
        isDefault,
        defaultDeliveryFee: DEFAULT_BASE_DELIVERY_FEE,
      },
      include: { warehouse: { select: { id: true, name: true } } },
    })
    await this.tariffs.ensureTariff(tenantId, { carrierAccountId: row.id })
    if (isDefault) {
      await this.prisma.tenantShippingSettings.upsert({
        where: { tenantId },
        create: {
          tenantId,
          defaultCarrierAccountId: row.id,
          updatedAt: new Date(),
        },
        update: { defaultCarrierAccountId: row.id, updatedAt: new Date() },
      })
    }
    return this.toView(row)
  }

  async update(
    tenantId: string,
    id: string,
    role: MembershipRole,
    body: {
      name?: string
      credentials?: Record<string, unknown>
      warehouseId?: string | null
      isDefault?: boolean
      active?: boolean
      labelRequired?: boolean
      requireDelegation?: boolean
    },
  ): Promise<CarrierAccountView> {
    this.assertManager(role)
    const existing = await this.prisma.carrierAccount.findFirst({ where: { id, tenantId } })
    if (!existing) throw new NotFoundException(apiMessage('shipping.accountNotFound'))
    const prevSettings = (
      existing.settingsJson && typeof existing.settingsJson === 'object' ? existing.settingsJson : {}
    ) as Record<string, unknown>
    if (body.isDefault) {
      await this.prisma.carrierAccount.updateMany({
        where: { tenantId },
        data: { isDefault: false },
      })
    }
    const row = await this.prisma.carrierAccount.update({
      where: { id },
      data: {
        ...(body.name != null ? { name: body.name.trim() } : {}),
        ...(body.credentials
          ? { credentialsEnc: this.crypto.encryptJson(body.credentials) }
          : {}),
        ...(body.warehouseId !== undefined ? { warehouseId: body.warehouseId } : {}),
        ...(body.isDefault != null ? { isDefault: body.isDefault } : {}),
        ...(body.active != null ? { active: body.active } : {}),
        ...(body.labelRequired != null || body.requireDelegation != null
          ? {
              settingsJson: {
                ...prevSettings,
                ...(body.labelRequired != null ? { labelRequired: body.labelRequired } : {}),
                ...(body.requireDelegation != null ? { requireDelegation: body.requireDelegation } : {}),
              },
            }
          : {}),
      },
      include: { warehouse: { select: { id: true, name: true } } },
    })
    if (body.isDefault) {
      await this.prisma.tenantShippingSettings.upsert({
        where: { tenantId },
        create: {
          tenantId,
          defaultCarrierAccountId: row.id,
          updatedAt: new Date(),
        },
        update: { defaultCarrierAccountId: row.id, updatedAt: new Date() },
      })
    }
    return this.toView(row)
  }

  async ensureInternalDefault(tenantId: string) {
    if (!isInternalDeliveryEnabled()) {
      throw new NotFoundException(apiMessage('shipping.internalDeliveryUnavailable'))
    }
    const existing = await this.prisma.carrierAccount.findFirst({
      where: { tenantId, carrierKey: 'internal' },
      orderBy: [{ active: 'desc' }, { createdAt: 'asc' }],
    })
    if (existing) {
      if (!existing.active) {
        return this.prisma.carrierAccount.update({
          where: { id: existing.id },
          data: { active: true },
        })
      }
      return existing
    }
    const created = await this.prisma.carrierAccount.create({
      data: {
        tenantId,
        carrierKey: 'internal',
        name: 'Livraison interne',
        credentialsEnc: '',
        isDefault: true,
        defaultDeliveryFee: DEFAULT_BASE_DELIVERY_FEE,
      },
    })
    await this.tariffs.ensureTariff(tenantId, { carrierAccountId: created.id })
    await this.tariffs.ensureTariff(tenantId, { scopeKey: 'internal' })
    return created
  }

  /**
   * Résout un compte transporteur externe (ou interne si flag on).
   * Retourne null → mode « Sans transporteur » (bordereau After Lead).
   * Order: explicit → assignment rules → warehouse-bound → default → any.
   */
  async resolveForOrder(
    tenantId: string,
    warehouseId: string | null,
    explicitAccountId?: string | null,
    match?: CarrierResolveMatch,
  ) {
    const hideInternal = !isInternalDeliveryEnabled()
    const notInternal = hideInternal ? { NOT: { carrierKey: 'internal' as const } } : {}

    if (explicitAccountId) {
      const acc = await this.prisma.carrierAccount.findFirst({
        where: { id: explicitAccountId, tenantId, active: true, ...notInternal },
      })
      if (acc) return acc
    } else {
      const ruled = await this.assignment.resolve(tenantId, {
        warehouseId: match?.warehouseId ?? warehouseId,
        shippingGov: match?.shippingGov,
        shippingCity: match?.shippingCity,
        boutiqueId: match?.boutiqueId,
      })
      if (ruled?.kind === 'none') return null
      if (ruled?.kind === 'account') {
        if (hideInternal && ruled.account.carrierKey === 'internal') {
          // fall through to legacy
        } else {
          return ruled.account
        }
      }
    }
    if (!explicitAccountId && match?.boutiqueId) {
      // Store default carrier (Settings › Boutiques): after the rules, before warehouse/tenant defaults.
      const store = await this.prisma.boutique.findFirst({
        where: { id: match.boutiqueId, tenantId },
        select: { defaultCarrierAccountId: true },
      })
      if (store?.defaultCarrierAccountId) {
        const def = await this.prisma.carrierAccount.findFirst({
          where: { id: store.defaultCarrierAccountId, tenantId, active: true, ...notInternal },
        })
        if (def) return def
      }
    }
    if (warehouseId) {
      const byWh = await this.prisma.carrierAccount.findFirst({
        where: { tenantId, warehouseId, active: true, ...notInternal },
        orderBy: { isDefault: 'desc' },
      })
      if (byWh) return byWh
    }
    const settings = await this.prisma.tenantShippingSettings.findUnique({
      where: { tenantId },
    })
    if (settings?.defaultCarrierAccountId) {
      const def = await this.prisma.carrierAccount.findFirst({
        where: {
          id: settings.defaultCarrierAccountId,
          tenantId,
          active: true,
          ...notInternal,
        },
      })
      if (def) return def
    }
    // Explicit « Aucun » (settings row with null default): After Lead bordereau —
    // never fall through to a random connected account (e.g. Shipper).
    if (settings && settings.defaultCarrierAccountId == null) {
      return null
    }
    const fallback = await this.prisma.carrierAccount.findFirst({
      where: { tenantId, active: true, ...notInternal },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    })
    if (fallback) return fallback
    if (isInternalDeliveryEnabled()) {
      return this.ensureInternalDefault(tenantId)
    }
    return null
  }

  decryptCredentials(enc: string): Record<string, unknown> {
    if (!enc) return {}
    return this.crypto.decryptJson(enc)
  }

  private assertManager(role: MembershipRole) {
    if (!MANAGERS.has(role)) {
      throw new ForbiddenException(apiMessage('shipping.adminOnly'))
    }
  }

  private toView(r: {
    id: string
    carrierKey: string
    name: string
    isDefault: boolean
    active: boolean
    warehouseId: string | null
    credentialsEnc: string
    createdAt: Date
    settingsJson?: unknown
    warehouse?: { id: string; name: string } | null
  }): CarrierAccountView {
    const adapter = this.registry.get(r.carrierKey)
    return {
      id: r.id,
      carrierKey: r.carrierKey,
      displayName: adapter?.displayName ?? r.carrierKey,
      name: r.name,
      isDefault: r.isDefault,
      active: r.active,
      warehouseId: r.warehouseId,
      warehouseName: r.warehouse?.name ?? null,
      capabilities: adapter?.capabilities ?? {
        labels: { provided: false, printedByCarrier: false },
        statusUpdates: 'none',
        pickupRequest: false,
        cashReport: 'none',
      },
      hasCredentials: Boolean(r.credentialsEnc),
      createdAt: r.createdAt.toISOString(),
      labelRequired: carrierLabelRequired(r.carrierKey, r.settingsJson, {
        labels: adapter?.capabilities.labels ?? { provided: false, printedByCarrier: false },
      }),
      testMode: r.carrierKey === MOCK_CARRIER_KEY,
      requireDelegation: carrierRequiresDelegation(r.settingsJson),
    }
  }
}
