import { Injectable } from '@nestjs/common'

import { ComingSoonAdapter } from './coming-soon.adapter'

@Injectable()
export class PrestaShopStubAdapter extends ComingSoonAdapter {
  readonly key = 'prestashop'
  readonly displayName = 'PrestaShop'
  readonly logo = '/apps/prestashop.svg'
  readonly category = 'store' as const
  readonly authType = 'api_key' as const
  readonly description = 'PrestaShop — bientôt disponible.'
}
