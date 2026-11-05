import { Injectable } from '@nestjs/common'
import { EventEmitter } from 'events'

export type StockLivePayload = {
  type: 'stock.changed'
  tenantId: string
  warehouseId: string
  locationIds?: string[]
  at: string
}

type Listener = (payload: StockLivePayload) => void

/** In-process SSE bus for warehouse live map occupancy refresh. */
@Injectable()
export class StockEventsService {
  private readonly bus = new EventEmitter()
  private readonly clientCount = new Map<string, number>()

  constructor() {
    this.bus.setMaxListeners(200)
  }

  notifyChanged(tenantId: string, warehouseId: string, locationIds?: string[]) {
    const payload: StockLivePayload = {
      type: 'stock.changed',
      tenantId,
      warehouseId,
      locationIds,
      at: new Date().toISOString(),
    }
    this.bus.emit(this.key(tenantId, warehouseId), payload)
    this.bus.emit(this.key(tenantId, '*'), payload)
  }

  subscribe(tenantId: string, warehouseId: string, listener: Listener): () => void {
    const k = this.key(tenantId, warehouseId)
    this.bus.on(k, listener)
    this.clientCount.set(k, (this.clientCount.get(k) ?? 0) + 1)
    return () => {
      this.bus.off(k, listener)
      const next = (this.clientCount.get(k) ?? 1) - 1
      if (next <= 0) this.clientCount.delete(k)
      else this.clientCount.set(k, next)
    }
  }

  private key(tenantId: string, warehouseId: string) {
    return `stock:${tenantId}:${warehouseId}`
  }
}
