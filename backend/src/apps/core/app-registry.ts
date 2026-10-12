import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common'
import { ModuleRef } from '@nestjs/core'

import type { AppAdapter, AppCatalogMeta } from './app-adapter.interface'
import { ShopifyAdapter } from '../providers/shopify/shopify.adapter'
import { WooCommerceAdapter } from '../providers/woocommerce/woocommerce.adapter'
import { YouCanStubAdapter } from '../providers/stubs/youcan.stub'
import { PrestaShopStubAdapter } from '../providers/stubs/prestashop.stub'
import { GoogleSheetsStubAdapter } from '../providers/stubs/google-sheets.stub'
import { CustomApiStubAdapter } from '../providers/stubs/custom-api.stub'

@Injectable()
export class AppRegistry implements OnModuleInit {
  private readonly byKey = new Map<string, AppAdapter>()

  constructor(private readonly moduleRef: ModuleRef) {}

  onModuleInit() {
    const adapters: AppAdapter[] = [
      this.moduleRef.get(ShopifyAdapter, { strict: false }),
      this.moduleRef.get(WooCommerceAdapter, { strict: false }),
      this.moduleRef.get(YouCanStubAdapter, { strict: false }),
      this.moduleRef.get(PrestaShopStubAdapter, { strict: false }),
      this.moduleRef.get(GoogleSheetsStubAdapter, { strict: false }),
      this.moduleRef.get(CustomApiStubAdapter, { strict: false }),
    ]
    for (const adapter of adapters) {
      if (!adapter) continue
      this.byKey.set(adapter.key, adapter)
    }
  }

  get(key: string): AppAdapter {
    const found = this.byKey.get(key)
    if (!found) throw new NotFoundException(`App inconnue : ${key}`)
    return found
  }

  tryGet(key: string): AppAdapter | null {
    return this.byKey.get(key) ?? null
  }

  list(): AppAdapter[] {
    return [...this.byKey.values()]
  }

  catalog(): AppCatalogMeta[] {
    return this.list().map((adapter) => adapter.catalogMeta())
  }
}
