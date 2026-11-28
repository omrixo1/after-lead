import { Injectable, OnModuleInit, Optional } from '@nestjs/common'

import { isInternalDeliveryEnabled } from '../../common/feature-flags'
import { registerCarrierMapping } from '../../orders/carrier-status-mapping'
import type { CarrierAdapter } from './carrier.types'
import { InternalDeliveryAdapter } from './adapters/internal-delivery.adapter'
import { MockCarrierAdapter } from './adapters/mock-carrier.adapter'
import { IntigoAdapter } from '../intigo/intigo.adapter'
import { ShipperAdapter } from '../shipper/shipper.adapter'

@Injectable()
export class CarrierRegistry implements OnModuleInit {
  private readonly adapters = new Map<string, CarrierAdapter>()

  constructor(
    private readonly internal: InternalDeliveryAdapter,
    @Optional() private readonly intigo?: IntigoAdapter,
    @Optional() private readonly shipper?: ShipperAdapter,
    @Optional() private readonly mock?: MockCarrierAdapter,
  ) {}

  onModuleInit() {
    // Adaptateur toujours injecté (code conservé) — enregistré seulement si flag on.
    if (isInternalDeliveryEnabled()) {
      this.register(this.internal)
    }
    // Sandbox carrier: per-tenant access is enforced where parcels are created (carrier-guard.ts).
    if (this.mock) this.register(this.mock)
    if (this.intigo) this.register(this.intigo)
    if (this.shipper) this.register(this.shipper)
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
