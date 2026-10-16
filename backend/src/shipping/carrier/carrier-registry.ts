import { Injectable, OnModuleInit } from '@nestjs/common'

import { registerCarrierMapping } from '../../orders/carrier-status-mapping'
import type { CarrierAdapter } from './carrier.types'
import { InternalDeliveryAdapter } from './adapters/internal-delivery.adapter'

@Injectable()
export class CarrierRegistry implements OnModuleInit {
  private readonly adapters = new Map<string, CarrierAdapter>()

  constructor(private readonly internal: InternalDeliveryAdapter) {}

  onModuleInit() {
    this.register(this.internal)
  }

  register(adapter: CarrierAdapter) {
    this.adapters.set(adapter.key, adapter)
    registerCarrierMapping({
      carrierKey: adapter.key,
      displayName: adapter.displayName,
      mapRawStatus: (raw) => adapter.mapRawStatus(raw),
    })
  }

  get(key: string): CarrierAdapter | null {
    return this.adapters.get(key) ?? null
  }

  require(key: string): CarrierAdapter {
    const a = this.get(key)
    if (!a) throw new Error(`Adaptateur carrier inconnu: ${key}`)
    return a
  }

  list(): CarrierAdapter[] {
    return [...this.adapters.values()]
  }
}
