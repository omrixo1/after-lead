import { customerLabel, type CodConfirmationStatus, type CodDeliveryType, type CodOrderConfirmation, type ShopifyOrder } from '@/lib/shopify-api'

export type OptimisticCodUpdates = {
  status?: CodConfirmationStatus
  deliveryType?: CodDeliveryType | null
  disqualifiedReasonSlug?: string | null
  scheduledCallAt?: string | null
  bumpCallAttempt?: boolean
  customerName?: string | null
  customerPhone?: string | null
  secondaryPhone?: string | null
  addressLine2?: string | null
  notes?: string | null
  purchaseReason?: string | null
  deliveryAvailableFrom?: string | null
  deliveryAvailableTo?: string | null
  deliveryAvailableNote?: string | null
  confirmedAtSetNow?: boolean
}

/** Fusion locale pour feedback instantané avant la réponse API. */
export function mergeOptimisticCodConfirmation(
  prev: CodOrderConfirmation | undefined,
  order: ShopifyOrder,
  shopDomain: string,
  updates: OptimisticCodUpdates,
): CodOrderConfirmation {
  const now = new Date().toISOString()
  if (!prev) {
    const dt = updates.deliveryType ?? null
    const internalAvail = dt === 'internal'
    return {
      id: `optimistic-${order.id}`,
      shopDomain,
      orderId: String(order.id),
      status: updates.status ?? 'pending',
      deliveryType: dt,
      customerName: updates.customerName ?? customerLabel(order),
      customerPhone: updates.customerPhone ?? null,
      secondaryPhone: updates.secondaryPhone ?? null,
      addressLine2: updates.addressLine2 ?? null,
      notes: updates.notes ?? null,
      purchaseReason: updates.purchaseReason ?? null,
      deliveryAvailableFrom: internalAvail ? updates.deliveryAvailableFrom ?? null : null,
      deliveryAvailableTo: internalAvail ? updates.deliveryAvailableTo ?? null : null,
      deliveryAvailableNote: internalAvail ? updates.deliveryAvailableNote ?? null : null,
      calledAt: updates.bumpCallAttempt ? now : null,
      scheduledCallAt: updates.scheduledCallAt ?? null,
      confirmedAt: updates.confirmedAtSetNow ? now : null,
      updatedById: null,
      updatedByName: null,
      callAttempts: updates.bumpCallAttempt ? 1 : 0,
      callHistory: undefined,
      statusHistory: undefined,
      disqualifiedReasonSlug: updates.disqualifiedReasonSlug ?? null,
      createdAt: now,
      updatedAt: now,
    }
  }
  let callAttempts = prev.callAttempts ?? 0
  let calledAt = prev.calledAt
  if (updates.bumpCallAttempt) {
    callAttempts += 1
    calledAt = now
  }
  const nextStatus = updates.status ?? prev.status
  let confirmedAt = prev.confirmedAt
  if (nextStatus === 'cancelled') {
    confirmedAt = null
  } else if (updates.confirmedAtSetNow || nextStatus === 'confirmed') {
    confirmedAt = confirmedAt ?? now
  }
  const nextDeliveryType =
    updates.deliveryType !== undefined ? updates.deliveryType : prev.deliveryType
  const clearClientAvail =
    updates.deliveryType !== undefined && updates.deliveryType !== 'internal'
  const keepInternalAvail = nextDeliveryType === 'internal'
  return {
    ...prev,
    status: nextStatus,
    deliveryType: nextDeliveryType,
    disqualifiedReasonSlug:
      updates.disqualifiedReasonSlug !== undefined
        ? updates.disqualifiedReasonSlug
        : prev.disqualifiedReasonSlug,
    scheduledCallAt:
      updates.scheduledCallAt !== undefined ? updates.scheduledCallAt : prev.scheduledCallAt,
    customerName:
      updates.customerName !== undefined ? updates.customerName : prev.customerName,
    customerPhone:
      updates.customerPhone !== undefined ? updates.customerPhone : prev.customerPhone,
    secondaryPhone:
      updates.secondaryPhone !== undefined ? updates.secondaryPhone : prev.secondaryPhone,
    addressLine2: updates.addressLine2 !== undefined ? updates.addressLine2 : prev.addressLine2,
    notes: updates.notes !== undefined ? updates.notes : prev.notes,
    purchaseReason:
      updates.purchaseReason !== undefined ? updates.purchaseReason : prev.purchaseReason ?? null,
    deliveryAvailableFrom: clearClientAvail
      ? null
      : keepInternalAvail
        ? updates.deliveryAvailableFrom !== undefined
          ? updates.deliveryAvailableFrom
          : prev.deliveryAvailableFrom ?? null
        : null,
    deliveryAvailableTo: clearClientAvail
      ? null
      : keepInternalAvail
        ? updates.deliveryAvailableTo !== undefined
          ? updates.deliveryAvailableTo
          : prev.deliveryAvailableTo ?? null
        : null,
    deliveryAvailableNote: clearClientAvail
      ? null
      : keepInternalAvail
        ? updates.deliveryAvailableNote !== undefined
          ? updates.deliveryAvailableNote
          : prev.deliveryAvailableNote ?? null
        : null,
    callAttempts,
    calledAt,
    confirmedAt,
    updatedAt: now,
  }
}
