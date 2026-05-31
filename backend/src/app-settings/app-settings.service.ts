import { BadRequestException, Injectable } from '@nestjs/common'
import { Prisma, type FulfillmentType, type OrderStatus, type PackStatus } from '@prisma/client'
import { createHash, randomBytes } from 'node:crypto'

import { isPrismaMissingColumn } from '../common/prisma-compat'
import { PrismaService } from '../prisma/prisma.service'

import {
  COD_DISQUALIFICATION_REASON_PRESETS,
  COD_DISQUALIFICATION_REASON_SLUGS,
  DEFAULT_COD_DISQUALIFICATION_REASON_SLUGS,
} from './cod-disqualification-reason-presets'
import { isValidCodSettingsValueSlug } from './cod-settings-value-slug'
import {
  COD_MARK_MENU_DEFAULT_LABELS,
  COD_MARK_MENU_STATUSES,
  DEFAULT_COD_ENABLED_MARK_STATUSES,
} from './cod-mark-menu-statuses'
import type { PatchCodSettingsDto } from './dto/patch-cod-settings.dto'
import type { PatchFulfillmentSettingsDto } from './dto/patch-fulfillment-settings.dto'
import type { PatchShopifyOAuthSettingsDto } from './dto/patch-shopify-oauth-settings.dto'

const MAX_COD_PURCHASE_REASONS = 100

const MAX_COD_MARK_MENU_ITEMS = 60

const MAX_COD_DISQUAL_REASON_ITEMS = 60

const MAX_MANUAL_ORDER_SOURCES = 50

const DEFAULT_MANUAL_ORDER_SOURCES = [
  'Instagram',
  'Facebook',
  'WhatsApp',
  'TikTok',
  'Téléphone',
] as const

export type CodPurchaseReasonOption = { id: string; label: string }

export type CodMarkMenuItemRow = { id: string; value: string; label: string }
export type CodDisqualReasonItemRow = { id: string; slug: string; label: string }
export type FulfillmentMode =
  | 'FULFILLMENT_CENTER'
  | 'LIVRAISON_EXTERNE'
  | 'LIVRAISON_INTERNE'
  | 'ERP_FULL_SERVICE'

const FULFILLMENT_MODE_SET = new Set<FulfillmentMode>([
  'FULFILLMENT_CENTER',
  'LIVRAISON_EXTERNE',
  'LIVRAISON_INTERNE',
  'ERP_FULL_SERVICE',
])
const FC_CONFIRMATION_MODE_SET = new Set(['INTERNAL_TEAM', 'FULFILLMENT_CENTER'])

function normalizeFcConfirmationMode(raw: string | null | undefined): string | null {
  const v = raw?.trim()
  if (!v) return null
  if (v === 'INTERNAL' || v === 'INTERNAL_TEAM') return 'INTERNAL_TEAM'
  if (v === 'FULFILLMENT_CENTER') return 'FULFILLMENT_CENTER'
  return v
}
const MAX_DEVELOPER_API_CREDENTIALS = 5

export type DeveloperApiCredentialRow = {
  id: string
  apiKey: string
  secretKey: string
  createdAt: number
}

@Injectable()
export class AppSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  private defaultDisqualLabel(slug: string): string {
    const p = COD_DISQUALIFICATION_REASON_PRESETS.find((r) => r.slug === slug)
    return p?.label ?? slug
  }

  /** Aperçu pour placeholder UI : jamais le secret complet. */
  private maskShopifyClientSecretForUi(secret: string): string {
    const s = secret.trim()
    if (!s) return ''
    if (s.length <= 8) return '•'.repeat(s.length)
    const head = s.slice(0, 4)
    const tail = s.slice(-4)
    const inner = s.length - head.length - tail.length
    const midLen = Math.min(12, Math.max(1, inner))
    return `${head}${'•'.repeat(midLen)}${tail}`
  }

  /** DB JSON → lignes menu Marquer (legacy `string[]` ou `{ id?, value, label }[]`). */
  private parseStoredMarkMenuRows(raw: unknown): CodMarkMenuItemRow[] {
    if (!Array.isArray(raw) || raw.length === 0) {
      return COD_MARK_MENU_STATUSES.map((value) => ({
        id: `m_${value}`.slice(0, 64),
        value,
        label: COD_MARK_MENU_DEFAULT_LABELS[value],
      }))
    }
    const first = raw[0]
    if (
      typeof first === 'object' &&
      first !== null &&
      'value' in first &&
      typeof (first as { value?: unknown }).value === 'string'
    ) {
      const out: CodMarkMenuItemRow[] = []
      const seen = new Set<string>()
      for (const item of raw) {
        if (!item || typeof item !== 'object') continue
        const rec = item as Record<string, unknown>
        const value = typeof rec.value === 'string' ? rec.value.trim() : ''
        const label = typeof rec.label === 'string' ? rec.label.trim() : ''
        const rawId = typeof rec.id === 'string' ? rec.id.trim().slice(0, 64) : ''
        const id = rawId.length > 0 ? rawId : `m_${value}`.slice(0, 64)
        if (
          !isValidCodSettingsValueSlug(value) ||
          label.length === 0 ||
          seen.has(value)
        ) {
          continue
        }
        seen.add(value)
        out.push({ id, value, label: label.slice(0, 200) })
      }
      if (out.length === 0) {
        return COD_MARK_MENU_STATUSES.map((value) => ({
          id: `m_${value}`.slice(0, 64),
          value,
          label: COD_MARK_MENU_DEFAULT_LABELS[value],
        }))
      }
      return out
    }
    const picked = new Set<string>()
    for (const item of raw) {
      if (typeof item === 'string' && isValidCodSettingsValueSlug(item)) picked.add(item)
    }
    if (picked.size === 0) {
      return COD_MARK_MENU_STATUSES.map((value) => ({
        id: `m_${value}`.slice(0, 64),
        value,
        label: COD_MARK_MENU_DEFAULT_LABELS[value],
      }))
    }
    return [...picked].map((value) => ({
      id: `m_${value}`.slice(0, 64),
      value,
      label:
        value in COD_MARK_MENU_DEFAULT_LABELS
          ? COD_MARK_MENU_DEFAULT_LABELS[value as keyof typeof COD_MARK_MENU_DEFAULT_LABELS]
          : value.replace(/_/g, ' '),
    }))
  }

  /** Valeur stockée → codes statuts (compat. upsert COD / anciennes lectures). */
  private normalizeStoredMarkStatuses(raw: unknown): string[] {
    return this.parseStoredMarkMenuRows(raw).map((r) => r.value)
  }

  /** Corps PATCH déjà validé — impose au moins un slug et l’ordre canonique. */
  private orderPatchMarkStatuses(input: string[]): string[] {
    const picked = new Set(input.filter((s) => isValidCodSettingsValueSlug(s)))
    if (picked.size === 0) {
      throw new BadRequestException(
        'Au moins un statut du menu « Marquer » doit rester activé.',
      )
    }
    return [...picked]
  }

  private normalizePatchMarkMenuItems(input: CodMarkMenuItemRow[]): Prisma.InputJsonValue {
    if (input.length > MAX_COD_MARK_MENU_ITEMS) {
      throw new BadRequestException(
        `Au plus ${MAX_COD_MARK_MENU_ITEMS} entrées dans le menu « Marquer ».`,
      )
    }
    const seenId = new Set<string>()
    const seenVal = new Set<string>()
    const out: CodMarkMenuItemRow[] = []
    for (const row of input) {
      const id = row.id.trim().slice(0, 64)
      const value = row.value.trim()
      const label = row.label.trim().slice(0, 200)
      if (
        id.length === 0 ||
        !isValidCodSettingsValueSlug(value) ||
        label.length === 0 ||
        seenId.has(id) ||
        seenVal.has(value)
      ) {
        continue
      }
      seenId.add(id)
      seenVal.add(value)
      out.push({ id, value, label })
    }
    if (out.length === 0) {
      throw new BadRequestException(
        'Au moins un statut du menu « Marquer » doit rester avec un libellé non vide.',
      )
    }
    return out as unknown as Prisma.InputJsonValue
  }

  /** DB JSON → lignes motifs annulation (legacy `string[]` ou `{ id?, slug, label }[]`). */
  private parseStoredDisqualReasonRows(raw: unknown): CodDisqualReasonItemRow[] {
    if (!Array.isArray(raw) || raw.length === 0) {
      return COD_DISQUALIFICATION_REASON_SLUGS.map((slug) => ({
        id: `d_${slug}`.slice(0, 64),
        slug,
        label: this.defaultDisqualLabel(slug),
      }))
    }
    const first = raw[0]
    if (
      typeof first === 'object' &&
      first !== null &&
      'slug' in first &&
      typeof (first as { slug?: unknown }).slug === 'string'
    ) {
      const out: CodDisqualReasonItemRow[] = []
      const seen = new Set<string>()
      for (const item of raw) {
        if (!item || typeof item !== 'object') continue
        const rec = item as Record<string, unknown>
        const slug = typeof rec.slug === 'string' ? rec.slug.trim() : ''
        const label = typeof rec.label === 'string' ? rec.label.trim() : ''
        const rawId = typeof rec.id === 'string' ? rec.id.trim().slice(0, 64) : ''
        const id = rawId.length > 0 ? rawId : `d_${slug}`.slice(0, 64)
        if (
          !isValidCodSettingsValueSlug(slug) ||
          label.length === 0 ||
          seen.has(slug)
        ) {
          continue
        }
        seen.add(slug)
        out.push({ id, slug, label: label.slice(0, 200) })
      }
      if (out.length === 0) {
        return COD_DISQUALIFICATION_REASON_SLUGS.map((slug) => ({
          id: `d_${slug}`.slice(0, 64),
          slug,
          label: this.defaultDisqualLabel(slug),
        }))
      }
      return out
    }
    const picked = new Set<string>()
    for (const item of raw) {
      if (typeof item === 'string' && isValidCodSettingsValueSlug(item)) {
        picked.add(item)
      }
    }
    if (picked.size === 0) {
      return COD_DISQUALIFICATION_REASON_SLUGS.map((slug) => ({
        id: `d_${slug}`.slice(0, 64),
        slug,
        label: this.defaultDisqualLabel(slug),
      }))
    }
    return [...picked].map((slug) => ({
      id: `d_${slug}`.slice(0, 64),
      slug,
      label: this.defaultDisqualLabel(slug),
    }))
  }

  private normalizeStoredDisqualReasons(raw: unknown): string[] {
    return this.parseStoredDisqualReasonRows(raw).map((r) => r.slug)
  }

  private normalizePatchDisqualReasonItems(
    input: CodDisqualReasonItemRow[],
  ): Prisma.InputJsonValue {
    if (input.length > MAX_COD_DISQUAL_REASON_ITEMS) {
      throw new BadRequestException(
        `Au plus ${MAX_COD_DISQUAL_REASON_ITEMS} motifs d’annulation.`,
      )
    }
    const seenId = new Set<string>()
    const seenSlug = new Set<string>()
    const out: CodDisqualReasonItemRow[] = []
    for (const row of input) {
      const id = row.id.trim().slice(0, 64)
      const slug = row.slug.trim()
      const label = row.label.trim().slice(0, 200)
      if (
        id.length === 0 ||
        !isValidCodSettingsValueSlug(slug) ||
        label.length === 0 ||
        seenId.has(id) ||
        seenSlug.has(slug)
      ) {
        continue
      }
      seenId.add(id)
      seenSlug.add(slug)
      out.push({ id, slug, label })
    }
    if (out.length === 0) {
      throw new BadRequestException(
        'Au moins un motif d’annulation doit rester avec un libellé non vide.',
      )
    }
    return out as unknown as Prisma.InputJsonValue
  }

  private orderPatchDisqualReasons(input: string[]): string[] {
    const picked = new Set(input.filter((s) => isValidCodSettingsValueSlug(s)))
    if (picked.size === 0) {
      throw new BadRequestException(
        'Au moins un motif d’annulation doit rester activé.',
      )
    }
    return [...picked]
  }

  private normalizeStoredPurchaseReasons(raw: unknown): CodPurchaseReasonOption[] {
    if (!Array.isArray(raw)) return []
    const out: CodPurchaseReasonOption[] = []
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue
      const rec = item as Record<string, unknown>
      const id = typeof rec.id === 'string' ? rec.id.trim() : ''
      const label = typeof rec.label === 'string' ? rec.label.trim() : ''
      if (id.length === 0 || label.length === 0) continue
      out.push({
        id: id.slice(0, 64),
        label: label.slice(0, 200),
      })
    }
    return out
  }

  /** DB JSON → liste de libellés sources (commandes manuelles). */
  private normalizeStoredManualOrderSources(raw: unknown): string[] {
    if (!Array.isArray(raw) || raw.length === 0) {
      return [...DEFAULT_MANUAL_ORDER_SOURCES]
    }
    const seen = new Set<string>()
    const out: string[] = []
    for (const item of raw) {
      if (typeof item !== 'string') continue
      const s = item.trim().slice(0, 120)
      if (!s || seen.has(s.toLowerCase())) continue
      seen.add(s.toLowerCase())
      out.push(s)
      if (out.length >= MAX_MANUAL_ORDER_SOURCES) break
    }
    return out.length > 0 ? out : [...DEFAULT_MANUAL_ORDER_SOURCES]
  }

  private normalizePatchManualOrderSources(input: string[]): Prisma.InputJsonValue {
    const seen = new Set<string>()
    const out: string[] = []
    for (const raw of input) {
      if (typeof raw !== 'string') continue
      const s = raw.trim().slice(0, 120)
      if (!s || seen.has(s.toLowerCase())) continue
      seen.add(s.toLowerCase())
      out.push(s)
      if (out.length >= MAX_MANUAL_ORDER_SOURCES) break
    }
    if (out.length === 0) {
      throw new BadRequestException(
        'Au moins une source est requise (ou annulez la modification).',
      )
    }
    return out as unknown as Prisma.InputJsonValue
  }

  private normalizePatchPurchaseReasons(
    input: CodPurchaseReasonOption[],
  ): Prisma.InputJsonValue {
    if (input.length > MAX_COD_PURCHASE_REASONS) {
      throw new BadRequestException(
        `Au plus ${MAX_COD_PURCHASE_REASONS} motifs d’achat.`,
      )
    }
    const seen = new Set<string>()
    const out: CodPurchaseReasonOption[] = []
    for (const row of input) {
      const id = row.id.trim().slice(0, 64)
      const label = row.label.trim().slice(0, 200)
      if (!id || !label || seen.has(id)) continue
      seen.add(id)
      out.push({ id, label })
    }
    return out as unknown as Prisma.InputJsonValue
  }

  private async ensureRow(tenantId: string): Promise<void> {
    await this.prisma.appSettings.upsert({
      where: { tenantId },
      create: {
        tenantId,
        fulfillmentActiveModes: [] as Prisma.InputJsonValue,
      },
      update: {},
    })
  }

  async getCodSettings(tenantId: string): Promise<{
    codMaxCallAttempts: number
    codMarkMenuItems: CodMarkMenuItemRow[]
    codDisqualReasonItems: CodDisqualReasonItemRow[]
    codEnabledMarkStatuses: string[]
    codDisqualificationReasonSlugs: string[]
    codPurchaseReasons: CodPurchaseReasonOption[]
    codManualOrderSources: string[]
    codManualOrderDefaultDeliveryFeeTnd: number
    codManualOrderDefaultReturnFeeTnd: number
  }> {
    await this.ensureRow(tenantId)
    const row = await this.prisma.appSettings.findUniqueOrThrow({
      where: { tenantId },
    })
    const markRows = this.parseStoredMarkMenuRows(row.codEnabledMarkStatuses)
    const disqualRows = this.parseStoredDisqualReasonRows(row.codDisqualificationReasonSlugs)
    return {
      codMaxCallAttempts: row.codMaxCallAttempts,
      codMarkMenuItems: markRows,
      codDisqualReasonItems: disqualRows,
      codEnabledMarkStatuses: markRows.map((r) => r.value),
      codDisqualificationReasonSlugs: disqualRows.map((r) => r.slug),
      codPurchaseReasons: this.normalizeStoredPurchaseReasons(
        row.codPurchaseReasons,
      ),
      codManualOrderSources: this.normalizeStoredManualOrderSources(
        row.codManualOrderSources,
      ),
      codManualOrderDefaultDeliveryFeeTnd: Number(row.codManualOrderDefaultDeliveryFeeTnd ?? 0),
      codManualOrderDefaultReturnFeeTnd: Number(row.codManualOrderDefaultReturnFeeTnd ?? 0),
    }
  }

  async getCodPurchaseReasons(tenantId: string): Promise<CodPurchaseReasonOption[]> {
    await this.ensureRow(tenantId)
    const row = await this.prisma.appSettings.findUniqueOrThrow({
      where: { tenantId },
      select: { codPurchaseReasons: true },
    })
    return this.normalizeStoredPurchaseReasons(row.codPurchaseReasons)
  }

  /** Pour validation upsert COD — statuts du menu « Marquer » uniquement. */
  async getCodEnabledMarkStatuses(tenantId: string): Promise<ReadonlySet<string>> {
    const { codEnabledMarkStatuses } = await this.getCodSettings(tenantId)
    return new Set(codEnabledMarkStatuses)
  }

  /** Motifs activés pour la modale « Annulée ». */
  async getCodEnabledDisqualificationReasonSlugs(
    tenantId: string,
  ): Promise<ReadonlySet<string>> {
    const { codDisqualificationReasonSlugs } = await this.getCodSettings(tenantId)
    return new Set(codDisqualificationReasonSlugs)
  }

  /** 0 = pas de limite (pas d’annulation automatique au plafond d’appels). */
  async getCodMaxCallAttempts(tenantId: string): Promise<number> {
    await this.ensureRow(tenantId)
    const row = await this.prisma.appSettings.findUnique({
      where: { tenantId },
    })
    return row?.codMaxCallAttempts ?? 5
  }

  /** Valeurs brutes DB pour OAuth (sans fusion .env). */
  async getShopifyOAuthStored(tenantId: string): Promise<{
    clientId: string | null
    clientSecret: string | null
  }> {
    await this.ensureRow(tenantId)
    const row = await this.prisma.appSettings.findUniqueOrThrow({
      where: { tenantId },
      select: { shopifyClientId: true, shopifyClientSecret: true },
    })
    const id = row.shopifyClientId?.trim() || null
    const secret = row.shopifyClientSecret?.trim() || null
    return { clientId: id, clientSecret: secret }
  }

  async getShopifyOAuthSettings(tenantId: string): Promise<{
    shopifyClientId: string | null
    shopifyClientSecretSet: boolean
    shopifyClientSecretMasked: string | null
  }> {
    await this.ensureRow(tenantId)
    const row = await this.prisma.appSettings.findUniqueOrThrow({
      where: { tenantId },
      select: { shopifyClientId: true, shopifyClientSecret: true },
    })
    const rawSecret = row.shopifyClientSecret?.trim() || null
    return {
      shopifyClientId: row.shopifyClientId?.trim() || null,
      shopifyClientSecretSet: !!rawSecret,
      shopifyClientSecretMasked: rawSecret
        ? this.maskShopifyClientSecretForUi(rawSecret)
        : null,
    }
  }

  async updateShopifyOAuthSettings(
    tenantId: string,
    dto: PatchShopifyOAuthSettingsDto,
  ): Promise<{
    shopifyClientId: string | null
    shopifyClientSecretSet: boolean
    shopifyClientSecretMasked: string | null
  }> {
    await this.ensureRow(tenantId)
    const data: { shopifyClientId?: string | null; shopifyClientSecret?: string | null } =
      {}
    if (dto.shopifyClientId !== undefined) {
      const t = dto.shopifyClientId.trim()
      data.shopifyClientId = t.length > 0 ? t : null
    }
    if (dto.shopifyClientSecret !== undefined) {
      const t = dto.shopifyClientSecret.trim()
      data.shopifyClientSecret = t.length > 0 ? t : null
    }
    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Aucune modification.')
    }
    const row = await this.prisma.appSettings.update({
      where: { tenantId },
      data,
      select: { shopifyClientId: true, shopifyClientSecret: true },
    })
    const rawSecret = row.shopifyClientSecret?.trim() || null
    return {
      shopifyClientId: row.shopifyClientId?.trim() || null,
      shopifyClientSecretSet: !!rawSecret,
      shopifyClientSecretMasked: rawSecret
        ? this.maskShopifyClientSecretForUi(rawSecret)
        : null,
    }
  }

  async updateCodSettings(tenantId: string, dto: PatchCodSettingsDto): Promise<{
    codMaxCallAttempts: number
    codMarkMenuItems: CodMarkMenuItemRow[]
    codDisqualReasonItems: CodDisqualReasonItemRow[]
    codEnabledMarkStatuses: string[]
    codDisqualificationReasonSlugs: string[]
    codPurchaseReasons: CodPurchaseReasonOption[]
    codManualOrderSources: string[]
    codManualOrderDefaultDeliveryFeeTnd: number
    codManualOrderDefaultReturnFeeTnd: number
  }> {
    await this.ensureRow(tenantId)
    const data: {
      codMaxCallAttempts?: number
      codEnabledMarkStatuses?: string[] | Prisma.InputJsonValue
      codDisqualificationReasonSlugs?: string[] | Prisma.InputJsonValue
      codPurchaseReasons?: Prisma.InputJsonValue
      codManualOrderSources?: Prisma.InputJsonValue
      codManualOrderDefaultDeliveryFeeTnd?: number
      codManualOrderDefaultReturnFeeTnd?: number
    } = {}
    if (dto.codMaxCallAttempts !== undefined) {
      data.codMaxCallAttempts = dto.codMaxCallAttempts
    }
    if (dto.codMarkMenuItems !== undefined) {
      data.codEnabledMarkStatuses = this.normalizePatchMarkMenuItems(dto.codMarkMenuItems)
    } else if (dto.codEnabledMarkStatuses !== undefined) {
      data.codEnabledMarkStatuses = this.orderPatchMarkStatuses(
        dto.codEnabledMarkStatuses,
      )
    }
    if (dto.codDisqualReasonItems !== undefined) {
      data.codDisqualificationReasonSlugs = this.normalizePatchDisqualReasonItems(
        dto.codDisqualReasonItems,
      )
    } else if (dto.codDisqualificationReasonSlugs !== undefined) {
      data.codDisqualificationReasonSlugs = this.orderPatchDisqualReasons(
        dto.codDisqualificationReasonSlugs,
      )
    }
    if (dto.codPurchaseReasons !== undefined) {
      data.codPurchaseReasons = this.normalizePatchPurchaseReasons(
        dto.codPurchaseReasons,
      )
    }
    if (dto.codManualOrderSources !== undefined) {
      data.codManualOrderSources = this.normalizePatchManualOrderSources(
        dto.codManualOrderSources,
      )
    }
    if (dto.codManualOrderDefaultDeliveryFeeTnd !== undefined) {
      data.codManualOrderDefaultDeliveryFeeTnd = dto.codManualOrderDefaultDeliveryFeeTnd
    }
    if (dto.codManualOrderDefaultReturnFeeTnd !== undefined) {
      data.codManualOrderDefaultReturnFeeTnd = dto.codManualOrderDefaultReturnFeeTnd
    }
    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Aucune modification.')
    }
    const row = await this.prisma.appSettings.update({
      where: { tenantId },
      data,
    })
    const markRows = this.parseStoredMarkMenuRows(row.codEnabledMarkStatuses)
    const disqualRows = this.parseStoredDisqualReasonRows(row.codDisqualificationReasonSlugs)
    return {
      codMaxCallAttempts: row.codMaxCallAttempts,
      codMarkMenuItems: markRows,
      codDisqualReasonItems: disqualRows,
      codEnabledMarkStatuses: markRows.map((r) => r.value),
      codDisqualificationReasonSlugs: disqualRows.map((r) => r.slug),
      codPurchaseReasons: this.normalizeStoredPurchaseReasons(
        row.codPurchaseReasons,
      ),
      codManualOrderSources: this.normalizeStoredManualOrderSources(
        row.codManualOrderSources,
      ),
      codManualOrderDefaultDeliveryFeeTnd: Number(row.codManualOrderDefaultDeliveryFeeTnd ?? 0),
      codManualOrderDefaultReturnFeeTnd: Number(row.codManualOrderDefaultReturnFeeTnd ?? 0),
    }
  }

  private normalizeStoredFulfillmentModes(raw: unknown): FulfillmentMode[] {
    if (!Array.isArray(raw)) return []
    const out: FulfillmentMode[] = []
    const seen = new Set<FulfillmentMode>()
    for (const item of raw) {
      if (typeof item !== 'string') continue
      if (!FULFILLMENT_MODE_SET.has(item as FulfillmentMode)) continue
      const mode = item as FulfillmentMode
      if (seen.has(mode)) continue
      seen.add(mode)
      out.push(mode)
      if (out.length >= 2) break
    }
    return out
  }

  private normalizePatchFulfillmentModes(input: string[]): FulfillmentMode[] {
    const out = this.normalizeStoredFulfillmentModes(input)
    if (out.length > 2) {
      throw new BadRequestException('Au maximum 2 modes fulfillment actifs.')
    }
    return out
  }

  private normalizeStoredDeveloperApiCredentials(
    raw: unknown,
  ): DeveloperApiCredentialRow[] {
    if (!Array.isArray(raw)) return []
    const out: DeveloperApiCredentialRow[] = []
    const seen = new Set<string>()
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue
      const rec = item as Record<string, unknown>
      const id = typeof rec.id === 'string' ? rec.id.trim() : ''
      const apiKey = typeof rec.apiKey === 'string' ? rec.apiKey.trim() : ''
      const secretKey = typeof rec.secretKey === 'string' ? rec.secretKey.trim() : ''
      const createdAt = typeof rec.createdAt === 'number' ? rec.createdAt : 0
      if (!id || !apiKey || !secretKey || !createdAt || seen.has(id)) continue
      seen.add(id)
      out.push({ id, apiKey, secretKey, createdAt })
      if (out.length >= MAX_DEVELOPER_API_CREDENTIALS) break
    }
    return out
  }

  private createSha256Token(prefix: string): string {
    const seed = `${prefix}:${Date.now()}:${randomBytes(24).toString('hex')}`
    const hash = createHash('sha256').update(seed).digest('hex')
    return `${prefix}_${hash}`
  }

  async getDeveloperApiCredentials(tenantId: string): Promise<DeveloperApiCredentialRow[]> {
    await this.ensureRow(tenantId)
    const row = await this.prisma.appSettings.findUniqueOrThrow({
      where: { tenantId },
      select: { developerApiCredentials: true },
    })
    return this.normalizeStoredDeveloperApiCredentials(row.developerApiCredentials)
  }

  async createDeveloperApiCredential(tenantId: string): Promise<DeveloperApiCredentialRow[]> {
    await this.ensureRow(tenantId)
    const current = await this.getDeveloperApiCredentials(tenantId)
    if (current.length >= MAX_DEVELOPER_API_CREDENTIALS) {
      throw new BadRequestException(`Maximum ${MAX_DEVELOPER_API_CREDENTIALS} cles atteint.`)
    }
    const nextRow: DeveloperApiCredentialRow = {
      id: `cred_${randomBytes(8).toString('hex')}`,
      apiKey: this.createSha256Token('erp'),
      secretKey: this.createSha256Token('secret'),
      createdAt: Date.now(),
    }
    const next = [nextRow, ...current].slice(0, MAX_DEVELOPER_API_CREDENTIALS)
    await this.prisma.appSettings.update({
      where: { tenantId },
      data: {
        developerApiCredentials: next as unknown as Prisma.InputJsonValue,
      },
    })
    return next
  }

  async deleteDeveloperApiCredential(
    tenantId: string,
    id: string,
  ): Promise<DeveloperApiCredentialRow[]> {
    await this.ensureRow(tenantId)
    const current = await this.getDeveloperApiCredentials(tenantId)
    const next = current.filter((row) => row.id !== id)
    if (next.length === current.length) {
      throw new BadRequestException('Cle introuvable.')
    }
    await this.prisma.appSettings.update({
      where: { tenantId },
      data: {
        developerApiCredentials: next as unknown as Prisma.InputJsonValue,
      },
    })
    return next
  }

  private decimalToNumber(value: unknown): number | null {
    if (value == null) return null
    const n = Number(value)
    return Number.isFinite(n) ? n : null
  }

  private costFieldsFromFulfillmentRow(
    row: {
      internalDeliveryCostTnd: unknown
      internalReturnCostTnd: unknown
      externalDeliveryCostTnd: unknown
      externalReturnCostTnd: unknown
      externalPackagingFeeTnd?: unknown
      deliveryPricingModel: string | null
      deliveryFeeChargedTnd: unknown
      fcHandlingFeeTnd: unknown
      fcPackagingFeeTnd: unknown
      fcConfirmationFeeTnd?: unknown
      fcDeliveryFeeTnd: unknown
      fcReturnFeeTnd: unknown
      fcStorageFeeTnd: unknown
    } | null,
  ) {
    if (!row) {
      return {
        internalDeliveryCostTnd: null,
        internalReturnCostTnd: null,
        externalDeliveryCostTnd: null,
        externalReturnCostTnd: null,
        externalPackagingFeeTnd: null,
        deliveryPricingModel: 'INCLUDED' as const,
        deliveryFeeChargedTnd: null,
        fcHandlingFeeTnd: null,
        fcPackagingFeeTnd: null,
        fcConfirmationFeeTnd: null,
        fcDeliveryFeeTnd: null,
        fcReturnFeeTnd: null,
        fcStorageFeeTnd: null,
      }
    }
    return {
      internalDeliveryCostTnd: this.decimalToNumber(row.internalDeliveryCostTnd),
      internalReturnCostTnd: this.decimalToNumber(row.internalReturnCostTnd),
      externalDeliveryCostTnd: this.decimalToNumber(row.externalDeliveryCostTnd),
      externalReturnCostTnd: this.decimalToNumber(row.externalReturnCostTnd),
      externalPackagingFeeTnd: this.decimalToNumber(row.externalPackagingFeeTnd),
      deliveryPricingModel: row.deliveryPricingModel?.trim() || 'INCLUDED',
      deliveryFeeChargedTnd: this.decimalToNumber(row.deliveryFeeChargedTnd),
      fcHandlingFeeTnd: this.decimalToNumber(row.fcHandlingFeeTnd),
      fcPackagingFeeTnd: this.decimalToNumber(row.fcPackagingFeeTnd),
      fcConfirmationFeeTnd: this.decimalToNumber(row.fcConfirmationFeeTnd),
      fcDeliveryFeeTnd: this.decimalToNumber(row.fcDeliveryFeeTnd),
      fcReturnFeeTnd: this.decimalToNumber(row.fcReturnFeeTnd),
      fcStorageFeeTnd: this.decimalToNumber(row.fcStorageFeeTnd),
    }
  }

  private fulfillmentCostPatchFromDto(dto: PatchFulfillmentSettingsDto): Prisma.FulfillmentConfigUpdateInput {
    const patch: Prisma.FulfillmentConfigUpdateInput = {}
    if (dto.internalDeliveryCostTnd !== undefined) {
      patch.internalDeliveryCostTnd = dto.internalDeliveryCostTnd
    }
    if (dto.internalReturnCostTnd !== undefined) {
      patch.internalReturnCostTnd = dto.internalReturnCostTnd
    }
    if (dto.externalDeliveryCostTnd !== undefined) {
      patch.externalDeliveryCostTnd = dto.externalDeliveryCostTnd
    }
    if (dto.externalReturnCostTnd !== undefined) {
      patch.externalReturnCostTnd = dto.externalReturnCostTnd
    }
    if (dto.externalPackagingFeeTnd !== undefined) {
      patch.externalPackagingFeeTnd = dto.externalPackagingFeeTnd
    }
    if (dto.deliveryPricingModel !== undefined) {
      patch.deliveryPricingModel = dto.deliveryPricingModel
    }
    if (dto.deliveryFeeChargedTnd !== undefined) {
      patch.deliveryFeeChargedTnd = dto.deliveryFeeChargedTnd
    }
    if (dto.fcHandlingFeeTnd !== undefined) {
      patch.fcHandlingFeeTnd = dto.fcHandlingFeeTnd
    }
    if (dto.fcPackagingFeeTnd !== undefined) {
      patch.fcPackagingFeeTnd = dto.fcPackagingFeeTnd
    }
    if (dto.fcConfirmationFeeTnd !== undefined) {
      patch.fcConfirmationFeeTnd = dto.fcConfirmationFeeTnd
    }
    if (dto.fcDeliveryFeeTnd !== undefined) {
      patch.fcDeliveryFeeTnd = dto.fcDeliveryFeeTnd
    }
    if (dto.fcReturnFeeTnd !== undefined) {
      patch.fcReturnFeeTnd = dto.fcReturnFeeTnd
    }
    if (dto.fcStorageFeeTnd !== undefined) {
      patch.fcStorageFeeTnd = dto.fcStorageFeeTnd
    }
    return patch
  }

  private fulfillmentCostScalarsForCreate(
    dto: PatchFulfillmentSettingsDto,
  ): Partial<
    Pick<
      Prisma.FulfillmentConfigUncheckedCreateInput,
      | 'internalDeliveryCostTnd'
      | 'internalReturnCostTnd'
      | 'externalDeliveryCostTnd'
      | 'externalReturnCostTnd'
      | 'externalPackagingFeeTnd'
      | 'deliveryPricingModel'
      | 'deliveryFeeChargedTnd'
      | 'fcHandlingFeeTnd'
      | 'fcPackagingFeeTnd'
      | 'fcConfirmationFeeTnd'
      | 'fcDeliveryFeeTnd'
      | 'fcReturnFeeTnd'
      | 'fcStorageFeeTnd'
    >
  > {
    const p = this.fulfillmentCostPatchFromDto(dto) as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const k of Object.keys(p)) {
      out[k] = p[k]
    }
    return out as Partial<
      Pick<
        Prisma.FulfillmentConfigUncheckedCreateInput,
        | 'internalDeliveryCostTnd'
        | 'internalReturnCostTnd'
        | 'externalDeliveryCostTnd'
        | 'externalReturnCostTnd'
        | 'externalPackagingFeeTnd'
        | 'deliveryPricingModel'
        | 'deliveryFeeChargedTnd'
        | 'fcHandlingFeeTnd'
        | 'fcPackagingFeeTnd'
        | 'fcConfirmationFeeTnd'
        | 'fcDeliveryFeeTnd'
        | 'fcReturnFeeTnd'
        | 'fcStorageFeeTnd'
      >
    >
  }

  private readonly fulfillmentConfigSettingsSelect = {
    id: true,
    tenantId: true,
    channelIntegrationId: true,
    type: true,
    fulfillmentActiveModes: true,
    fulfillmentCenterPartner: true,
    fulfillmentCenterConfirmationMode: true,
    deliveryCompanyPartner: true,
    isDefault: true,
    inventorySourceMode: true,
    shopifyInitialStockImportedAt: true,
    internalDeliveryCostTnd: true,
    internalReturnCostTnd: true,
    externalDeliveryCostTnd: true,
    externalReturnCostTnd: true,
    deliveryPricingModel: true,
    deliveryFeeChargedTnd: true,
    fcHandlingFeeTnd: true,
    fcPackagingFeeTnd: true,
    fcDeliveryFeeTnd: true,
    fcReturnFeeTnd: true,
    fcStorageFeeTnd: true,
    externalPackagingFeeTnd: true,
    fcConfirmationFeeTnd: true,
  } satisfies Prisma.FulfillmentConfigSelect

  private readonly fulfillmentConfigSettingsSelectLegacy = {
    id: true,
    tenantId: true,
    channelIntegrationId: true,
    type: true,
    fulfillmentActiveModes: true,
    fulfillmentCenterPartner: true,
    fulfillmentCenterConfirmationMode: true,
    deliveryCompanyPartner: true,
    isDefault: true,
    inventorySourceMode: true,
    shopifyInitialStockImportedAt: true,
    internalDeliveryCostTnd: true,
    internalReturnCostTnd: true,
    externalDeliveryCostTnd: true,
    externalReturnCostTnd: true,
    deliveryPricingModel: true,
    deliveryFeeChargedTnd: true,
    fcHandlingFeeTnd: true,
    fcPackagingFeeTnd: true,
    fcDeliveryFeeTnd: true,
    fcReturnFeeTnd: true,
    fcStorageFeeTnd: true,
  } satisfies Prisma.FulfillmentConfigSelect

  private async resolveFulfillmentConfigRow(
    tenantId: string,
    channelIntegrationId?: string,
  ) {
    const where = channelIntegrationId?.trim()
      ? { tenantId, channelIntegrationId: channelIntegrationId.trim() }
      : { tenantId, isDefault: true as const }

    const baseArgs = {
      where,
      ...(channelIntegrationId?.trim() ? {} : { orderBy: { id: 'asc' as const } }),
      select: this.fulfillmentConfigSettingsSelect,
    }

    try {
      return await this.prisma.fulfillmentConfig.findFirst(baseArgs)
    } catch (e) {
      if (!isPrismaMissingColumn(e)) throw e
      return this.prisma.fulfillmentConfig.findFirst({
        ...baseArgs,
        select: this.fulfillmentConfigSettingsSelectLegacy,
      })
    }
  }

  /** Modes actifs sans charger les colonnes coût optionnelles (évite 500 si migration SQL en retard). */
  async getFulfillmentActiveModes(tenantId: string): Promise<FulfillmentMode[]> {
    const tid = tenantId.trim()
    const pick = (row: { type: string; fulfillmentActiveModes: string[] } | null) =>
      this.normalizeStoredFulfillmentModes(
        row?.fulfillmentActiveModes?.length
          ? row.fulfillmentActiveModes
          : row?.type
            ? [row.type]
            : [],
      )

    const linked = await this.prisma.fulfillmentConfig.findFirst({
      where: { tenantId: tid, isDefault: true },
      orderBy: { id: 'asc' },
      select: { type: true, fulfillmentActiveModes: true },
    })
    if (linked) return pick(linked)

    const any = await this.prisma.fulfillmentConfig.findFirst({
      where: { tenantId: tid },
      orderBy: { id: 'asc' },
      select: { type: true, fulfillmentActiveModes: true },
    })
    return pick(any)
  }

  async getFulfillmentSettings(
    tenantId: string,
    channelIntegrationId?: string,
  ): Promise<{
    fulfillmentActiveModes: FulfillmentMode[]
    fulfillmentCenterPartner: string | null
    fulfillmentCenterConfirmationMode: string | null
    deliveryCompanyPartner: string | null
    internalDeliveryCostTnd: number | null
    internalReturnCostTnd: number | null
    externalDeliveryCostTnd: number | null
    externalReturnCostTnd: number | null
    externalPackagingFeeTnd: number | null
    deliveryPricingModel: string
    deliveryFeeChargedTnd: number | null
    fcHandlingFeeTnd: number | null
    fcPackagingFeeTnd: number | null
    fcConfirmationFeeTnd: number | null
    fcDeliveryFeeTnd: number | null
    fcReturnFeeTnd: number | null
    fcStorageFeeTnd: number | null
  }> {
    const row = await this.resolveFulfillmentConfigRow(tenantId, channelIntegrationId)
    if (!row) {
      return {
        fulfillmentActiveModes: [],
        fulfillmentCenterPartner: null,
        fulfillmentCenterConfirmationMode: null,
        deliveryCompanyPartner: null,
        ...this.costFieldsFromFulfillmentRow(null),
      }
    }
    return {
      fulfillmentActiveModes: this.normalizeStoredFulfillmentModes(
        row.fulfillmentActiveModes?.length
          ? row.fulfillmentActiveModes
          : row.type
            ? [row.type]
            : [],
      ),
      fulfillmentCenterPartner: row.fulfillmentCenterPartner?.trim() || null,
      fulfillmentCenterConfirmationMode:
        row.fulfillmentCenterConfirmationMode?.trim() || null,
      deliveryCompanyPartner: row.deliveryCompanyPartner?.trim() || null,
      ...this.costFieldsFromFulfillmentRow(row),
    }
  }

  private fulfillmentModeLabelFr(mode: FulfillmentType | FulfillmentMode): string {
    switch (mode) {
      case 'FULFILLMENT_CENTER':
        return 'Fulfillment'
      case 'LIVRAISON_EXTERNE':
        return 'Externe'
      case 'LIVRAISON_INTERNE':
        return 'Interne'
      default:
        return String(mode)
    }
  }

  /** Commandes / pick-pack en cours pour un mode logistique précis (boutique liée). */
  private async countInProgressForFulfillmentMode(
    tenantId: string,
    channelIntegrationId: string | undefined,
    mode: FulfillmentType,
  ): Promise<{ inProgressOrders: number; pendingPackOrders: number }> {
    const ORDER_DONE: OrderStatus[] = ['SHIPPED', 'CANCELLED', 'RETURNED']
    const PACK_DONE: PackStatus[] = ['DELIVERED', 'CANCELLED', 'HANDED_TO_CARRIER']

    const row = await this.resolveFulfillmentConfigRow(tenantId, channelIntegrationId)
    if (!row) {
      return { inProgressOrders: 0, pendingPackOrders: 0 }
    }
    const configId = row.id
    const shopIntegrationId = row.channelIntegrationId?.trim() || channelIntegrationId?.trim() || null

    const orderWhereBase: Prisma.UniversalOrderWhereInput = {
      tenantId,
      fulfillmentConfigId: configId,
      status: { notIn: ORDER_DONE },
      ...(shopIntegrationId ? { channelIntegrationId: shopIntegrationId } : {}),
    }

    const inProgressOrders = await this.prisma.universalOrder.count({
      where: {
        ...orderWhereBase,
        OR: [
          { executionFulfillmentType: mode },
          {
            packPickOrder: {
              fulfillmentType: mode,
              status: { notIn: PACK_DONE },
            },
          },
        ],
      },
    })

    const pendingPackOrders = await this.prisma.packPickOrder.count({
      where: {
        tenantId,
        fulfillmentType: mode,
        status: { notIn: PACK_DONE },
        universalOrder: {
          fulfillmentConfigId: configId,
          status: { notIn: ORDER_DONE },
          ...(shopIntegrationId ? { channelIntegrationId: shopIntegrationId } : {}),
        },
      },
    })

    return { inProgressOrders, pendingPackOrders }
  }

  /** Bloque la suppression d’une config tant qu’il reste des commandes actives liées. */
  async assertFulfillmentConfigDeletable(tenantId: string, configId: string): Promise<void> {
    const activeOrders = await this.prisma.universalOrder.count({
      where: {
        tenantId,
        fulfillmentConfigId: configId,
        status: { in: ['OPEN', 'CONFIRMED', 'SHIPPED'] },
      },
    })
    if (activeOrders > 0) {
      throw new BadRequestException(
        `Impossible de supprimer cette configuration : ${activeOrders} commande(s) active(s) y sont encore liées. Finalisez ou annulez ces commandes avant suppression.`,
      )
    }
  }

  private async assertNoInProgressOrdersForMode(
    tenantId: string,
    channelIntegrationId: string | undefined,
    mode: FulfillmentType,
  ): Promise<void> {
    const { inProgressOrders, pendingPackOrders } = await this.countInProgressForFulfillmentMode(
      tenantId,
      channelIntegrationId,
      mode,
    )
    if (inProgressOrders <= 0 && pendingPackOrders <= 0) return
    const label = this.fulfillmentModeLabelFr(mode)
    const packHint =
      pendingPackOrders > 0
        ? ` Dont ${pendingPackOrders} flux pick-pack encore actif(s).`
        : ''
    throw new BadRequestException(
      `Impossible de désactiver « ${label} » : ${inProgressOrders} commande(s) en cours utilisent encore ce mode.${packHint} Finalisez ou annulez ces commandes avant de désactiver la configuration.`,
    )
  }

  /** Commandes / file pick-pack encore actives pour la config fulfillment liée à la boutique. */
  async getFulfillmentChangeImpact(
    tenantId: string,
    channelIntegrationId?: string,
    modeFilter?: FulfillmentType,
  ): Promise<{
    inProgressOrders: number
    pendingPackOrders: number
    fulfillmentCenterInProgress: number
    hasImpact: boolean
  }> {
    const ORDER_DONE: OrderStatus[] = ['SHIPPED', 'CANCELLED', 'RETURNED']
    const PACK_DONE: PackStatus[] = ['DELIVERED', 'CANCELLED', 'HANDED_TO_CARRIER']

    const row = await this.resolveFulfillmentConfigRow(tenantId, channelIntegrationId)
    if (!row) {
      return {
        inProgressOrders: 0,
        pendingPackOrders: 0,
        fulfillmentCenterInProgress: 0,
        hasImpact: false,
      }
    }

    if (modeFilter) {
      const scoped = await this.countInProgressForFulfillmentMode(
        tenantId,
        channelIntegrationId,
        modeFilter,
      )
      const hasImpact = scoped.inProgressOrders > 0 || scoped.pendingPackOrders > 0
      return {
        inProgressOrders: scoped.inProgressOrders,
        pendingPackOrders: scoped.pendingPackOrders,
        fulfillmentCenterInProgress:
          modeFilter === 'FULFILLMENT_CENTER' ? scoped.inProgressOrders : 0,
        hasImpact,
      }
    }

    const configId = row.id
    const shopIntegrationId = row.channelIntegrationId?.trim() || channelIntegrationId?.trim() || null

    const inProgressOrders = await this.prisma.universalOrder.count({
      where: {
        tenantId,
        fulfillmentConfigId: configId,
        status: { notIn: ORDER_DONE },
      },
    })

    const pendingPackOrders = await this.prisma.packPickOrder.count({
      where: {
        tenantId,
        universalOrder: { fulfillmentConfigId: configId },
        status: { notIn: PACK_DONE },
      },
    })

    const fcWhere: Prisma.UniversalOrderWhereInput = {
      tenantId,
      status: { notIn: ORDER_DONE },
      OR: [
        { executionFulfillmentType: 'FULFILLMENT_CENTER' },
        {
          packPickOrder: {
            fulfillmentType: 'FULFILLMENT_CENTER',
            status: { notIn: PACK_DONE },
          },
        },
      ],
    }
    if (shopIntegrationId) {
      fcWhere.channelIntegrationId = shopIntegrationId
    }

    const fulfillmentCenterInProgress = await this.prisma.universalOrder.count({
      where: fcWhere,
    })

    const hasImpact = inProgressOrders > 0 || pendingPackOrders > 0
    return {
      inProgressOrders,
      pendingPackOrders,
      fulfillmentCenterInProgress,
      hasImpact,
    }
  }

  async updateFulfillmentSettings(
    tenantId: string,
    dto: PatchFulfillmentSettingsDto,
    channelIntegrationId?: string,
  ) {
    const integrationId = channelIntegrationId?.trim() || null
    if (integrationId) {
      const integration = await this.prisma.channelIntegration.findFirst({
        where: { id: integrationId, tenantId },
        select: { id: true },
      })
      if (!integration) {
        throw new BadRequestException('channelIntegrationId invalide pour ce tenant.')
      }
    }
    const current = await this.getFulfillmentSettings(tenantId, integrationId ?? undefined)
    const fulfillmentActiveModes =
      dto.fulfillmentActiveModes !== undefined
        ? this.normalizePatchFulfillmentModes(dto.fulfillmentActiveModes)
        : current.fulfillmentActiveModes
    const fulfillmentCenterPartner =
      dto.fulfillmentCenterPartner !== undefined
        ? dto.fulfillmentCenterPartner.trim() || null
        : current.fulfillmentCenterPartner
    const fulfillmentCenterConfirmationMode =
      dto.fulfillmentCenterConfirmationMode !== undefined
        ? normalizeFcConfirmationMode(dto.fulfillmentCenterConfirmationMode.trim() || null)
        : normalizeFcConfirmationMode(current.fulfillmentCenterConfirmationMode)
    const deliveryCompanyPartner =
      dto.deliveryCompanyPartner !== undefined
        ? dto.deliveryCompanyPartner.trim() || null
        : current.deliveryCompanyPartner

    if (fulfillmentActiveModes.length === 0) {
      throw new BadRequestException('Au moins un mode logistique doit rester actif.')
    }

    if (dto.fulfillmentActiveModes !== undefined) {
      const removed = current.fulfillmentActiveModes.filter(
        (m) => !fulfillmentActiveModes.includes(m),
      )
      for (const mode of removed) {
        if (mode === 'ERP_FULL_SERVICE') continue
        await this.assertNoInProgressOrdersForMode(
          tenantId,
          integrationId ?? undefined,
          mode as FulfillmentType,
        )
      }
    }

    if (
      fulfillmentActiveModes.includes('FULFILLMENT_CENTER') &&
      !fulfillmentCenterPartner
    ) {
      throw new BadRequestException(
        'Un partenaire fulfillment center est requis pour activer FULFILLMENT_CENTER.',
      )
    }
    if (
      fulfillmentCenterConfirmationMode &&
      !FC_CONFIRMATION_MODE_SET.has(fulfillmentCenterConfirmationMode)
    ) {
      throw new BadRequestException('Mode de confirmation fulfillment center invalide.')
    }
    if (
      fulfillmentActiveModes.includes('FULFILLMENT_CENTER') &&
      !fulfillmentCenterConfirmationMode
    ) {
      throw new BadRequestException(
        'Le mode de confirmation des commandes est requis pour FULFILLMENT_CENTER.',
      )
    }
    if (
      fulfillmentActiveModes.includes('LIVRAISON_EXTERNE') &&
      !deliveryCompanyPartner
    ) {
      throw new BadRequestException(
        'Une societe de livraison est requise pour activer LIVRAISON_EXTERNE.',
      )
    }

    const costPatch = this.fulfillmentCostPatchFromDto(dto)

    const data: Prisma.FulfillmentConfigUncheckedCreateInput = {
      tenantId,
      channelIntegrationId: integrationId,
      name: integrationId ? `Store ${integrationId}` : `Tenant ${tenantId} default`,
      isDefault: !integrationId,
      type: fulfillmentActiveModes[0] as never,
      fulfillmentActiveModes,
      fulfillmentCenterPartner,
      fulfillmentCenterConfirmationMode,
      deliveryCompanyPartner,
      fcName: fulfillmentCenterPartner,
      carrierName: deliveryCompanyPartner,
      ...this.fulfillmentCostScalarsForCreate(dto),
    }
    if (integrationId) {
      await this.prisma.fulfillmentConfig.upsert({
        where: { channelIntegrationId: integrationId },
        create: data,
        update: {
          type: fulfillmentActiveModes[0] as never,
          fulfillmentActiveModes,
          fulfillmentCenterPartner,
          fulfillmentCenterConfirmationMode,
          deliveryCompanyPartner,
          fcName: fulfillmentCenterPartner,
          carrierName: deliveryCompanyPartner,
          ...costPatch,
        },
      })
    } else {
      const existingDefault = await this.prisma.fulfillmentConfig.findFirst({
        where: { tenantId, isDefault: true },
        select: { id: true },
      })
      if (existingDefault) {
        await this.prisma.fulfillmentConfig.update({
          where: { id: existingDefault.id },
          data: {
            type: fulfillmentActiveModes[0] as never,
            fulfillmentActiveModes,
            fulfillmentCenterPartner,
            fulfillmentCenterConfirmationMode,
            deliveryCompanyPartner,
            fcName: fulfillmentCenterPartner,
            carrierName: deliveryCompanyPartner,
            ...costPatch,
          },
        })
      } else {
        await this.prisma.fulfillmentConfig.create({ data })
      }
    }

    await this.syncAppSettingsFulfillmentActiveModes(tenantId, fulfillmentActiveModes)

    return this.getFulfillmentSettings(tenantId, integrationId ?? undefined)
  }

  /** Miroir JSON pour ingest / scripts (évite `AppSettings` vide alors que FulfillmentConfig est à jour). */
  private async syncAppSettingsFulfillmentActiveModes(
    tenantId: string,
    modes: FulfillmentMode[],
  ): Promise<void> {
    await this.prisma.appSettings.update({
      where: { tenantId },
      data: {
        fulfillmentActiveModes: modes as unknown as Prisma.InputJsonValue,
      },
    })
  }

  async deleteFulfillmentSettings(
    tenantId: string,
    channelIntegrationId?: string,
  ): Promise<{ ok: true }> {
    const integrationId = channelIntegrationId?.trim() || null
    const row = await this.resolveFulfillmentConfigRow(tenantId, integrationId ?? undefined)
    if (!row) {
      throw new BadRequestException('Configuration fulfillment introuvable.')
    }
    await this.assertFulfillmentConfigDeletable(tenantId, row.id)
    await this.prisma.fulfillmentConfig.delete({ where: { id: row.id } })
    return { ok: true }
  }

  async listFulfillmentSettingsForTenant(tenantId: string): Promise<
    Array<{
      channelIntegrationId: string | null
      fulfillmentActiveModes: FulfillmentMode[]
      fulfillmentCenterPartner: string | null
      fulfillmentCenterConfirmationMode: string | null
      deliveryCompanyPartner: string | null
      isDefault: boolean
      internalDeliveryCostTnd: number | null
      internalReturnCostTnd: number | null
      externalDeliveryCostTnd: number | null
      externalReturnCostTnd: number | null
      externalPackagingFeeTnd: number | null
      deliveryPricingModel: string
      deliveryFeeChargedTnd: number | null
      fcHandlingFeeTnd: number | null
      fcPackagingFeeTnd: number | null
      fcConfirmationFeeTnd: number | null
      fcDeliveryFeeTnd: number | null
      fcReturnFeeTnd: number | null
      fcStorageFeeTnd: number | null
    }>
  > {
    const rows = await this.prisma.fulfillmentConfig.findMany({
      where: { tenantId },
      orderBy: [{ isDefault: 'desc' }, { id: 'asc' }],
      select: {
        channelIntegrationId: true,
        type: true,
        fulfillmentActiveModes: true,
        fulfillmentCenterPartner: true,
        fulfillmentCenterConfirmationMode: true,
        deliveryCompanyPartner: true,
        isDefault: true,
        internalDeliveryCostTnd: true,
        internalReturnCostTnd: true,
        externalDeliveryCostTnd: true,
        externalReturnCostTnd: true,
        externalPackagingFeeTnd: true,
        deliveryPricingModel: true,
        deliveryFeeChargedTnd: true,
        fcHandlingFeeTnd: true,
        fcPackagingFeeTnd: true,
        fcConfirmationFeeTnd: true,
        fcDeliveryFeeTnd: true,
        fcReturnFeeTnd: true,
        fcStorageFeeTnd: true,
      },
    })
    return rows.map((row) => ({
      channelIntegrationId: row.channelIntegrationId,
      fulfillmentActiveModes: this.normalizeStoredFulfillmentModes(
        row.fulfillmentActiveModes?.length
          ? row.fulfillmentActiveModes
          : row.type
            ? [row.type]
            : [],
      ),
      fulfillmentCenterPartner: row.fulfillmentCenterPartner?.trim() || null,
      fulfillmentCenterConfirmationMode:
        row.fulfillmentCenterConfirmationMode?.trim() || null,
      deliveryCompanyPartner: row.deliveryCompanyPartner?.trim() || null,
      isDefault: row.isDefault,
      ...this.costFieldsFromFulfillmentRow(row),
    }))
  }

  async listFulfillmentPartnerRateCards(): Promise<
    Array<{
      partnerId: string
      partnerKind: string
      displayName: string
      internalDeliveryCostTnd: number | null
      internalReturnCostTnd: number | null
      externalDeliveryCostTnd: number | null
      externalReturnCostTnd: number | null
      externalPackagingFeeTnd: number | null
      deliveryPricingModel: string | null
      deliveryFeeChargedTnd: number | null
      fcHandlingFeeTnd: number | null
      fcPackagingFeeTnd: number | null
      fcConfirmationFeeTnd: number | null
      fcDeliveryFeeTnd: number | null
      fcReturnFeeTnd: number | null
      fcStorageFeeTnd: number | null
    }>
  > {
    const rows = await this.prisma.fulfillmentPartnerRateCard.findMany({
      orderBy: [{ partnerKind: 'asc' }, { displayName: 'asc' }],
    })
    return rows.map((row) => this.rateCardFromRow(row))
  }

  private rateCardFromRow(row: {
    partnerId: string
    partnerKind: string
    displayName: string
    internalDeliveryCostTnd: unknown
    internalReturnCostTnd: unknown
    externalDeliveryCostTnd: unknown
    externalReturnCostTnd: unknown
    externalPackagingFeeTnd: unknown
    deliveryPricingModel: string | null
    deliveryFeeChargedTnd: unknown
    fcHandlingFeeTnd: unknown
    fcPackagingFeeTnd: unknown
    fcConfirmationFeeTnd: unknown
    fcDeliveryFeeTnd: unknown
    fcReturnFeeTnd: unknown
    fcStorageFeeTnd: unknown
  }) {
    return {
      partnerId: row.partnerId,
      partnerKind: row.partnerKind,
      displayName: row.displayName,
      internalDeliveryCostTnd: this.decimalToNumber(row.internalDeliveryCostTnd),
      internalReturnCostTnd: this.decimalToNumber(row.internalReturnCostTnd),
      externalDeliveryCostTnd: this.decimalToNumber(row.externalDeliveryCostTnd),
      externalReturnCostTnd: this.decimalToNumber(row.externalReturnCostTnd),
      externalPackagingFeeTnd: this.decimalToNumber(row.externalPackagingFeeTnd),
      deliveryPricingModel: row.deliveryPricingModel?.trim() || null,
      deliveryFeeChargedTnd: this.decimalToNumber(row.deliveryFeeChargedTnd),
      fcHandlingFeeTnd: this.decimalToNumber(row.fcHandlingFeeTnd),
      fcPackagingFeeTnd: this.decimalToNumber(row.fcPackagingFeeTnd),
      fcConfirmationFeeTnd: this.decimalToNumber(row.fcConfirmationFeeTnd),
      fcDeliveryFeeTnd: this.decimalToNumber(row.fcDeliveryFeeTnd),
      fcReturnFeeTnd: this.decimalToNumber(row.fcReturnFeeTnd),
      fcStorageFeeTnd: this.decimalToNumber(row.fcStorageFeeTnd),
    }
  }
}
