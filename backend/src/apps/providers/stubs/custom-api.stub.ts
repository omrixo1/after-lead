import { Injectable } from '@nestjs/common'

import { ComingSoonAdapter } from './coming-soon.adapter'

@Injectable()
export class CustomApiStubAdapter extends ComingSoonAdapter {
  readonly key = 'custom_api'
  readonly displayName = 'API personnalisée'
  readonly logo = '/apps/custom-api.svg'
  readonly category = 'api' as const
  readonly authType = 'api_key' as const
  readonly description = 'Recevez des commandes depuis votre propre outil. Bientôt disponible.'
}
