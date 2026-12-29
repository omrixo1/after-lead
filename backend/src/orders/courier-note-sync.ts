import type { ModuleRef } from '@nestjs/core'

import { courierRemark } from './scheduled-delivery'
import { IntigoActionsService } from '../shipping/intigo/intigo-actions.service'
import { INTIGO_COURIER_NOTE_MAX } from '@afterlead/shared'

export type CourierNoteSync = 'sent' | 'not_sent' | null

export async function syncCourierNoteToCarrier(args: {
  moduleRef?: ModuleRef
  tenantId: string
  orderId: string
  actorUserId?: string | null
  trackingNumber?: string | null
  carrierKey?: string | null
  deliveryNote?: string | null
  deliveryNotBefore?: Date | null
  externalNumber?: string | null
}): Promise<CourierNoteSync> {
  if (!args.trackingNumber?.trim()) return null
  const key = (args.carrierKey ?? '').toLowerCase()
  if (key !== 'intigo') return null
  if (!args.moduleRef) return 'not_sent'
  const remark = courierRemark(args.deliveryNote, args.deliveryNotBefore ?? null)
  const shopRef = (args.externalNumber ?? '').trim()
  const additional = [shopRef ? `Commande ${shopRef}` : '', remark].filter(Boolean).join(' — ')
  try {
    const actions = args.moduleRef.get(IntigoActionsService, { strict: false })
    await actions.patch(
      args.tenantId,
      args.orderId,
      { comment: additional ? additional.slice(0, INTIGO_COURIER_NOTE_MAX) : null },
      { userId: args.actorUserId ?? '' },
    )
    return 'sent'
  } catch {
    return 'not_sent'
  }
}
