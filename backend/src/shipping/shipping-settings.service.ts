import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import {
  LabelFormat,
  MembershipRole,
  PrintMode,
  Prisma,
} from '@prisma/client'

import { courierNoteChipsFromAppearance, sanitizeCourierNoteChips } from '@afterlead/shared'

import { apiMessage } from '../common/api-text'
import { SCHEDULE_LEAD_DAYS_DEFAULT, SCHEDULE_LEAD_DAYS_MAX, clampLeadDays } from '../orders/scheduled-delivery'
import { PrismaService } from '../prisma/prisma.service'

/** Réglages livraison (label options) — l’expéditeur / TVA sont dans TenantCompany. */
export type ShippingSettingsView = {
  dailyCutoffTime: string
  labelFormat: LabelFormat
  /** BROWSER = iframe print ; PDF = téléchargement Playwright. */
  printMode: PrintMode
  defaultCarrierAccountId: string | null
  showHtVat: boolean
  /** MF dans le bloc Expéditeur de l'étiquette (défaut false). */
  showTaxIdOnLabel: boolean
  packageOpenDefault: boolean
  labelDecimals: number
  /** Seuil TND pour flag « Écart de coût » (|API − estimé|). */
  costDiscrepancyThresholdTnd: number
  lotsEnabled: boolean
  /** true = appliquer lotsDefaultCapacity ; false = lots illimités. */
  lotsCapacityLimited: boolean
  lotsDefaultCapacity: number
  lotsGroupByGovernorate: boolean
  lotsAutoPrintOnClose: boolean
  lotsVerifyRequiredOnPickup: boolean
  /** Agents : autoriser « Mettre en lot » sans scan (défaut false). */
  lotsAllowManualAttachForAgents: boolean
  /** Colis prêts : vérifier chaque étiquette par scan avant « Prêt à expédier » (défaut true). */
  verifyLabelsByScan: boolean
  /** « Livrer plus tard »: release to Préparation X day(s) before the delivery date (0–7, default 1). */
  scheduledPrepLeadDays: number
  /** Quick chips under « Note livreur » (Réglages › Livraison). */
  courierNoteChips: string[]
}

const MANAGERS = new Set<MembershipRole>([MembershipRole.OWNER, MembershipRole.TENANT_ADMIN])

@Injectable()
export class ShippingSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Read-only path: findUnique (not upsert). Upsert-on-every-read was ~0.8–1.3 s on the
   * pooler and showed up on every Expédition state() call.
   */
  async getSettings(tenantId: string): Promise<ShippingSettingsView> {
    let row = await this.prisma.tenantShippingSettings.findUnique({ where: { tenantId } })
    if (!row) {
      row = await this.prisma.tenantShippingSettings.create({
        data: { tenantId, updatedAt: new Date() },
      })
    }
    return this.toView(row, await this.chipsOf(tenantId))
  }

  private async chipsOf(tenantId: string): Promise<string[]> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { appearanceDefaults: true },
    })
    return courierNoteChipsFromAppearance(tenant?.appearanceDefaults)
  }

  async patchSettings(
    tenantId: string,
    patch: Partial<ShippingSettingsView>,
    role: MembershipRole,
  ): Promise<ShippingSettingsView> {
    if (!MANAGERS.has(role)) {
      throw new ForbiddenException(apiMessage('shipping.adminOnly'))
    }
    if (patch.defaultCarrierAccountId === null) {
      // The default livreur is required: it can be replaced, never removed.
      throw new BadRequestException(apiMessage('shipping.defaultCarrierRequired'))
    }
    if (patch.defaultCarrierAccountId) {
      const acc = await this.prisma.carrierAccount.findFirst({
        where: { id: patch.defaultCarrierAccountId, tenantId, active: true },
      })
      if (!acc) throw new NotFoundException(apiMessage('shipping.carrierAccountNotFound'))
    }
    if (patch.dailyCutoffTime && !/^\d{2}:\d{2}$/.test(patch.dailyCutoffTime)) {
      throw new BadRequestException(apiMessage('shipping.invalidCutoff'))
    }
    if (patch.labelDecimals != null && patch.labelDecimals !== 2 && patch.labelDecimals !== 3) {
      throw new BadRequestException(apiMessage('shipping.decimals2or3'))
    }
    if (
      patch.costDiscrepancyThresholdTnd != null &&
      (!Number.isFinite(patch.costDiscrepancyThresholdTnd) || patch.costDiscrepancyThresholdTnd < 0)
    ) {
      throw new BadRequestException(apiMessage('shipping.invalidCostVariance'))
    }
    if (
      patch.lotsDefaultCapacity != null &&
      (!Number.isFinite(patch.lotsDefaultCapacity) ||
        patch.lotsDefaultCapacity < 1 ||
        patch.lotsDefaultCapacity > 500)
    ) {
      throw new BadRequestException(apiMessage('shipping.lotCapacityRange'))
    }

    const data: Prisma.TenantShippingSettingsUpdateInput = {}
    if (patch.dailyCutoffTime != null) data.dailyCutoffTime = patch.dailyCutoffTime
    if (patch.labelFormat != null) data.labelFormat = patch.labelFormat
    if (patch.printMode != null) {
      if (patch.printMode !== PrintMode.BROWSER && patch.printMode !== PrintMode.PDF) {
        throw new BadRequestException(apiMessage('shipping.invalidPrintMode'))
      }
      data.printMode = patch.printMode
    }
    if (patch.defaultCarrierAccountId !== undefined) {
      data.defaultCarrierAccount = patch.defaultCarrierAccountId
        ? { connect: { id: patch.defaultCarrierAccountId } }
        : { disconnect: true }
    }
    if (patch.showHtVat !== undefined) data.showHtVat = patch.showHtVat
    if (patch.showTaxIdOnLabel !== undefined) data.showTaxIdOnLabel = patch.showTaxIdOnLabel === true
    if (patch.packageOpenDefault !== undefined) data.packageOpenDefault = patch.packageOpenDefault
    if (patch.labelDecimals !== undefined) data.labelDecimals = patch.labelDecimals
    if (patch.costDiscrepancyThresholdTnd !== undefined) {
      data.costDiscrepancyThresholdTnd = patch.costDiscrepancyThresholdTnd
    }
    if (patch.lotsEnabled !== undefined) data.lotsEnabled = patch.lotsEnabled
    if (patch.lotsCapacityLimited !== undefined) {
      data.lotsCapacityLimited = patch.lotsCapacityLimited
    }
    if (patch.lotsDefaultCapacity !== undefined) data.lotsDefaultCapacity = patch.lotsDefaultCapacity
    if (patch.lotsGroupByGovernorate !== undefined) {
      data.lotsGroupByGovernorate = patch.lotsGroupByGovernorate
    }
    if (patch.lotsAutoPrintOnClose !== undefined) {
      data.lotsAutoPrintOnClose = patch.lotsAutoPrintOnClose
    }
    if (patch.lotsVerifyRequiredOnPickup !== undefined) {
      data.lotsVerifyRequiredOnPickup = patch.lotsVerifyRequiredOnPickup
    }
    if (patch.lotsAllowManualAttachForAgents !== undefined) {
      data.lotsAllowManualAttachForAgents = patch.lotsAllowManualAttachForAgents
    }
    if (patch.verifyLabelsByScan !== undefined) data.verifyLabelsByScan = patch.verifyLabelsByScan
    if (patch.scheduledPrepLeadDays !== undefined) {
      const n = Number(patch.scheduledPrepLeadDays)
      if (!Number.isInteger(n) || n < 0 || n > SCHEDULE_LEAD_DAYS_MAX) {
        throw new BadRequestException(apiMessage('shipping.scheduledLeadDaysRange'))
      }
      data.scheduledPrepLeadDays = n
    }

    if (patch.courierNoteChips !== undefined) {
      const chips = sanitizeCourierNoteChips(patch.courierNoteChips, false)
      const tenant = await this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { appearanceDefaults: true },
      })
      const prev =
        tenant?.appearanceDefaults && typeof tenant.appearanceDefaults === 'object' && !Array.isArray(tenant.appearanceDefaults)
          ? (tenant.appearanceDefaults as Record<string, unknown>)
          : {}
      await this.prisma.tenant.update({
        where: { id: tenantId },
        data: { appearanceDefaults: { ...prev, courierNoteChips: chips } as Prisma.InputJsonValue },
      })
    }

    const row = await this.prisma.tenantShippingSettings.upsert({
      where: { tenantId },
      create: {
        tenantId,
        dailyCutoffTime: patch.dailyCutoffTime ?? '16:00',
        labelFormat: patch.labelFormat ?? LabelFormat.A6_THERMAL,
        printMode: patch.printMode ?? PrintMode.BROWSER,
        defaultCarrierAccountId: patch.defaultCarrierAccountId ?? null,
        showHtVat: patch.showHtVat ?? false,
        showTaxIdOnLabel: patch.showTaxIdOnLabel === true,
        packageOpenDefault: patch.packageOpenDefault ?? true,
        labelDecimals: patch.labelDecimals ?? 3,
        costDiscrepancyThresholdTnd: patch.costDiscrepancyThresholdTnd ?? 1,
        lotsEnabled: patch.lotsEnabled ?? true,
        lotsCapacityLimited: patch.lotsCapacityLimited ?? true,
        lotsDefaultCapacity: patch.lotsDefaultCapacity ?? 30,
        lotsGroupByGovernorate: patch.lotsGroupByGovernorate ?? false,
        lotsAutoPrintOnClose: patch.lotsAutoPrintOnClose ?? true,
        lotsVerifyRequiredOnPickup: patch.lotsVerifyRequiredOnPickup ?? false,
        lotsAllowManualAttachForAgents: patch.lotsAllowManualAttachForAgents ?? false,
        verifyLabelsByScan: patch.verifyLabelsByScan ?? true,
        scheduledPrepLeadDays: (data.scheduledPrepLeadDays as number | undefined) ?? SCHEDULE_LEAD_DAYS_DEFAULT,
        updatedAt: new Date(),
      },
      update: { ...data, updatedAt: new Date() },
    })
    if (patch.defaultCarrierAccountId) {
      // The account flag follows the setting: exactly one default livreur.
      await this.prisma.carrierAccount.updateMany({
        where: { tenantId, id: { not: patch.defaultCarrierAccountId } },
        data: { isDefault: false },
      })
      await this.prisma.carrierAccount.updateMany({
        where: { tenantId, id: patch.defaultCarrierAccountId },
        data: { isDefault: true },
      })
    }
    return this.toView(row, await this.chipsOf(tenantId))
  }

  computePickupDate(cutoffHm: string, now = new Date()): Date {
    const [hh, mm] = cutoffHm.split(':').map((x) => Number(x))
    const minutesNow = now.getHours() * 60 + now.getMinutes()
    const minutesCutoff = (hh || 16) * 60 + (mm || 0)
    const pickup = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0)
    if (minutesNow >= minutesCutoff) {
      pickup.setDate(pickup.getDate() + 1)
    }
    return pickup
  }

  private toView(row: {
    dailyCutoffTime: string
    labelFormat: LabelFormat
    printMode?: PrintMode | null
    defaultCarrierAccountId: string | null
    showHtVat: boolean
    showTaxIdOnLabel?: boolean
    packageOpenDefault: boolean
    labelDecimals: number
    costDiscrepancyThresholdTnd?: { toNumber?: () => number } | number | null
    lotsEnabled?: boolean
    lotsCapacityLimited?: boolean
    lotsDefaultCapacity?: number
    lotsGroupByGovernorate?: boolean
    lotsAutoPrintOnClose?: boolean
    lotsVerifyRequiredOnPickup?: boolean
    lotsAllowManualAttachForAgents?: boolean
    verifyLabelsByScan?: boolean
    scheduledPrepLeadDays?: number
  }, chips: string[]): ShippingSettingsView {
    const threshold =
      row.costDiscrepancyThresholdTnd != null
        ? Number(row.costDiscrepancyThresholdTnd)
        : 1
    return {
      dailyCutoffTime: row.dailyCutoffTime,
      labelFormat: row.labelFormat,
      printMode: row.printMode === PrintMode.PDF ? PrintMode.PDF : PrintMode.BROWSER,
      defaultCarrierAccountId: row.defaultCarrierAccountId,
      showHtVat: row.showHtVat,
      showTaxIdOnLabel: row.showTaxIdOnLabel === true,
      packageOpenDefault: row.packageOpenDefault,
      labelDecimals: row.labelDecimals === 2 ? 2 : 3,
      costDiscrepancyThresholdTnd: Number.isFinite(threshold) ? threshold : 1,
      lotsEnabled: row.lotsEnabled ?? true,
      lotsCapacityLimited: row.lotsCapacityLimited !== false,
      lotsDefaultCapacity: row.lotsDefaultCapacity ?? 30,
      lotsGroupByGovernorate: row.lotsGroupByGovernorate ?? false,
      lotsAutoPrintOnClose: row.lotsAutoPrintOnClose ?? true,
      lotsVerifyRequiredOnPickup: row.lotsVerifyRequiredOnPickup ?? false,
      lotsAllowManualAttachForAgents: row.lotsAllowManualAttachForAgents === true,
      verifyLabelsByScan: row.verifyLabelsByScan !== false,
      scheduledPrepLeadDays: clampLeadDays(row.scheduledPrepLeadDays ?? SCHEDULE_LEAD_DAYS_DEFAULT),
      courierNoteChips: chips,
    }
  }
}
