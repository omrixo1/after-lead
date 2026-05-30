import { apiFetch } from '@/lib/api'

export type PackStatus =
  | 'PENDING_PACK'
  | 'PACKED'
  | 'ASSIGNED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'READY_FOR_PICKUP'
  | 'HANDED_TO_CARRIER'
  | 'CANCELLED'

export type PackPickView = 'to-pack' | 'ready' | 'in-progress' | 'completed' | 'all'

/** Aligné sur `PackPickService.statusesForView` (backend). */
export function packPickStatusesForView(view: PackPickView): PackStatus[] {
  if (view === 'all') {
    return [
      'PENDING_PACK',
      'PACKED',
      'ASSIGNED',
      'OUT_FOR_DELIVERY',
      'READY_FOR_PICKUP',
      'HANDED_TO_CARRIER',
    ]
  }
  if (view === 'ready') return ['PACKED', 'READY_FOR_PICKUP']
  if (view === 'in-progress') return ['ASSIGNED', 'OUT_FOR_DELIVERY']
  if (view === 'completed') return ['DELIVERED', 'HANDED_TO_CARRIER']
  return ['PENDING_PACK']
}

export function packPickOrderMatchesView(
  order: Pick<PackPickOrder, 'status'>,
  view: PackPickView,
): boolean {
  return packPickStatusesForView(view).includes(order.status)
}
export type PackFulfillmentType = 'FULFILLMENT_CENTER' | 'LIVRAISON_INTERNE' | 'LIVRAISON_EXTERNE'

export type PackPickCodConfirmation = {
  orderId: string
  shopDomain: string
  status: string
  deliveryType: string | null
  internalDeliveryStatus: string | null
  scheduledDeliveryAt: string | null
  deliveryAvailableFrom: string | null
  deliveryAvailableTo: string | null
  deliveryAvailableNote: string | null
  customerName: string | null
  customerPhone: string | null
  secondaryPhone: string | null
  notes: string | null
  callAttempts: number
  confirmedAt: string | null
}

export type PackPickOrder = {
  id: string
  tenantId?: string
  universalOrderId: string
  fulfillmentType: PackFulfillmentType
  status: PackStatus
  packedAt: string | null
  packedByName: string | null
  packingNotes: string | null
  assignedDriverId: string | null
  assignedDriverName: string | null
  assignedAt: string | null
  pickedUpAt: string | null
  scheduledDeliveryAt: string | null
  deliveredAt: string | null
  deliverySignature: string | null
  deliveryNotes: string | null
  carrierName: string | null
  trackingNumber: string | null
  handedToCarrierAt: string | null
  warehouseId?: string | null
  warehouseName?: string | null
  createdAt: string
  updatedAt: string
  codConfirmation: PackPickCodConfirmation | null
  order: {
    id: string
    sourceOrderId: string
    sourceOrderNumber: string | null
    customerName: string | null
    customerPhone: string | null
    shippingAddress: unknown
    lineItems: unknown
    totalPrice: number
    currency: string
    status: string
    firstSeenAt: string
    channelName: string
    shopDomain: string | null
  }
}

export type PackPickListResponse = {
  data: PackPickOrder[]
  total: number
  nextCursor: string | null
  hasMore: boolean
}

export type PackPickViewCounts = Record<PackPickView, number>

export function listPackPickOrders(
  token: string,
  view: PackPickView,
  opts?: {
    fulfillmentType?: PackFulfillmentType
    shopDomain?: string
    warehouseId?: string
    /** Vue livreur : uniquement les commandes assignées à l’utilisateur connecté. */
    assignedToMe?: boolean
    limit?: number
    cursor?: string | null
  },
) {
  const params = new URLSearchParams()
  params.set('view', view)
  if (opts?.fulfillmentType) params.set('fulfillmentType', opts.fulfillmentType)
  if (opts?.shopDomain) params.set('shopDomain', opts.shopDomain)
  if (opts?.warehouseId?.trim()) params.set('warehouseId', opts.warehouseId.trim())
  if (opts?.assignedToMe) params.set('assignedToMe', '1')
  if (opts?.limit != null) params.set('limit', String(opts.limit))
  if (opts?.cursor?.trim()) params.set('cursor', opts.cursor.trim())
  return apiFetch<PackPickListResponse>(`/pack-pick?${params.toString()}`, { token })
}

export function fetchPackPickOrdersPage(
  token: string,
  view: PackPickView,
  opts?: Parameters<typeof listPackPickOrders>[2],
) {
  return listPackPickOrders(token, view, { limit: 50, ...opts })
}

/** Charge toutes les pages (livraison agent/livreur). */
export async function loadAllPackPickOrders(
  token: string,
  view: PackPickView,
  opts?: Parameters<typeof listPackPickOrders>[2],
): Promise<PackPickOrder[]> {
  const acc: PackPickOrder[] = []
  let cursor: string | undefined
  for (;;) {
    const page = await listPackPickOrders(token, view, { limit: 50, ...opts, cursor })
    acc.push(...page.data)
    if (!page.hasMore || !page.nextCursor) break
    cursor = page.nextCursor
  }
  return acc
}

export function listPackPickViewCounts(
  token: string,
  opts?: {
    fulfillmentType?: PackFulfillmentType
    shopDomain?: string
    warehouseId?: string
    assignedToMe?: boolean
  },
) {
  const params = new URLSearchParams()
  if (opts?.fulfillmentType) params.set('fulfillmentType', opts.fulfillmentType)
  if (opts?.shopDomain) params.set('shopDomain', opts.shopDomain)
  if (opts?.warehouseId?.trim()) params.set('warehouseId', opts.warehouseId.trim())
  if (opts?.assignedToMe) params.set('assignedToMe', '1')
  const qs = params.toString()
  return apiFetch<PackPickViewCounts>(`/pack-pick/counts${qs ? `?${qs}` : ''}`, { token })
}

export function markPackPickPacked(token: string, id: string, packingNotes?: string) {
  return apiFetch<PackPickOrder>(`/pack-pick/${id}/packed`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ packingNotes }),
  })
}

export function setPackPickDeliveryMode(
  token: string,
  id: string,
  fulfillmentType: 'LIVRAISON_INTERNE' | 'LIVRAISON_EXTERNE',
  opts?: { carrierName?: string },
) {
  return apiFetch<PackPickOrder>(`/pack-pick/${id}/delivery-mode`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({
      fulfillmentType,
      ...(opts?.carrierName ? { carrierName: opts.carrierName } : {}),
    }),
  })
}

export function assignPackPickDriver(
  token: string,
  id: string,
  assignedDriverName: string,
  assignedDriverId?: string,
) {
  return apiFetch<PackPickOrder>(`/pack-pick/${id}/assign-driver`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ assignedDriverName, assignedDriverId }),
  })
}

export function markPackPickOutForDelivery(token: string, id: string) {
  return apiFetch<PackPickOrder>(`/pack-pick/${id}/out-for-delivery`, {
    method: 'PATCH',
    token,
  })
}

export function markPackPickDelivered(token: string, id: string, deliveryNotes?: string) {
  return apiFetch<PackPickOrder>(`/pack-pick/${id}/delivered`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ deliveryNotes }),
  })
}

export function markPackPickDeliveryFailed(
  token: string,
  id: string,
  payload: { reasonId: string; notes?: string },
) {
  return apiFetch<PackPickOrder>(`/pack-pick/${id}/delivery-failed`, {
    method: 'POST',
    token,
    body: JSON.stringify(payload),
  })
}

export function schedulePackPickDelivery(
  token: string,
  id: string,
  scheduledDeliveryAt: string,
  deliveryNotes?: string,
) {
  return apiFetch<PackPickOrder>(`/pack-pick/${id}/scheduled`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ scheduledDeliveryAt, deliveryNotes }),
  })
}

export function markPackPickReadyForPickup(token: string, id: string) {
  return apiFetch<PackPickOrder>(`/pack-pick/${id}/ready-for-pickup`, {
    method: 'PATCH',
    token,
  })
}

export function cancelPackPickOrder(
  token: string,
  id: string,
  deliveryNotes?: string,
  internalDeliveryStatus: 'returned' | 'cancelled' = 'cancelled',
) {
  return apiFetch<PackPickOrder>(`/pack-pick/${id}/cancel`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ deliveryNotes, internalDeliveryStatus }),
  })
}

export function handPackPickToCarrier(
  token: string,
  id: string,
  payload: { carrierName?: string; trackingNumber?: string },
) {
  return apiFetch<PackPickOrder>(`/pack-pick/${id}/hand-to-carrier`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(payload),
  })
}

export type PackPickPreparationWarehouseOption = {
  warehouseId: string
  name: string
  sufficient: boolean
}

export function listPackPickPreparationWarehouses(
  token: string,
  packPickOrderId: string,
  tenantId?: string | null,
) {
  const q = tenantId?.trim() ? `?tenantId=${encodeURIComponent(tenantId.trim())}` : ''
  return apiFetch<{ options: PackPickPreparationWarehouseOption[] }>(
    `/pack-pick/${encodeURIComponent(packPickOrderId)}/preparation-warehouses${q}`,
    { token },
  )
}

export function setPackPickPreparationWarehouse(
  token: string,
  packPickOrderId: string,
  warehouseId: string,
  tenantId?: string | null,
) {
  const q = tenantId?.trim() ? `?tenantId=${encodeURIComponent(tenantId.trim())}` : ''
  return apiFetch<PackPickOrder>(
    `/pack-pick/${encodeURIComponent(packPickOrderId)}/preparation-warehouse${q}`,
    {
      method: 'PATCH',
      token,
      body: JSON.stringify({ warehouseId }),
    },
  )
}

export function getPackPickHasActive(token: string, tenantId?: string | null) {
  const q = tenantId?.trim() ? `?tenantId=${encodeURIComponent(tenantId.trim())}` : ''
  return apiFetch<{ hasActive: boolean }>(`/pack-pick/has-active${q}`, { token })
}
