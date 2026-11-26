import { BadRequestException } from '@nestjs/common'

import { apiMessage } from './api-text'

/** Téléphone tunisien : 8 chiffres (préfixe +216 / 00216 accepté) → `+216XXXXXXXX`. Lève 400 sinon. */
export function normalizeTunisianPhone(raw: string): string {
  const cleaned = (raw ?? '').replace(/[\s.-]/g, '')
  const match = /^(\+216|00216)?([24579]\d{7})$/.exec(cleaned)
  if (!match) throw new BadRequestException(apiMessage('users.invalidTnPhone'))
  return `+216${match[2]}`
}
