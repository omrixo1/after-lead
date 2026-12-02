import { Injectable } from '@nestjs/common'
import { EventEmitter } from 'events'

export type OrdersLivePayload = {
  type: 'orders.created' | 'orders.updated'
  tenantId: string
  orderId: string
  status?: string
  /** Status before the change (orders.updated from a status change): lets the client move the tab counts at once. */
  fromStatus?: string
  isCod?: boolean
  at: string
}

type LiveExtra = { status?: string; fromStatus?: string; isCod?: boolean }

type Listener = (payload: OrdersLivePayload) => void

/** Bus in-process SSE liste Commandes (tenant-scoped). */
@Injectable()
export class OrdersEventsService {
  private readonly bus = new EventEmitter()
  private readonly clientCount = new Map<string, number>()

  constructor() {
    this.bus.setMaxListeners(200)
  }

  /** Clients SSE connectés (tous tenants). */
  connectedClients(): number {
    let n = 0
    for (const v of this.clientCount.values()) n += v
    return n
  }

  connectedClientsFor(tenantId: string): number {
    return this.clientCount.get(tenantId) ?? 0
  }

  notifyCreated(tenantId: string, orderId: string, extra?: LiveExtra) {
    this.emit(tenantId, {
      type: 'orders.created',
      tenantId,
      orderId,
      status: extra?.status,
      isCod: extra?.isCod,
      at: new Date().toISOString(),
    })
  }

  notifyUpdated(tenantId: string, orderId: string, extra?: LiveExtra) {
    this.emit(tenantId, {
      type: 'orders.updated',
      tenantId,
      orderId,
      status: extra?.status,
      fromStatus: extra?.fromStatus,
      isCod: extra?.isCod,
      at: new Date().toISOString(),
    })
  }

  subscribe(tenantId: string, listener: Listener): () => void {
    const k = this.key(tenantId)
    this.bus.on(k, listener)
    this.clientCount.set(tenantId, (this.clientCount.get(tenantId) ?? 0) + 1)
    return () => {
      this.bus.off(k, listener)
      const next = (this.clientCount.get(tenantId) ?? 1) - 1
      if (next <= 0) this.clientCount.delete(tenantId)
      else this.clientCount.set(tenantId, next)
    }
  }

  private emit(tenantId: string, payload: OrdersLivePayload) {
    this.bus.emit(this.key(tenantId), payload)
  }

  private key(tenantId: string) {
    return `orders:${tenantId}`
  }
}
