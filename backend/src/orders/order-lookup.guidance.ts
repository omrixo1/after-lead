import { OrderStatus } from '@prisma/client'

import { joinApiTexts, type ApiText } from '../common/api-text'
import { formatApiText } from '@afterlead/shared'

export type LookupGuidanceTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'

export type LookupGuidance = {
  tone: LookupGuidanceTone
  /** FR text (rewritten in the request language by the controller). */
  title: string
  detail: string | null
  /** Codes the app translates; title = parts joined with « — ». */
  titleParts: ApiText[]
  detailPart: ApiText | null
}

function fmtShortDate(d: Date | string | null | undefined): string | null {
  if (!d) return null
  const dt = typeof d === 'string' ? new Date(d) : d
  if (Number.isNaN(dt.getTime())) return null
  const day = String(dt.getDate()).padStart(2, '0')
  const month = String(dt.getMonth() + 1).padStart(2, '0')
  return `${day}/${month}`
}

function guidance(tone: LookupGuidanceTone, titleParts: ApiText[], detailPart: ApiText | null = null): LookupGuidance {
  return {
    tone,
    title: joinApiTexts(titleParts, 'fr'),
    detail: detailPart ? formatApiText(detailPart, 'fr') : null,
    titleParts,
    detailPart,
  }
}

const statusText = (status: OrderStatus): ApiText => ({ code: 'lookup.status', params: { orderStatus: status } })

/**
 * Bannière physique lecture seule — quoi faire / ne pas faire avec le colis.
 */
export function buildLookupGuidance(args: {
  status: OrderStatus
  cancelled: boolean
  revokedToken?: boolean
  shippedAt?: Date | string | null
  manifest?: {
    code: string
    status: string
    courierLabel?: string | null
  } | null
}): LookupGuidance {
  if (args.revokedToken) {
    return guidance('danger', [{ code: 'lookup.revoked' }], { code: 'lookup.revokedDetail' })
  }

  if (args.cancelled || args.status === OrderStatus.CANCELLED) {
    return guidance('danger', [{ code: 'lookup.cancelled' }])
  }

  switch (args.status) {
    case OrderStatus.PACKING:
      return guidance('info', [{ code: 'lookup.packing' }])
    case OrderStatus.READY_TO_SHIP:
      return guidance('warning', [{ code: 'lookup.ready' }])
    case OrderStatus.SHIPPED:
    case OrderStatus.OUT_FOR_DELIVERY: {
      const when = fmtShortDate(args.shippedAt)
      const parts: ApiText[] = [when ? { code: 'lookup.shippedOn', params: { date: when } } : statusText(args.status)]
      if (args.manifest?.code) parts.push({ code: 'lookup.manifestRef', params: { code: args.manifest.code } })
      const courier = args.manifest?.courierLabel?.trim()
      if (courier) parts.push({ code: 'lookup.courier', params: { name: courier } })
      return guidance(
        'info',
        parts,
        args.manifest?.status ? { code: 'lookup.manifestStatus', params: { manifestStatus: args.manifest.status } } : null,
      )
    }
    case OrderStatus.DELIVERED:
      return guidance('success', [{ code: 'lookup.delivered' }])
    case OrderStatus.STORE_PICKUP:
      return guidance('warning', [{ code: 'lookup.storePickup' }], { code: 'lookup.storePickupDetail' })
    case OrderStatus.RETURN_REQUESTED:
      return guidance('warning', [{ code: 'lookup.returnRequested' }])
    case OrderStatus.EXCHANGE_REQUESTED:
      return guidance('warning', [{ code: 'lookup.exchangeRequested' }])
    case OrderStatus.RETURN_QC:
      return guidance('info', [{ code: 'lookup.returnQc' }], { code: 'lookup.returnQcDetail' })
    case OrderStatus.RETURN_IN_TRANSIT:
      return guidance('warning', [statusText(args.status)])
    case OrderStatus.RETURNED:
      return guidance('neutral', [statusText(args.status)])
    case OrderStatus.DELIVERY_FAILED:
      return guidance('warning', [statusText(args.status)], { code: 'lookup.deliveryFailedDetail' })
    case OrderStatus.AWAITING_STOCK:
      return guidance('warning', [{ code: 'lookup.awaitingStock' }])
    case OrderStatus.CONFIRMED:
      return guidance('info', [{ code: 'lookup.confirmed' }])
    case OrderStatus.PENDING:
      return guidance('neutral', [{ code: 'lookup.pending' }])
    case OrderStatus.POSTPONED:
    case OrderStatus.UNREACHABLE:
      return guidance('warning', [statusText(args.status)])
    case OrderStatus.PAID:
      return guidance('success', [statusText(args.status)])
    default:
      return guidance('neutral', [statusText(args.status)])
  }
}
