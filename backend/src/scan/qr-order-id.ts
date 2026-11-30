import { createHash } from 'crypto'

import { parseScanCode } from '@afterlead/shared'

import type { PrismaService } from '../prisma/prisma.service'

/**
 * For the scan stations that look an order up with their own query (labelling, wave sorting): turns a scanned QR link
 * (`https://<any host>/s/<token>[?v=N]`) into the order id of THIS workspace, or null for anything else (barcode,
 * tracking number, a QR of another workspace, an unknown token). Same token → order rule as `ScanCodeResolver`.
 */
export async function qrOrderIdOf(prisma: Pick<PrismaService, 'orderScanToken'>, tenantId: string, raw: string): Promise<string | null> {
  const code = parseScanCode(raw)
  if (code.kind !== 'link' || code.tokenKind !== 'order' || !code.token) return null
  const row = await prisma.orderScanToken.findFirst({
    where: { tenantId, tokenHash: createHash('sha256').update(code.token.trim()).digest('hex') },
    select: { orderId: true },
  })
  return row?.orderId ?? null
}
