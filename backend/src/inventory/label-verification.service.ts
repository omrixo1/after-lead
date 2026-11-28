import { BadRequestException, Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'

/**
 * Print runs: every label print is a numbered batch (« Lot #12 ») recorded for the print history. The gate before
 * « Prêt à expédier » is the scan → send flow in `shipping/scan-dispatch`.
 */
@Injectable()
export class LabelVerificationService {
  constructor(private readonly prisma: PrismaService) {}

  /** One print run = one batch (« Lot #12 »). Numbers are sequential per workspace. */
  async createBatch(tenantId: string, createdByUserId: string | null, orderIds: string[]) {
    const ids = [...new Set(orderIds.filter(Boolean))]
    if (!ids.length) return null
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          const last = await tx.labelPrintBatch.aggregate({ where: { tenantId }, _max: { number: true } })
          const batch = await tx.labelPrintBatch.create({
            data: {
              tenantId,
              number: (last._max.number ?? 0) + 1,
              orderCount: ids.length,
              createdByUserId,
            },
            select: { id: true, number: true, orderCount: true, createdAt: true },
          })
          await tx.labelPrintBatchOrder.createMany({
            data: ids.map((orderId) => ({ batchId: batch.id, orderId })),
            skipDuplicates: true,
          })
          return batch
        })
      } catch (err) {
        // Two prints at the same time picked the same number: take the next one.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue
        throw err
      }
    }
    throw new BadRequestException(apiMessage('etiquetage.batchBusy'))
  }
}
