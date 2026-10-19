import { OrderStatus } from '@prisma/client'

import { ORDER_STATUS_LABEL_FR } from '../apps/core/order-status'

export type LookupGuidanceTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'

export type LookupGuidance = {
  tone: LookupGuidanceTone
  title: string
  detail: string | null
}

function fmtShortDate(d: Date | string | null | undefined): string | null {
  if (!d) return null
  const dt = typeof d === 'string' ? new Date(d) : d
  if (Number.isNaN(dt.getTime())) return null
  const day = String(dt.getDate()).padStart(2, '0')
  const month = String(dt.getMonth() + 1).padStart(2, '0')
  return `${day}/${month}`
}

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
    return {
      tone: 'danger',
      title: 'Envoi annulé — ancien bordereau',
      detail: 'Ne pas expédier avec ce QR / étiquette.',
    }
  }

  if (args.cancelled || args.status === OrderStatus.CANCELLED) {
    return {
      tone: 'danger',
      title: 'ANNULÉE — ne pas expédier',
      detail: null,
    }
  }

  switch (args.status) {
    case OrderStatus.PACKING:
      return {
        tone: 'info',
        title: 'En préparation — doit être emballé',
        detail: null,
      }
    case OrderStatus.READY_TO_SHIP:
      return {
        tone: 'warning',
        title: 'Prêt à expédier — doit partir avec le livreur',
        detail: null,
      }
    case OrderStatus.SHIPPED:
    case OrderStatus.OUT_FOR_DELIVERY: {
      const when = fmtShortDate(args.shippedAt)
      const parts: string[] = []
      if (when) parts.push(`Expédiée le ${when}`)
      else parts.push(ORDER_STATUS_LABEL_FR[args.status] ?? args.status)
      if (args.manifest?.code) parts.push(`manifeste #${args.manifest.code}`)
      if (args.manifest?.courierLabel?.trim()) {
        parts.push(`livreur ${args.manifest.courierLabel.trim()}`)
      }
      return {
        tone: 'info',
        title: parts.join(' — '),
        detail: args.manifest?.status ? `Manifeste : ${args.manifest.status}` : null,
      }
    }
    case OrderStatus.DELIVERED:
      return { tone: 'success', title: 'Livrée', detail: null }
    case OrderStatus.STORE_PICKUP:
      return {
        tone: 'warning',
        title: 'Retrait sur place — ne pas remettre au livreur',
        detail: 'Le client récupère le colis en boutique ou à l’entrepôt.',
      }
    case OrderStatus.RETURN_REQUESTED:
      return { tone: 'warning', title: 'Retour demandé — attendre le colis', detail: null }
    case OrderStatus.EXCHANGE_REQUESTED:
      return { tone: 'warning', title: 'Échange demandé — ne pas renvoyer l’original', detail: null }
    case OrderStatus.RETURN_QC:
      return {
        tone: 'info',
        title: 'Contrôle retour — décider ligne par ligne',
        detail: 'Remis en stock ou endommagé.',
      }
    case OrderStatus.RETURN_IN_TRANSIT:
      return { tone: 'warning', title: 'Retour en cours', detail: null }
    case OrderStatus.RETURNED:
      return { tone: 'neutral', title: 'Retournée', detail: null }
    case OrderStatus.DELIVERY_FAILED:
      return {
        tone: 'warning',
        title: 'Échec livraison',
        detail: 'Colis à traiter selon la procédure retours / re-livraison.',
      }
    case OrderStatus.AWAITING_STOCK:
      return {
        tone: 'warning',
        title: 'Attente stock — ne pas emballer',
        detail: null,
      }
    case OrderStatus.CONFIRMED:
      return {
        tone: 'info',
        title: 'Confirmée — pas encore en préparation',
        detail: null,
      }
    case OrderStatus.PENDING:
      return {
        tone: 'neutral',
        title: 'En attente — non confirmée',
        detail: null,
      }
    case OrderStatus.POSTPONED:
      return { tone: 'warning', title: 'Reportée', detail: null }
    case OrderStatus.UNREACHABLE:
      return { tone: 'warning', title: 'Injoignable', detail: null }
    case OrderStatus.PAID:
      return { tone: 'success', title: 'Payée', detail: null }
    default:
      return {
        tone: 'neutral',
        title: ORDER_STATUS_LABEL_FR[args.status] ?? String(args.status),
        detail: null,
      }
  }
}
