import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import {
  LabelFormat,
  MembershipRole,
  Prisma,
  ShippingMode,
} from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'

export type ShippingSettingsView = {
  mode: ShippingMode
  dailyCutoffTime: string
  labelFormat: LabelFormat
  defaultCarrierAccountId: string | null
  senderName: string | null
  senderPhone: string | null
  senderAddress: string | null
  senderCity: string | null
  senderGov: string | null
}

const MANAGERS = new Set<MembershipRole>([MembershipRole.OWNER, MembershipRole.TENANT_ADMIN])

@Injectable()
export class ShippingSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSettings(tenantId: string): Promise<ShippingSettingsView> {
    const row = await this.prisma.tenantShippingSettings.upsert({
      where: { tenantId },
      create: { tenantId, updatedAt: new Date() },
      update: {},
    })
    return this.toView(row)
  }

  async patchSettings(
    tenantId: string,
    patch: Partial<ShippingSettingsView>,
    role: MembershipRole,
  ): Promise<ShippingSettingsView> {
    if (!MANAGERS.has(role)) {
      throw new ForbiddenException('Réservé aux administrateurs')
    }
    if (patch.defaultCarrierAccountId) {
      const acc = await this.prisma.carrierAccount.findFirst({
        where: { id: patch.defaultCarrierAccountId, tenantId, active: true },
      })
      if (!acc) throw new NotFoundException('Compte transporteur introuvable')
    }
    if (patch.dailyCutoffTime && !/^\d{2}:\d{2}$/.test(patch.dailyCutoffTime)) {
      throw new BadRequestException('Format cutoff invalide (HH:mm)')
    }
    const data: Prisma.TenantShippingSettingsUpdateInput = {}
    if (patch.mode != null) data.mode = patch.mode
    if (patch.dailyCutoffTime != null) data.dailyCutoffTime = patch.dailyCutoffTime
    if (patch.labelFormat != null) data.labelFormat = patch.labelFormat
    if (patch.defaultCarrierAccountId !== undefined) {
      data.defaultCarrierAccount = patch.defaultCarrierAccountId
        ? { connect: { id: patch.defaultCarrierAccountId } }
        : { disconnect: true }
    }
    if (patch.senderName !== undefined) data.senderName = patch.senderName
    if (patch.senderPhone !== undefined) data.senderPhone = patch.senderPhone
    if (patch.senderAddress !== undefined) data.senderAddress = patch.senderAddress
    if (patch.senderCity !== undefined) data.senderCity = patch.senderCity
    if (patch.senderGov !== undefined) data.senderGov = patch.senderGov

    const row = await this.prisma.tenantShippingSettings.upsert({
      where: { tenantId },
      create: {
        tenantId,
        mode: patch.mode ?? ShippingMode.SIMPLE,
        dailyCutoffTime: patch.dailyCutoffTime ?? '16:00',
        labelFormat: patch.labelFormat ?? LabelFormat.A6_THERMAL,
        defaultCarrierAccountId: patch.defaultCarrierAccountId ?? null,
        senderName: patch.senderName ?? null,
        senderPhone: patch.senderPhone ?? null,
        senderAddress: patch.senderAddress ?? null,
        senderCity: patch.senderCity ?? null,
        senderGov: patch.senderGov ?? null,
        updatedAt: new Date(),
      },
      update: { ...data, updatedAt: new Date() },
    })
    return this.toView(row)
  }

  /**
   * Calcule la date d’enlèvement selon le cutoff (heure locale du `now` fourni).
   * Après cutoff → J+1 (minuit local).
   */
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
    mode: ShippingMode
    dailyCutoffTime: string
    labelFormat: LabelFormat
    defaultCarrierAccountId: string | null
    senderName: string | null
    senderPhone: string | null
    senderAddress: string | null
    senderCity: string | null
    senderGov: string | null
  }): ShippingSettingsView {
    return {
      mode: row.mode,
      dailyCutoffTime: row.dailyCutoffTime,
      labelFormat: row.labelFormat,
      defaultCarrierAccountId: row.defaultCarrierAccountId,
      senderName: row.senderName,
      senderPhone: row.senderPhone,
      senderAddress: row.senderAddress,
      senderCity: row.senderCity,
      senderGov: row.senderGov,
    }
  }
}
