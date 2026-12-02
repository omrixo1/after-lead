import { Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { parseScanCode } from '@afterlead/shared'

import { PrismaService } from '../prisma/prisma.service'
import { labelCodeConditions, parseLabelBarcode, pickLabelMatch } from '../shipping/label-barcode'
import { ScanTokenService } from './scan-token.service'

/**
 * The one place that turns what a scan screen received into an order. Every scan screen (Expédier, Retours, Remise
 * au livreur, Préparation, the global « Scanner ») goes through it, so the three things a label carries are accepted
 * everywhere:
 *   - the short barcode (`AL1058B`: order number + label version) and the carrier tracking number,
 *   - the QR link `https://<any host>/s/<token>[?v=N]` (token → order, server side),
 *   - an order reference (`#1058`).
 * The input is read with `parseScanCode` (AZERTY clean-up included), so a link typed by a mis-configured USB scanner is
 * recovered too.
 */

/** What the scan says about the label in hand: its version (barcode letter, `~N`, or the QR's `?v=N`). */
export type LabelRead = { version: number }

export type ResolvedOrder<O> =
  | {
      state: 'found'
      order: O
      via: 'qr' | 'code'
      /** Null: the scan names the order but not a label version (reference typed by hand, QR printed before versions). */
      read: LabelRead | null
      /** The QR token was revoked (shipment cancelled): the order is still returned, the caller decides. */
      revoked: boolean
    }
  /** A well-formed QR of ANOTHER workspace. */
  | { state: 'other_workspace' }
  | { state: 'unknown'; isLink: boolean }

type WithRequired<T extends Prisma.OrderSelect> = T & { id: true; trackingNumber: true }
/** The selected columns, plus the two the resolver itself needs. */
type OrderRow<T extends Prisma.OrderSelect> = Prisma.OrderGetPayload<{ select: T }> & { id: string; trackingNumber: string | null }

@Injectable()
export class ScanCodeResolver {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: ScanTokenService,
  ) {}

  async findOrder<T extends Prisma.OrderSelect>(
    tenantId: string,
    raw: string,
    select: T,
    opts: {
      /** More ways to match a typed code (e.g. the carrier's own number). */
      extraOr?: (lookup: string) => Prisma.OrderWhereInput[]
    } = {},
  ): Promise<ResolvedOrder<OrderRow<T>>> {
    type Row = OrderRow<T>
    const sel = { ...select, id: true, trackingNumber: true } as WithRequired<T>
    const code = parseScanCode(raw)
    if (code.kind === 'empty') return { state: 'unknown', isLink: false }

    if (code.kind === 'link') {
      // A manifest / lot QR or a link that is not ours is not an order label.
      if (code.tokenKind !== 'order' || !code.token) return { state: 'unknown', isLink: true }
      const hit = await this.tokens.lookupToken(code.token)
      if (hit.state === 'unknown') return { state: 'unknown', isLink: true }
      if (hit.tenantId !== tenantId) return { state: 'other_workspace' }
      const order = (await this.prisma.order.findFirst({
        where: { id: hit.orderId, tenantId },
        select: sel,
      })) as Row | null
      if (!order) return { state: 'unknown', isLink: true }
      return {
        state: 'found',
        order,
        via: 'qr',
        read: code.version != null ? { version: code.version } : null,
        revoked: hit.state === 'revoked',
      }
    }

    const parsed = parseLabelBarcode(code.raw)
    const extra = opts.extraOr?.(code.lookup) ?? []
    // Hot path: one indexed equality on trackingNumber (and externalNumber) before the broader OR.
    // Tracking scans are the common case on Expédier; keep select lean (caller chooses columns, no forced includes).
    const exactHits = (await this.prisma.order.findMany({
      where: {
        tenantId,
        OR: [{ trackingNumber: parsed.code }, { externalNumber: code.lookup || parsed.code }],
      },
      select: sel,
      take: 2,
    })) as Row[]
    let order = pickLabelMatch(
      exactHits as Array<Row & { status?: unknown; labelPrintedAt?: Date | null; createdAt?: Date }>,
    ) as Row | null
    if (!order) {
      const rows = (await this.prisma.order.findMany({
        where: {
          tenantId,
          OR: [...labelCodeConditions(code.raw), ...extra],
        },
        select: sel,
        take: 10,
      })) as Row[]
      order = pickLabelMatch(rows as Array<Row & { status?: unknown; labelPrintedAt?: Date | null; createdAt?: Date }>) as Row | null
    }
    if (!order) return { state: 'unknown', isLink: false }
    // A barcode or the tracking number printed on the label reads the label itself; a reference typed by hand does not.
    const readsLabel = Boolean(parsed.short) || (order.trackingNumber != null && order.trackingNumber === parsed.code)
    return {
      state: 'found',
      order,
      via: 'code',
      read: readsLabel ? { version: parsed.version } : null,
      revoked: false,
    }
  }
}
