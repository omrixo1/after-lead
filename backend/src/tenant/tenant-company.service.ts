import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common'
import { ModuleRef } from '@nestjs/core'
import { MembershipRole, Prisma } from '@prisma/client'
import { carrierAddressLine, isSenderAddressComplete, usableLogoUrl } from '@afterlead/shared'

import { PrismaService } from '../prisma/prisma.service'
import { IntigoService } from '../shipping/intigo/intigo.service'
import { normalizeDocumentLocale, readDocumentLocale, type DocumentLocale } from './document-locale'
import type { UpdateTenantCompanyDto } from './dto/update-tenant-company.dto'
import { requireStoredLogoUrl } from './logo-url'
import { pickWorkspaceLogo, workspaceLogoFromAppearance } from './workspace-logo'

const MANAGERS = new Set<MembershipRole>([MembershipRole.OWNER, MembershipRole.TENANT_ADMIN])

export type TenantCompanyView = {
  legalName: string | null
  tradeName: string | null
  logo: string | null
  taxId: string | null
  rne: string | null
  phone: string | null
  email: string | null
  website: string | null
  address: string | null
  city: string | null
  governorate: string | null
  postalCode: string | null
  vatRate: number
  documentLocale: DocumentLocale
  /** Champs requis pour imprimer une étiquette. */
  senderReady: boolean
  /** FR labels (older clients); the app translates `missingSenderFieldKeys`. */
  missingSenderFields: string[]
  missingSenderFieldKeys: SenderField[]
}

export type SenderField = 'tradeName' | 'phone' | 'address'

const SENDER_FIELD_LABELS_FR: Record<SenderField, string> = {
  tradeName: 'Nom commercial',
  phone: 'Téléphone',
  address: 'Adresse',
}

function clean(value: string | null | undefined): string | null {
  const t = value?.trim() ?? ''
  return t || null
}

async function cleanLogo(value: string | null | undefined): Promise<string | null> {
  return requireStoredLogoUrl(value)
}

@Injectable()
export class TenantCompanyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly moduleRef: ModuleRef,
  ) {}

  private scheduleIntigoPickupSync(tenantId: string) {
    try {
      const intigo = this.moduleRef.get(IntigoService, { strict: false })
      intigo?.schedulePickupSync(tenantId)
    } catch {
      /* ShippingModule absent in some unit tests */
    }
  }

  async get(tenantId: string): Promise<TenantCompanyView> {
    const row =
      (await this.prisma.tenantCompany.findUnique({ where: { tenantId } })) ??
      (await this.prisma.tenantCompany.upsert({
        where: { tenantId },
        create: { tenantId, updatedAt: new Date() },
        update: {},
      }))
    const view = this.toView(row)
    const warehouse = await this.prisma.warehouse.findFirst({
      where: { tenantId, isDefault: true, archivedAt: null },
      select: { governorate: true, city: true, address: true },
    })
    if (this.warehouseAddressReady(warehouse) && view.missingSenderFieldKeys.includes('address')) {
      const keys = view.missingSenderFieldKeys.filter((k) => k !== 'address')
      return {
        ...view,
        senderReady: keys.length === 0,
        missingSenderFieldKeys: keys,
        missingSenderFields: keys.map((key) => SENDER_FIELD_LABELS_FR[key]),
      }
    }
    return view
  }

  /** True when labels can print an address: warehouse first, else company. */
  async senderAddressReady(tenantId: string, warehouseId?: string | null): Promise<boolean> {
    const sender = await this.resolveSender(tenantId, warehouseId, null)
    return Boolean(sender.address.trim())
  }

  async patch(
    tenantId: string,
    dto: UpdateTenantCompanyDto,
    role: MembershipRole,
  ): Promise<TenantCompanyView> {
    if (!MANAGERS.has(role)) {
      throw new ForbiddenException('Réservé aux administrateurs')
    }
    if (dto.vatRate != null && (dto.vatRate < 0 || dto.vatRate > 100)) {
      throw new BadRequestException('Taux TVA invalide (0–100)')
    }

    const data: Prisma.TenantCompanyUpdateInput = {}
    if (dto.legalName !== undefined) data.legalName = clean(dto.legalName)
    if (dto.tradeName !== undefined) data.tradeName = clean(dto.tradeName)
    if (dto.logo !== undefined) data.logo = await cleanLogo(dto.logo)
    if (dto.taxId !== undefined) data.taxId = clean(dto.taxId)
    if (dto.rne !== undefined) data.rne = clean(dto.rne)
    if (dto.phone !== undefined) data.phone = clean(dto.phone)
    if (dto.email !== undefined) data.email = clean(dto.email)
    if (dto.website !== undefined) data.website = clean(dto.website)
    if (dto.address !== undefined) data.address = clean(dto.address)
    if (dto.city !== undefined) data.city = clean(dto.city)
    if (dto.governorate !== undefined) data.governorate = clean(dto.governorate)
    if (dto.postalCode !== undefined) data.postalCode = clean(dto.postalCode)
    if (dto.vatRate !== undefined) data.vatRate = new Prisma.Decimal(dto.vatRate)
    if (dto.documentLocale !== undefined) data.documentLocale = dto.documentLocale

    const row = await this.prisma.tenantCompany.upsert({
      where: { tenantId },
      create: {
        tenantId,
        legalName: clean(dto.legalName),
        tradeName: clean(dto.tradeName),
        logo: dto.logo !== undefined ? await cleanLogo(dto.logo) : null,
        taxId: clean(dto.taxId),
        rne: clean(dto.rne),
        phone: clean(dto.phone),
        email: clean(dto.email),
        website: clean(dto.website),
        address: clean(dto.address),
        city: clean(dto.city),
        governorate: clean(dto.governorate),
        postalCode: clean(dto.postalCode),
        vatRate: dto.vatRate != null ? new Prisma.Decimal(dto.vatRate) : undefined,
        documentLocale: dto.documentLocale,
        updatedAt: new Date(),
      },
      update: { ...data, updatedAt: new Date() },
    })
    if (
      dto.address !== undefined ||
      dto.city !== undefined ||
      dto.governorate !== undefined
    ) {
      this.scheduleIntigoPickupSync(tenantId)
    }
    return this.toView(row)
  }

  documentLocale(tenantId: string): Promise<DocumentLocale> {
    return readDocumentLocale(this.prisma, tenantId)
  }

  /** Warehouse address usable as sender: gouvernorat + délégation. Street is optional. */
  warehouseAddressReady(wh: {
    governorate?: string | null
    city?: string | null
    address?: string | null
  } | null): boolean {
    return isSenderAddressComplete(wh)
  }

  /**
   * Expéditeur pour étiquettes / sync.
   * Labels use the warehouse address (Réglages › Stock & entrepôts) when it is filled,
   * else the company address. Brand name / logo / MF still follow the boutique.
   */
  async resolveSender(
    tenantId: string,
    warehouseId?: string | null,
    boutiqueId?: string | null,
  ): Promise<{
    name: string
    phone: string
    address: string
    city: string
    gov: string
    mf: string
    vatRate: number
    logo: string | null
  }> {
    const company = await this.get(tenantId)
    let name = company.tradeName?.trim() || company.legalName?.trim() || ''
    let phone = company.phone?.trim() || ''
    let address = company.address?.trim() || ''
    let city = company.city?.trim() || ''
    let gov = company.governorate?.trim() || ''
    let mf = company.taxId?.trim() || ''
    const postal = company.postalCode?.trim() || ''
    let warehouseUsed = false

    // Marque de la commande : nom / tél / adresse / logo / MF surchargent l’Entreprise.
    // Logo: boutique → Entreprise manual → Tenant.logoUrl (Shopify) → create-time appearance.
    const tenantRow = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { logoUrl: true, appearanceDefaults: true },
    })
    let logo = pickWorkspaceLogo({
      companyLogo: company.logo,
      tenantLogoUrl: tenantRow?.logoUrl,
      appearanceLogo: workspaceLogoFromAppearance(tenantRow?.appearanceDefaults),
    })
    if (boutiqueId) {
      const boutique = await this.prisma.boutique.findFirst({
        where: { id: boutiqueId, tenantId },
        select: {
          name: true,
          labelName: true,
          senderPhone: true,
          senderAddress: true,
          senderMf: true,
          logo: true,
        },
      })
      if (boutique) {
        // Multi-brand: labelName first, else boutique name (never leave company tradeName
        // like « Naturea » on a Vea order whose boutique has no labelName override).
        const brand = boutique.labelName?.trim() || boutique.name?.trim()
        if (brand) name = brand
        if (boutique.senderPhone?.trim()) phone = boutique.senderPhone.trim()
        if (boutique.senderAddress?.trim() && !warehouseUsed) {
          address = boutique.senderAddress.trim()
          city = ''
          gov = ''
        }
        if (boutique.senderMf?.trim()) mf = boutique.senderMf.trim()
        const boutiqueLogo = usableLogoUrl(boutique.logo)
        if (boutiqueLogo) logo = boutiqueLogo
      }
    }

    const wh = await this.prisma.warehouse.findFirst({
      where: warehouseId
        ? { id: warehouseId, tenantId }
        : { tenantId, isDefault: true, archivedAt: null },
      select: {
        phone: true,
        address: true,
        city: true,
        governorate: true,
      },
    })
    if (this.warehouseAddressReady(wh)) {
      city = wh!.city!.trim()
      gov = wh!.governorate!.trim()
      address = carrierAddressLine(wh!.address, city, gov)
      warehouseUsed = true
      if (wh!.phone?.trim()) phone = wh!.phone.trim()
    }

    const warehouseZoneOnly = warehouseUsed && !wh?.address?.trim()
    const addrParts = warehouseZoneOnly
      ? [address, postal].filter(Boolean)
      : [address, city, gov, postal].filter(Boolean)
    return {
      name,
      phone,
      address: addrParts.join(', '),
      city,
      gov,
      mf,
      vatRate: company.vatRate,
      logo,
    }
  }

  assertSenderReady(sender: {
    name: string
    phone: string
    address: string
    mf: string
  }): void {
    const missing = this.missingFields(sender)
    if (missing.length) {
      throw new BadRequestException(
        `Complétez les infos Entreprise (${missing.join(', ')}) dans Réglages → Entreprise`,
      )
    }
  }

  private missingFields(s: {
    name?: string | null
    phone?: string | null
    address?: string | null
    mf?: string | null
    taxId?: string | null
  }): string[] {
    return this.missingFieldKeys(s).map((key) => SENDER_FIELD_LABELS_FR[key])
  }

  private missingFieldKeys(s: { name?: string | null; phone?: string | null; address?: string | null }): SenderField[] {
    const missing: SenderField[] = []
    if (!s.name?.trim()) missing.push('tradeName')
    if (!s.phone?.trim()) missing.push('phone')
    if (!s.address?.trim()) missing.push('address')
    return missing
  }

  private toView(row: {
    legalName: string | null
    tradeName: string | null
    logo: string | null
    taxId: string | null
    rne: string | null
    phone: string | null
    email: string | null
    website: string | null
    address: string | null
    city: string | null
    governorate: string | null
    postalCode: string | null
    vatRate: Prisma.Decimal | number
    documentLocale?: string | null
  }): TenantCompanyView {
    const name = row.tradeName?.trim() || row.legalName?.trim() || ''
    const addrParts = [
      row.address?.trim(),
      row.city?.trim(),
      row.governorate?.trim(),
      row.postalCode?.trim(),
    ].filter(Boolean)
    const missingKeys = this.missingFieldKeys({
      name,
      phone: row.phone,
      address: addrParts.join(', '),
    })
    return {
      legalName: row.legalName,
      tradeName: row.tradeName,
      logo: usableLogoUrl(row.logo),
      taxId: row.taxId,
      rne: row.rne,
      phone: row.phone,
      email: row.email,
      website: row.website,
      address: row.address,
      city: row.city,
      governorate: row.governorate,
      postalCode: row.postalCode,
      vatRate: Number(row.vatRate) || 19,
      documentLocale: normalizeDocumentLocale(row.documentLocale),
      senderReady: missingKeys.length === 0,
      missingSenderFields: missingKeys.map((key) => SENDER_FIELD_LABELS_FR[key]),
      missingSenderFieldKeys: missingKeys,
    }
  }
}
