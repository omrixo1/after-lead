import { Injectable } from '@nestjs/common'

import { ComingSoonAdapter } from './coming-soon.adapter'

@Injectable()
export class YouCanStubAdapter extends ComingSoonAdapter {
  readonly key = 'youcan'
  readonly displayName = 'YouCan'
  readonly logo = '/apps/youcan.png'
  readonly category = 'store' as const
  readonly authType = 'api_key' as const
  readonly description = 'Boutique YouCan — bientôt disponible.'
}
