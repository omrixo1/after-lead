import { Injectable } from '@nestjs/common'

import { ComingSoonAdapter } from './coming-soon.adapter'

@Injectable()
export class GoogleSheetsStubAdapter extends ComingSoonAdapter {
  readonly key = 'google_sheets'
  readonly displayName = 'Google Sheets'
  readonly logo = '/apps/google-sheets.svg'
  readonly category = 'sheet' as const
  readonly authType = 'oauth' as const
  readonly description = 'Import depuis Google Sheets — bientôt disponible.'
}
