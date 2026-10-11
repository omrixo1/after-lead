import { ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'

const DEFAULT_DELIVERY_FAILURE_REASONS = [
  'Injoignable',
  "Client a changé d'avis",
  'Produit non conforme',
  'Client non sérieux',
  'Client ne répond pas à la date prévue de livraison',
]

@Injectable()
export class DeliveryReasonsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string) {
    await this.ensureDefaults(tenantId)
    return this.prisma.deliveryFailureReason.findMany({
      where: { tenantId },
      orderBy: [{ createdAt: 'asc' }, { label: 'asc' }],
    })
  }

  async create(tenantId: string, label: string, createdById?: string | null) {
    const clean = this.normalizeLabel(label)
    try {
      return await this.prisma.deliveryFailureReason.create({
        data: { tenantId, label: clean, createdById: createdById ?? null },
      })
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Ce motif existe déjà.')
      }
      throw e
    }
  }

  async update(tenantId: string, id: string, label: string) {
    const existing = await this.prisma.deliveryFailureReason.findFirst({ where: { id, tenantId } })
    if (!existing) throw new NotFoundException('Motif introuvable.')
    const clean = this.normalizeLabel(label)
    try {
      return await this.prisma.deliveryFailureReason.update({
        where: { id },
        data: { label: clean },
      })
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Ce motif existe déjà.')
      }
      throw e
    }
  }

  async remove(tenantId: string, id: string) {
    const existing = await this.prisma.deliveryFailureReason.findFirst({ where: { id, tenantId } })
    if (!existing) throw new NotFoundException('Motif introuvable.')
    await this.prisma.deliveryFailureReason.delete({ where: { id } })
    return { ok: true }
  }

  private async ensureDefaults(tenantId: string) {
    await this.prisma.deliveryFailureReason.createMany({
      data: DEFAULT_DELIVERY_FAILURE_REASONS.map((label) => ({ tenantId, label })),
      skipDuplicates: true,
    })
  }

  private normalizeLabel(label: string) {
    return label.trim().replace(/\s+/g, ' ')
  }
}
