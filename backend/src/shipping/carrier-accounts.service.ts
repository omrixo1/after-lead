import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common'
import { AuditSource, MembershipRole, type CarrierAccount } from '@prisma/client'

import { ActivityLogService } from '../activity/activity-log.service'

import { CredentialsCryptoService } from '../apps/core/credentials-crypto'
import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import {
  CarrierAssignmentService,
  type CarrierResolveMatch,
} from './carrier-assignment.service'
import { CarrierRegistry } from './carrier/carrier-registry'
import { MOCK_CARRIER_KEY, isMockCarrierTenant } from './carrier-guard'
import { parseIntigoSettings } from './intigo/intigo-settings'
import { readCredentialsStatus, type CarrierCredentialsStatus } from './carrier-tracking'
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
  /** Gouvernorats this livreur delivers (Intigo: its synchronised regions); null = no list known (assumed everywhere). */
  coveredGovernorates: string[] | null
  /** API key health (Intigo / Shipper…): ok | refused | untested. */
  credentialsStatus: CarrierCredentialsStatus
  credentialsCheckedAt: string | null
  credentialsLastError: string | null
  /** Intigo only: saved Production/Staging. Null for other carriers. */
  intigoEnvironment: 'production' | 'staging' | null
}

/** carrierKey of « Mes propres livreurs » (in-house delivery: After Lead label, store name on it). */
export const INTERNAL_CARRIER_KEY = 'internal'
/** Stored name of the in-house livreur account (the UI shows its own translated label). */
export const OWN_LIVREURS_NAME = 'Mes propres livreurs'

/** Accounts a parcel can really be sent with: connected, or the sandbox / in-house ones. */
export function isUsableCarrierAccount(a: { carrierKey: string; credentialsEnc: string }): boolean {
  return Boolean(a.credentialsEnc) || a.carrierKey === MOCK_CARRIER_KEY || a.carrierKey === INTERNAL_CARRIER_KEY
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
  if (carrierKey === 'intigo') return true
  return caps.labels.provided || caps.labels.printedByCarrier
}

@Injectable()
export class CarrierAccountsService {
  /** One in-house account creation at a time per workspace (parallel reads must not create two). */
  private readonly internalInflight = new Map<string, Promise<CarrierAccount>>()

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CredentialsCryptoService,
    private readonly registry: CarrierRegistry,
    private readonly tariffs: ShippingTariffService,
    private readonly assignment: CarrierAssignmentService,
    @Optional() private readonly activity?: ActivityLogService,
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
    const [rows, allowMock] = await Promise.all([
      this.prisma.carrierAccount.findMany({
        where: { tenantId },
        orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
        include: { warehouse: { select: { id: true, name: true } } },
      }),
      isMockCarrierTenant(this.prisma, tenantId),
    ])
    const visible = allowMock ? rows : rows.filter((r) => r.carrierKey !== MOCK_CARRIER_KEY)
    const coverage = await this.coverageByKey(
      visible.map((r) => r.carrierKey),
      visible.filter((r) => r.carrierKey === 'intigo').map((r) => r.settingsJson),
    )
    return visible.map((r) => this.toView(r, coverage.get(r.carrierKey) ?? null))
  }

  /**
   * GET /shipping/accounts: heal a stale default among *existing* active livreurs, then list.
   * Never creates or reactivates « Mes propres livreurs ».
   */
  async listEnsured(tenantId: string): Promise<CarrierAccountView[]> {
    const [settings, rows, allowMock] = await Promise.all([
      this.prisma.tenantShippingSettings.findUnique({
        where: { tenantId },
        select: { defaultCarrierAccountId: true },
      }),
      this.prisma.carrierAccount.findMany({
        where: { tenantId },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        include: { warehouse: { select: { id: true, name: true } } },
      }),
      isMockCarrierTenant(this.prisma, tenantId),
    ])

    let accounts = rows
    const active = accounts.filter((a) => a.active)
    const usable = active.filter(isUsableCarrierAccount)
    const chosen =
      usable.find((a) => a.id === settings?.defaultCarrierAccountId) ??
      usable.find((a) => a.isDefault) ??
      usable.find((a) => a.carrierKey !== INTERNAL_CARRIER_KEY) ??
      usable[0]
    if (!chosen) {
      const flagged = accounts.some((a) => a.isDefault)
      if (flagged || settings?.defaultCarrierAccountId) {
        await this.clearDefault(tenantId)
        accounts = accounts.map((a) => ({ ...a, isDefault: false }))
      }
    } else {
      const flagged = active.filter((a) => a.isDefault).map((a) => a.id)
      const consistent =
        settings?.defaultCarrierAccountId === chosen.id && flagged.length === 1 && flagged[0] === chosen.id
      if (!consistent) {
        await this.setDefault(tenantId, chosen.id)
        accounts = accounts.map((a) => ({ ...a, isDefault: a.id === chosen.id }))
      }
    }

    const visible = allowMock ? accounts : accounts.filter((r) => r.carrierKey !== MOCK_CARRIER_KEY)
    const ordered = [...visible].sort((a, b) => {
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1
      return a.name.localeCompare(b.name)
    })
    const coverage = await this.coverageByKey(
      ordered.map((r) => r.carrierKey),
      ordered.filter((r) => r.carrierKey === 'intigo').map((r) => r.settingsJson),
    )
    return ordered.map((r) => this.toView(r, coverage.get(r.carrierKey) ?? null))
  }

  private intigoRegionsCache: { at: number; govs: string[] | null } | null = null
  private static readonly INTIGO_REGIONS_TTL_MS = 60_000

  /**
   * Governorates each carrier delivers (Intigo: its synchronised regions); null = no list known. A region sync that
   * never reached its end leaves a partial catalogue (cities are written one by one): unknown, never « Hors zone ».
   * Pass this tenant's Intigo `settingsJson` rows when already loaded — never scan every tenant's accounts.
   */
  async coverageByKey(
    carrierKeys: Iterable<string>,
    intigoSettingsJson: unknown[] = [],
  ): Promise<Map<string, string[] | null>> {
    const out = new Map<string, string[] | null>()
    for (const key of new Set(carrierKeys)) {
      if (key !== 'intigo') {
        out.set(key, null)
        continue
      }
      const completed = intigoSettingsJson.some((s) => Boolean(parseIntigoSettings(s).regionsSyncedAt))
      if (!completed) {
        out.set(key, null)
        continue
      }
      const now = Date.now()
      if (
        !this.intigoRegionsCache ||
        now - this.intigoRegionsCache.at > CarrierAccountsService.INTIGO_REGIONS_TTL_MS
      ) {
        // tenant-scope-ignore: carrier regions are a shared catalogue of the carrier, not tenant data
        const regions = await this.prisma.carrierRegion.findMany({
          where: { carrierKey: key, matchedGov: { not: null }, matchKind: { not: 'unmatched' } },
          select: { matchedGov: true },
          distinct: ['matchedGov'],
        })
        this.intigoRegionsCache = {
          at: now,
          govs: regions.length ? regions.map((r) => r.matchedGov as string) : null,
        }
      }
      out.set(key, this.intigoRegionsCache.govs)
    }
    return out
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
    if (body.carrierKey === 'intigo') {
      const apiKey =
        body.credentials && typeof body.credentials.apiKey === 'string' ? body.credentials.apiKey.trim() : ''
      if (apiKey.length < 8) {
        throw new BadRequestException(apiMessage('shipping.intigoApiKeyRequired'))
      }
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
    if (body.active === false) {
      throw new BadRequestException(apiMessage('shipping.useDeactivate'))
    }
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
    if (body.active === true && !existing.active) {
      return this.activate(tenantId, id, role)
    }
    return this.toView(row)
  }

  /**
   * Explicit « Activer » of « Mes propres livreurs » (owner/admin). Creates the account only on this call.
   * Never used as a silent fallback.
   */
  async ensureInternal(tenantId: string, opts: { makeDefault?: boolean; actorUserId?: string | null } = {}): Promise<CarrierAccount> {
    const running = this.internalInflight.get(tenantId)
    if (running) return running
    const task = this.createInternal(tenantId, { activate: true, makeDefault: opts.makeDefault, actorUserId: opts.actorUserId }).finally(() =>
      this.internalInflight.delete(tenantId),
    )
    this.internalInflight.set(tenantId, task)
    return task
  }

  /** Kept for the `ensure-internal` endpoint: explicit activation of the in-house livreur. */
  async ensureInternalDefault(tenantId: string, actorUserId?: string | null) {
    return this.ensureInternal(tenantId, { actorUserId })
  }

  /** Explicit « Activer » of an existing inactive livreur (owner/admin). */
  async activate(tenantId: string, id: string, role: MembershipRole, actorUserId?: string | null): Promise<CarrierAccountView> {
    this.assertManager(role)
    const existing = await this.prisma.carrierAccount.findFirst({
      where: { id, tenantId },
      include: { warehouse: { select: { id: true, name: true } } },
    })
    if (!existing) throw new NotFoundException(apiMessage('shipping.accountNotFound'))
    if (existing.carrierKey === INTERNAL_CARRIER_KEY) {
      const acc = await this.ensureInternal(tenantId, { actorUserId })
      const row = await this.prisma.carrierAccount.findFirst({
        where: { id: acc.id, tenantId },
        include: { warehouse: { select: { id: true, name: true } } },
      })
      return this.toView(row ?? existing)
    }
    const row = existing.active
      ? existing
      : await this.prisma.carrierAccount.update({
          where: { id },
          data: { active: true },
          include: { warehouse: { select: { id: true, name: true } } },
        })
    if (!existing.active) {
      await this.maybeSetOnlyDefault(tenantId, row.id)
      this.recordAccountActivity({
        tenantId,
        actorUserId,
        account: row,
        kind: 'activated',
      })
    }
    return this.toView(row)
  }

  private async createInternal(
    tenantId: string,
    opts: { makeDefault?: boolean; activate?: boolean; actorUserId?: string | null },
  ): Promise<CarrierAccount> {
    const existing = await this.prisma.carrierAccount.findFirst({
      where: { tenantId, carrierKey: INTERNAL_CARRIER_KEY },
      orderBy: [{ active: 'desc' }, { createdAt: 'asc' }],
    })
    let account = existing
    const wasInactive = Boolean(existing && !existing.active)
    if (existing && !existing.active && opts.activate) {
      account = await this.prisma.carrierAccount.update({ where: { id: existing.id }, data: { active: true } })
    }
    if (!account) {
      if (!opts.activate) {
        throw new NotFoundException(apiMessage('shipping.accountNotFound'))
      }
      account = await this.prisma.carrierAccount.create({
        data: {
          tenantId,
          carrierKey: INTERNAL_CARRIER_KEY,
          name: OWN_LIVREURS_NAME,
          credentialsEnc: '',
          isDefault: false,
          defaultDeliveryFee: DEFAULT_BASE_DELIVERY_FEE,
        },
      })
      await this.tariffs.ensureTariff(tenantId, { carrierAccountId: account.id })
      await this.tariffs.ensureTariff(tenantId, { scopeKey: INTERNAL_CARRIER_KEY })
    }
    if (opts.activate && (!existing || wasInactive || !existing.active)) {
      this.recordAccountActivity({
        tenantId,
        actorUserId: opts.actorUserId,
        account,
        kind: 'activated',
      })
    }
    if (opts.makeDefault) return this.setDefault(tenantId, account.id)
    await this.maybeSetOnlyDefault(tenantId, account.id)
    return account
  }

  /** If this is the only active usable livreur and nothing is default yet, make it the default. */
  private async maybeSetOnlyDefault(tenantId: string, accountId: string) {
    const active = await this.prisma.carrierAccount.findMany({
      where: { tenantId, active: true },
    })
    const usable = active.filter(isUsableCarrierAccount)
    if (usable.length === 1 && usable[0]!.id === accountId && !usable[0]!.isDefault) {
      await this.setDefault(tenantId, accountId)
    }
  }

  async clearDefault(tenantId: string) {
    await this.prisma.carrierAccount.updateMany({ where: { tenantId }, data: { isDefault: false } })
    await this.prisma.tenantShippingSettings.updateMany({
      where: { tenantId },
      data: { defaultCarrierAccountId: null, updatedAt: new Date() },
    })
  }

  recordAccountActivity(args: {
    tenantId: string
    actorUserId?: string | null
    account: { id: string; name: string; carrierKey: string }
    kind: 'activated' | 'deactivated'
    extra?: Record<string, unknown>
  }) {
    const activity = this.activity
    if (!activity) return
    const name = args.account.carrierKey === INTERNAL_CARRIER_KEY ? OWN_LIVREURS_NAME : args.account.name
    void activity
      .record({
        tenantId: args.tenantId,
        actorUserId: args.actorUserId ?? null,
        action: `shipping.carrier.${args.kind}`,
        entityType: 'CarrierAccount',
        entityId: args.account.id,
        entityRef: name,
        summaryKey: `activity.action.shipping.carrier.${args.kind}`,
        summaryParams: { name },
        description: `carrier ${args.kind} ${name}`,
        source: AuditSource.WEB,
        metadata: { module: 'shipping', kind: `carrier.${args.kind}`, carrierKey: args.account.carrierKey, ...args.extra },
      })
      .catch(() => undefined)
  }

  /** The workspace default livreur: exactly one account carries the flag and the settings point at it. */
  async setDefault(tenantId: string, accountId: string): Promise<CarrierAccount> {
    await this.prisma.carrierAccount.updateMany({ where: { tenantId, id: { not: accountId } }, data: { isDefault: false } })
    const row = await this.prisma.carrierAccount.update({ where: { id: accountId }, data: { isDefault: true } })
    await this.prisma.tenantShippingSettings.upsert({
      where: { tenantId },
      create: { tenantId, defaultCarrierAccountId: accountId, updatedAt: new Date() },
      update: { defaultCarrierAccountId: accountId, updatedAt: new Date() },
    })
    return row
  }

  /**
   * The default livreur among *existing* active accounts. When none is usable, returns null — never creates
   * « Mes propres livreurs ». Idempotent; heals the flag / settings mismatch.
   */
  async ensureDefault(tenantId: string): Promise<CarrierAccount | null> {
    const [settings, accounts] = await Promise.all([
      this.prisma.tenantShippingSettings.findUnique({ where: { tenantId } }),
      this.prisma.carrierAccount.findMany({
        where: { tenantId, active: true },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      }),
    ])
    const usable = accounts.filter(isUsableCarrierAccount)
    const chosen =
      usable.find((a) => a.id === settings?.defaultCarrierAccountId) ??
      usable.find((a) => a.isDefault) ??
      usable.find((a) => a.carrierKey !== INTERNAL_CARRIER_KEY) ??
      usable[0]
    if (!chosen) {
      if (settings?.defaultCarrierAccountId || accounts.some((a) => a.isDefault)) await this.clearDefault(tenantId)
      return null
    }
    const flagged = accounts.filter((a) => a.isDefault).map((a) => a.id)
    const consistent =
      settings?.defaultCarrierAccountId === chosen.id && flagged.length === 1 && flagged[0] === chosen.id
    return consistent ? chosen : this.setDefault(tenantId, chosen.id)
  }

  /**
   * The livreur of an order: explicit → assignment rule (by gouvernorat…) → store default → warehouse → workspace
   * default → any connected one. Null when no active livreur resolves — never creates « Mes propres livreurs ».
   */
  async resolveForOrder(
    tenantId: string,
    warehouseId: string | null,
    explicitAccountId?: string | null,
    match?: CarrierResolveMatch,
    _opts: { create?: boolean } = {},
  ) {
    if (explicitAccountId) {
      const acc = await this.prisma.carrierAccount.findFirst({
        where: { id: explicitAccountId, tenantId, active: true },
      })
      if (acc) return acc
    } else {
      const ruled = await this.assignment.resolve(tenantId, {
        warehouseId: match?.warehouseId ?? warehouseId,
        shippingGov: match?.shippingGov,
        shippingCity: match?.shippingCity,
        boutiqueId: match?.boutiqueId,
      })
      // Old « Aucun (étiquette After Lead) » rules use the in-house livreur only when it is already active.
      if (ruled?.kind === 'none') {
        const own = await this.prisma.carrierAccount.findFirst({
          where: { tenantId, carrierKey: INTERNAL_CARRIER_KEY, active: true },
        })
        if (own) return own
        return null
      }
      if (ruled?.kind === 'account') return ruled.account
    }
    if (!explicitAccountId && match?.boutiqueId) {
      // Store default carrier (Settings › Boutiques): after the rules, before warehouse/tenant defaults.
      const store = await this.prisma.boutique.findFirst({
        where: { id: match.boutiqueId, tenantId },
        select: { defaultCarrierAccountId: true },
      })
      if (store?.defaultCarrierAccountId) {
        const def = await this.prisma.carrierAccount.findFirst({
          where: { id: store.defaultCarrierAccountId, tenantId, active: true },
        })
        if (def) return def
      }
    }
    if (warehouseId) {
      const byWh = await this.prisma.carrierAccount.findFirst({
        where: { tenantId, warehouseId, active: true },
        orderBy: { isDefault: 'desc' },
      })
      if (byWh) return byWh
    }
    const settings = await this.prisma.tenantShippingSettings.findUnique({
      where: { tenantId },
    })
    if (settings?.defaultCarrierAccountId) {
      const def = await this.prisma.carrierAccount.findFirst({
        where: { id: settings.defaultCarrierAccountId, tenantId, active: true },
      })
      if (def) return def
    }
    const fallback = await this.prisma.carrierAccount.findMany({
      where: { tenantId, active: true },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    })
    const usable = fallback.find(isUsableCarrierAccount)
    if (usable) return usable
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
  }, coveredGovernorates: string[] | null = null): CarrierAccountView {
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
      coveredGovernorates,
      ...(() => {
        const c = readCredentialsStatus(r.settingsJson)
        return {
          credentialsStatus: c.status,
          credentialsCheckedAt: c.checkedAt,
          credentialsLastError: c.lastError,
        }
      })(),
      intigoEnvironment:
        r.carrierKey === 'intigo' ? parseIntigoSettings(r.settingsJson).environment : null,
    }
  }
}
